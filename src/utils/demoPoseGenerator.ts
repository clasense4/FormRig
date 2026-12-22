import type { PoseLandmark, PreviewPreset, PreviewPresetId } from '../types/squat';
import { POSE_INDEX } from './squatBiomechanics';

export const PREVIEW_PRESETS: PreviewPreset[] = [
  {
    id: 'proper',
    name: 'Proper Squat',
    shortLabel: 'Proper Form',
    viewMode: 'side',
    summary: 'Deep hip crease, balanced torso angle, controlled drive up.',
    whatHappens: 'Knees flex past 90° while the torso stays braced under 35°. Load stays in quads and glutes with low lower-back shear.',
    howToFix: 'Keep doing this: exhale through the sticking point and maintain mid-foot balance.',
    expectedMuscle: 'Full quad & glute growth',
    expectedBack: 'Safe, neutral spine',
  },
  {
    id: 'shallow',
    name: 'Too Shallow',
    shortLabel: 'Too Shallow',
    viewMode: 'side',
    summary: 'Stops halfway down, cutting off peak glute and quad tension.',
    whatHappens: 'Hip crease never reaches knee height, leaving knee flexion around 125°.',
    howToFix: 'Widen stance slightly, point toes out 15–25°, and sit lower between your heels.',
    expectedMuscle: 'Low stimulus (partial)',
    expectedBack: 'Safe spine load',
  },
  {
    id: 'forward_lean',
    name: 'Excessive Lean',
    shortLabel: 'Forward Lean',
    viewMode: 'side',
    summary: 'Chest folds sharply forward past 55°, stressing the lumbar spine.',
    whatHappens: 'Hips shoot back while torso angles sharply toward horizontal, creating high shear force on the lower back.',
    howToFix: 'Brace your abs like taking a punch, keep your eyes forward-down, and elevate heels slightly if ankles are tight.',
    expectedMuscle: 'Lower-back dominant',
    expectedBack: 'High back strain',
  },
  {
    id: 'good_morning',
    name: 'Good-Morning Rise',
    shortLabel: 'Hips First',
    viewMode: 'side',
    summary: 'Hips shoot up faster than the shoulders on the way back up.',
    whatHappens: 'Descent looks fine, then on ascent the knees extend early while the chest drops, turning the lift into a back hinge.',
    howToFix: 'Drive your upper back firmly upward at the exact moment your knees begin to straighten.',
    expectedMuscle: 'Shifted off quads',
    expectedBack: 'Lumbar spike on rise',
  },
  {
    id: 'knee_cave',
    name: 'Knee Cave (Valgus)',
    shortLabel: 'Knee Cave',
    viewMode: 'front',
    summary: 'Knees collapse inward toward each other at the bottom and rise.',
    whatHappens: 'Internal hip rotation pulls knees inside the ankle line, lowering glute leverage and irritating the knee joint.',
    howToFix: 'Actively push the floor apart with your feet and cue knees out over your pinky toes.',
    expectedMuscle: 'Reduced glute firing',
    expectedBack: 'Watch knee alignment',
  },
];

export function getPresetById(id: PreviewPresetId): PreviewPreset {
  return PREVIEW_PRESETS.find((p) => p.id === id) ?? PREVIEW_PRESETS[0];
}

function emptySkeleton(): PoseLandmark[] {
  return Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.96 }));
}

function setPt(lm: PoseLandmark[], index: number, x: number, y: number, z = 0): void {
  lm[index] = { x, y, z, visibility: 0.98 };
}

/**
 * Generates a smooth, anatomically proportionate 33-landmark pose for a single
 * phase value in [0, 1) (0 = standing, 0.5 = bottom of squat, 1 = standing).
 */
export function generateDemoPose(presetId: PreviewPresetId, cyclePhase: number): PoseLandmark[] {
  const t = ((cyclePhase % 1) + 1) % 1;
  // Smooth ease-in-out curve that spends a brief realistic beat at bottom & top.
  const rawDepth = 0.5 - 0.5 * Math.cos(t * Math.PI * 2);
  const depth = Math.pow(rawDepth, 0.9);
  const isAscending = t > 0.5;

  if (presetId === 'knee_cave') {
    return generateFrontPose(depth);
  }

  return generateSidePose(presetId, depth, isAscending, t);
}

function generateSidePose(
  presetId: Exclude<PreviewPresetId, 'knee_cave'>,
  depth: number,
  isAscending: boolean,
  t: number,
): PoseLandmark[] {
  const lm = emptySkeleton();

  // Normalized canvas coordinates (athlete facing right, ankle anchored near floor).
  const ankleX = 0.50;
  const ankleY = 0.855;
  const shinLen = 0.21;
  const femurLen = 0.22;
  const torsoLen = 0.265;
  const headLen = 0.095;

  // Target peak angles by preset (in radians).
  let maxShinDeg = 23;
  let maxFemurFromUpDeg = 87; // ~90 = horizontal thigh
  let maxTorsoDeg = 28;

  if (presetId === 'shallow') {
    maxShinDeg = 17;
    maxFemurFromUpDeg = 50;
    maxTorsoDeg = 20;
  } else if (presetId === 'forward_lean') {
    maxShinDeg = 19;
    maxFemurFromUpDeg = 86;
    maxTorsoDeg = 58;
  } else if (presetId === 'good_morning') {
    maxShinDeg = 25;
    maxFemurFromUpDeg = 90;
    maxTorsoDeg = 30;
  }

  let shinRad = ((maxShinDeg * depth) * Math.PI) / 180;
  let femurFromUpRad = ((maxFemurFromUpDeg * depth) * Math.PI) / 180;
  let torsoRad = ((maxTorsoDeg * depth) * Math.PI) / 180;

  if (presetId === 'good_morning' && isAscending) {
    // Between t=0.52 and t=0.82, knees shoot back faster while chest pitches forward.
    const riseBump = Math.sin(Math.min(1, Math.max(0, (t - 0.5) / 0.42)) * Math.PI);
    torsoRad += ((25 * riseBump) * Math.PI) / 180;
    shinRad *= 1 - 0.45 * riseBump;
    femurFromUpRad *= 1 - 0.12 * riseBump;
  }

  // Build kinematic chain upward from anchored ankle.
  const kneeX = ankleX + Math.sin(shinRad) * shinLen;
  const kneeY = ankleY - Math.cos(shinRad) * shinLen;

  const hipX = kneeX - Math.sin(femurFromUpRad) * femurLen;
  const hipY = kneeY - Math.cos(femurFromUpRad) * femurLen;

  const shoulderX = hipX + Math.sin(torsoRad) * torsoLen;
  const shoulderY = hipY - Math.cos(torsoRad) * torsoLen;

  const earX = shoulderX + Math.sin(torsoRad * 0.72) * headLen;
  const earY = shoulderY - Math.cos(torsoRad * 0.72) * headLen;
  const noseX = earX + 0.036;
  const noseY = earY + 0.008;

  // Counterbalance arms reaching subtly forward during squat.
  const armReach = 0.25 + depth * 0.72;
  const elbowX = shoulderX + armReach * 0.11;
  const elbowY = shoulderY + (1 - depth * 0.65) * 0.11;
  const wristX = elbowX + armReach * 0.095;
  const wristY = elbowY - depth * 0.035;

  const heelX = ankleX - 0.032;
  const heelY = ankleY + 0.012;
  const toeX = ankleX + 0.072;
  const toeY = ankleY + 0.015;

  // Slight Z/X separation between left and right sides for natural depth.
  const farShiftX = -0.014;
  const farShiftY = -0.006;

  // Primary (right/near) side
  setPt(lm, POSE_INDEX.RIGHT_ANKLE, ankleX, ankleY, -0.05);
  setPt(lm, POSE_INDEX.RIGHT_HEEL, heelX, heelY, -0.05);
  setPt(lm, POSE_INDEX.RIGHT_FOOT_INDEX, toeX, toeY, -0.05);
  setPt(lm, POSE_INDEX.RIGHT_KNEE, kneeX, kneeY, -0.05);
  setPt(lm, POSE_INDEX.RIGHT_HIP, hipX, hipY, -0.05);
  setPt(lm, POSE_INDEX.RIGHT_SHOULDER, shoulderX, shoulderY, -0.05);
  setPt(lm, POSE_INDEX.RIGHT_ELBOW, elbowX, elbowY, -0.06);
  setPt(lm, POSE_INDEX.RIGHT_WRIST, wristX, wristY, -0.06);
  setPt(lm, POSE_INDEX.RIGHT_EAR, earX, earY, -0.03);

  // Far (left) side — lower visibility so side view naturally selects the near side.
  lm[POSE_INDEX.LEFT_ANKLE] = { x: ankleX + farShiftX, y: ankleY + farShiftY, z: 0.06, visibility: 0.72 };
  lm[POSE_INDEX.LEFT_HEEL] = { x: heelX + farShiftX, y: heelY + farShiftY, z: 0.06, visibility: 0.7 };
  lm[POSE_INDEX.LEFT_FOOT_INDEX] = { x: toeX + farShiftX, y: toeY + farShiftY, z: 0.06, visibility: 0.7 };
  lm[POSE_INDEX.LEFT_KNEE] = { x: kneeX + farShiftX, y: kneeY + farShiftY, z: 0.06, visibility: 0.74 };
  lm[POSE_INDEX.LEFT_HIP] = { x: hipX + farShiftX, y: hipY + farShiftY, z: 0.06, visibility: 0.74 };
  lm[POSE_INDEX.LEFT_SHOULDER] = { x: shoulderX + farShiftX, y: shoulderY + farShiftY, z: 0.06, visibility: 0.74 };
  lm[POSE_INDEX.LEFT_ELBOW] = { x: elbowX + farShiftX, y: elbowY + farShiftY, z: 0.06, visibility: 0.65 };
  lm[POSE_INDEX.LEFT_WRIST] = { x: wristX + farShiftX, y: wristY + farShiftY, z: 0.06, visibility: 0.65 };
  lm[POSE_INDEX.LEFT_EAR] = { x: earX + farShiftX, y: earY + farShiftY, z: 0.06, visibility: 0.6 };

  setPt(lm, POSE_INDEX.NOSE, noseX, noseY, -0.04);

  return lm;
}

function generateFrontPose(depth: number): PoseLandmark[] {
  const lm = emptySkeleton();

  const centerX = 0.5;
  const ankleY = 0.855;
  const footHalfWidth = 0.095;
  const hipHalfWidth = 0.072;
  const shoulderHalfWidth = 0.115;

  // Knees collapse inward strongly during bottom half (knee valgus).
  const valgusCollapse = depth * 0.048;
  const kneeHalfWidth = footHalfWidth + 0.01 - valgusCollapse;

  const standingKneeY = 0.64;
  const kneeY = standingKneeY + depth * 0.032;

  const standingHipY = 0.425;
  // Drop hips slightly past parallel at peak depth.
  const hipY = standingHipY + depth * 0.238;

  // Torso compresses slightly in 2D projection as athlete hinges forward.
  const torsoVisualLen = 0.255 - depth * 0.042;
  const shoulderY = hipY - torsoVisualLen;
  const headY = shoulderY - 0.088;

  // Feet & Ankles
  setPt(lm, POSE_INDEX.LEFT_ANKLE, centerX - footHalfWidth, ankleY);
  setPt(lm, POSE_INDEX.RIGHT_ANKLE, centerX + footHalfWidth, ankleY);
  setPt(lm, POSE_INDEX.LEFT_HEEL, centerX - footHalfWidth + 0.008, ankleY + 0.014);
  setPt(lm, POSE_INDEX.RIGHT_HEEL, centerX + footHalfWidth - 0.008, ankleY + 0.014);
  setPt(lm, POSE_INDEX.LEFT_FOOT_INDEX, centerX - footHalfWidth - 0.022, ankleY + 0.018);
  setPt(lm, POSE_INDEX.RIGHT_FOOT_INDEX, centerX + footHalfWidth + 0.022, ankleY + 0.018);

  // Knees (caving inward)
  setPt(lm, POSE_INDEX.LEFT_KNEE, centerX - kneeHalfWidth, kneeY);
  setPt(lm, POSE_INDEX.RIGHT_KNEE, centerX + kneeHalfWidth, kneeY);

  // Hips (tiny subtle asymmetry when fatigued)
  const asymY = depth * 0.006;
  setPt(lm, POSE_INDEX.LEFT_HIP, centerX - hipHalfWidth, hipY - asymY);
  setPt(lm, POSE_INDEX.RIGHT_HIP, centerX + hipHalfWidth, hipY + asymY);

  // Shoulders
  setPt(lm, POSE_INDEX.LEFT_SHOULDER, centerX - shoulderHalfWidth, shoulderY);
  setPt(lm, POSE_INDEX.RIGHT_SHOULDER, centerX + shoulderHalfWidth, shoulderY);

  // Arms out front / hands clasped
  setPt(lm, POSE_INDEX.LEFT_ELBOW, centerX - shoulderHalfWidth - 0.025 + depth * 0.03, shoulderY + 0.11 - depth * 0.05);
  setPt(lm, POSE_INDEX.RIGHT_ELBOW, centerX + shoulderHalfWidth + 0.025 - depth * 0.03, shoulderY + 0.11 - depth * 0.05);
  setPt(lm, POSE_INDEX.LEFT_WRIST, centerX - shoulderHalfWidth * (0.9 - depth * 0.55), shoulderY + 0.19 - depth * 0.11);
  setPt(lm, POSE_INDEX.RIGHT_WRIST, centerX + shoulderHalfWidth * (0.9 - depth * 0.55), shoulderY + 0.19 - depth * 0.11);

  // Head
  setPt(lm, POSE_INDEX.NOSE, centerX, headY + 0.012);
  setPt(lm, POSE_INDEX.LEFT_EAR, centerX - 0.032, headY);
  setPt(lm, POSE_INDEX.RIGHT_EAR, centerX + 0.032, headY);

  return lm;
}
