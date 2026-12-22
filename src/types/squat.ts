export interface PoseLandmark {
  x: number;
  y: number;
  z: number;
  visibility?: number;
  presence?: number;
}

export type InputSource = 'preview' | 'webcam' | 'video';

export type CameraFacingMode = 'user' | 'environment';

export type CameraViewMode = 'side' | 'front';

export type PreviewPresetId =
  | 'proper'
  | 'shallow'
  | 'forward_lean'
  | 'good_morning'
  | 'knee_cave';

export type SquatPhase = 'standing' | 'descending' | 'bottom' | 'ascending';

export type MuscleStatus = 'standby' | 'shallow' | 'approaching' | 'building';

export type BackStatus = 'standby' | 'safe' | 'watch' | 'risk';

export type RepGrade = 'clean' | 'shallow' | 'back-warning' | 'knee-cave';

export type AppTab = 'live' | 'guide' | 'history';

export interface JointAngles {
  kneeAngle: number;       // 180 = straight leg, ~90 = parallel squat, <75 = deep
  hipAngle: number;        // torso-femur angle: 180 = upright, ~70-90 = good bottom hinge
  torsoLean: number;       // degrees off vertical: 0 = upright, >45 = heavy lean
  shinAngle: number;       // degrees off vertical for forward knee travel
  hipDepthDelta: number;   // (hipY - kneeY) / femurLength; >= 0 means hip crease at/below knee
  kneeValgusRatio: number; // front view: kneeWidth / ankleWidth (<0.82 signals cave-in)
  hipLevelDelta: number;   // front view: |leftHipY - rightHipY| / hipWidth
  activeSide: 'left' | 'right' | 'both';
}

export interface FormIssue {
  id: 'depth' | 'forward-lean' | 'good-morning' | 'knee-cave' | 'hip-shift' | 'heel-drift';
  severity: 'safe' | 'watch' | 'risk';
  title: string;
  cue: string;
  segment: 'torso' | 'knees' | 'hips' | 'ankles';
}

export interface FrameAnalysis {
  tracking: boolean;
  confidence: number;
  viewMode: CameraViewMode;
  angles: JointAngles;
  muscleStatus: MuscleStatus;
  muscleHeadline: string;
  muscleDetail: string;
  backStatus: BackStatus;
  backHeadline: string;
  backDetail: string;
  primaryCue: string;
  primaryTone: 'neutral' | 'safe' | 'watch' | 'risk';
  issues: FormIssue[];
  depthPercent: number; // 0 (standing) to 100 (parallel or deeper)
  segmentColors: {
    torso: 'neutral' | 'safe' | 'watch' | 'risk';
    thighs: 'neutral' | 'safe' | 'watch' | 'risk';
    shins: 'neutral' | 'safe' | 'watch' | 'risk';
  };
}

export interface RepRecord {
  id: string;
  repNumber: number;
  timestamp: number;
  minKneeAngle: number;
  maxTorsoLean: number;
  minValgusRatio: number;
  durationSec: number;
  depthPercent: number;
  grade: RepGrade;
  note: string;
  hadGoodMorning: boolean;
}

export interface RepMachineState {
  phase: SquatPhase;
  repStartTime: number;
  minKneeAngle: number;
  maxTorsoLean: number;
  minHipAngle: number;
  maxDepthPercent: number;
  minValgusRatio: number;
  bottomKneeAngle: number;
  bottomTorsoLean: number;
  hadGoodMorning: boolean;
  completedCount: number;
  lastRep: RepRecord | null;
}

export interface SavedSession {
  id: string;
  date: number;
  source: InputSource;
  viewMode: CameraViewMode;
  totalReps: number;
  cleanReps: number;
  shallowReps: number;
  warningReps: number;
  avgDepthPercent: number;
  maxTorsoLean: number;
  reps: RepRecord[];
}

export interface PreviewPreset {
  id: PreviewPresetId;
  name: string;
  shortLabel: string;
  viewMode: CameraViewMode;
  summary: string;
  whatHappens: string;
  howToFix: string;
  expectedMuscle: string;
  expectedBack: string;
}

export interface RigDisplayOptions {
  mirror: boolean;
  showRig: boolean;
  showAngles: boolean;
  showIdealGuide: boolean;
  soundCues: boolean;
}
