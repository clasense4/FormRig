import test from 'node:test';
import assert from 'node:assert/strict';
import {
  POSE_INDEX,
  angleFromVertical,
  analyzeSquatFrame,
  calculateAngle,
  createRepMachine,
  isPlausibleHumanPose,
  stepRepMachine,
} from './squatBiomechanics';
import { PREVIEW_PRESETS, generateDemoPose } from './demoPoseGenerator';
import type { PoseLandmark } from '../types/squat';

test('calculateAngle returns accurate geometric angles', () => {
  const origin: PoseLandmark = { x: 0, y: 0, z: 0 };
  const up: PoseLandmark = { x: 0, y: -1, z: 0 };
  const right: PoseLandmark = { x: 1, y: 0, z: 0 };
  const down: PoseLandmark = { x: 0, y: 1, z: 0 };

  assert.equal(Math.round(calculateAngle(up, origin, right)), 90);
  assert.equal(Math.round(calculateAngle(up, origin, down)), 180);
  assert.equal(Math.round(calculateAngle(origin, origin, right)), 180);
});

test('angleFromVertical computes torso inclination properly', () => {
  const hip: PoseLandmark = { x: 0.5, y: 0.6, z: 0 };
  const verticalShoulder: PoseLandmark = { x: 0.5, y: 0.3, z: 0 };
  const diagonalShoulder: PoseLandmark = { x: 0.8, y: 0.3, z: 0 };

  assert.equal(Math.round(angleFromVertical(hip, verticalShoulder)), 0);
  assert.equal(Math.round(angleFromVertical(hip, diagonalShoulder)), 45);
});

test('analyzeSquatFrame grades proper deep squat as building muscle and safe back', () => {
  const bottomProper = generateDemoPose('proper', 0.5);
  const analysis = analyzeSquatFrame(bottomProper, 'side', 'bottom');

  assert.equal(analysis.tracking, true);
  assert.equal(analysis.muscleStatus, 'building');
  assert.equal(analysis.backStatus, 'safe');
  assert.ok(analysis.depthPercent >= 90);
});

test('analyzeSquatFrame flags shallow squat as insufficient muscle stimulus', () => {
  const bottomShallow = generateDemoPose('shallow', 0.5);
  const analysis = analyzeSquatFrame(bottomShallow, 'side', 'bottom');

  assert.equal(analysis.tracking, true);
  assert.ok(analysis.muscleStatus === 'shallow' || analysis.muscleStatus === 'approaching');
  assert.equal(analysis.backStatus, 'safe');
});

test('analyzeSquatFrame flags excessive forward lean as back risk', () => {
  const bottomLean = generateDemoPose('forward_lean', 0.5);
  const analysis = analyzeSquatFrame(bottomLean, 'side', 'bottom');

  assert.equal(analysis.tracking, true);
  assert.equal(analysis.backStatus, 'risk');
  assert.ok(analysis.issues.some((i) => i.id === 'forward-lean'));
});

test('analyzeSquatFrame detects front-view knee cave (valgus)', () => {
  const bottomCave = generateDemoPose('knee_cave', 0.5);
  const analysis = analyzeSquatFrame(bottomCave, 'front', 'bottom');

  assert.equal(analysis.tracking, true);
  assert.ok(analysis.issues.some((i) => i.id === 'knee-cave'));
  assert.ok(analysis.angles.kneeValgusRatio < 0.84);
});

test('analyzeSquatFrame returns standby when visibility is too low', () => {
  const invisible = generateDemoPose('proper', 0.5).map((lm) => ({ ...lm, visibility: 0.1 }));
  const analysis = analyzeSquatFrame(invisible, 'side');

  assert.equal(analysis.tracking, false);
  assert.equal(analysis.muscleStatus, 'standby');
  assert.equal(analysis.backStatus, 'standby');
});

test('rep state machine counts one clean rep across a full proper squat cycle', () => {
  let machine = createRepMachine();
  let completed = [];

  for (let i = 0; i <= 60; i++) {
    const phase = i / 60;
    const pose = generateDemoPose('proper', phase);
    const analysis = analyzeSquatFrame(pose, 'side', machine.phase);
    const step = stepRepMachine(machine, analysis.angles, 'side', i * 50);
    machine = step.nextState;
    if (step.completedRep) completed.push(step.completedRep);
  }

  assert.equal(completed.length, 1);
  assert.equal(completed[0].grade, 'clean');
  assert.ok(completed[0].depthPercent >= 90);
});

test('rep state machine catches good-morning rise as back-warning', () => {
  let machine = createRepMachine();
  let completed = [];

  for (let i = 0; i <= 60; i++) {
    const phase = i / 60;
    const pose = generateDemoPose('good_morning', phase);
    const analysis = analyzeSquatFrame(pose, 'side', machine.phase, machine.hadGoodMorning);
    const step = stepRepMachine(machine, analysis.angles, 'side', i * 50);
    machine = step.nextState;
    if (step.completedRep) completed.push(step.completedRep);
  }

  assert.equal(completed.length, 1);
  assert.equal(completed[0].grade, 'back-warning');
  assert.equal(completed[0].hadGoodMorning, true);
});

test('descending through mid-range does not prematurely nag Too shallow', () => {
  const descendingPose = generateDemoPose('proper', 0.22);
  const analysis = analyzeSquatFrame(descendingPose, 'side', 'descending');

  assert.equal(analysis.tracking, true);
  assert.notEqual(analysis.muscleStatus, 'shallow');
  assert.equal(analysis.issues.some((i) => i.id === 'depth'), false);
});

test('all preview presets pass human pose plausibility across squat phases', () => {
  for (const preset of PREVIEW_PRESETS) {
    for (const phase of [0, 0.25, 0.5, 0.75]) {
      const lm = generateDemoPose(preset.id, phase);
      assert.equal(
        isPlausibleHumanPose(lm, preset.viewMode),
        true,
        `${preset.id} at phase ${phase} should be valid`,
      );
    }
  }
});

test('rejects non-human pose missing visible head anchor', () => {
  const chairLike = generateDemoPose('proper', 0.2).map((lm) => ({ ...lm }));
  chairLike[POSE_INDEX.NOSE].visibility = 0.1;
  chairLike[POSE_INDEX.LEFT_EAR].visibility = 0.1;
  chairLike[POSE_INDEX.RIGHT_EAR].visibility = 0.1;

  assert.equal(isPlausibleHumanPose(chairLike, 'side'), false);
  assert.equal(analyzeSquatFrame(chairLike, 'side').tracking, false);
});

test('rejects pose with low landmark presence even when visibility is high', () => {
  const ghostObject = generateDemoPose('proper', 0.5).map((lm) => ({
    ...lm,
    visibility: 0.9,
    presence: 0.25,
  }));

  assert.equal(isPlausibleHumanPose(ghostObject, 'side'), false);
});

test('rejects tiny distant object and impossible limb proportions', () => {
  // Tiny object scaled down to 20% height in frame center
  const tiny = generateDemoPose('proper', 0.0).map((lm) => ({
    ...lm,
    x: 0.5 + (lm.x - 0.5) * 0.25,
    y: 0.5 + (lm.y - 0.5) * 0.25,
  }));
  assert.equal(isPlausibleHumanPose(tiny, 'side'), false);

  // Wildly stretched shin resembling a wall/pole
  const warped = generateDemoPose('proper', 0.0).map((lm) => ({ ...lm }));
  warped[POSE_INDEX.RIGHT_ANKLE] = { x: 0.5, y: 0.99, z: 0, visibility: 0.95 };
  warped[POSE_INDEX.RIGHT_KNEE] = { x: 0.5, y: 0.48, z: 0, visibility: 0.95 };
  warped[POSE_INDEX.RIGHT_HIP] = { x: 0.5, y: 0.42, z: 0, visibility: 0.95 };
  assert.equal(isPlausibleHumanPose(warped, 'side'), false);
});
