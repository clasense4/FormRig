import type {
  BackStatus,
  CameraViewMode,
  FormIssue,
  FrameAnalysis,
  JointAngles,
  MuscleStatus,
  PoseLandmark,
  RepGrade,
  RepMachineState,
  RepRecord,
  SquatPhase,
} from '../types/squat';

/**
 * Standard MediaPipe Pose 33-landmark indices.
 */
export const POSE_INDEX = {
  NOSE: 0,
  LEFT_EAR: 7,
  RIGHT_EAR: 8,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
  LEFT_HEEL: 29,
  RIGHT_HEEL: 30,
  LEFT_FOOT_INDEX: 31,
  RIGHT_FOOT_INDEX: 32,
} as const;

export const MIN_VISIBILITY = 0.58;
export const MIN_JOINT_VISIBILITY = 0.45;
export const MIN_PRESENCE = 0.58;
export const MIN_JOINT_PRESENCE = 0.42;
export const MIN_HEAD_VISIBILITY = 0.5;

export const THRESHOLDS = {
  standingKnee: 158,
  descendingKnee: 146,
  parallelKnee: 102,
  deepKnee: 85,
  maxSafeTorsoLean: 42,
  riskTorsoLean: 52,
  goodMorningLeanJump: 9,
  minSafeValgusRatio: 0.84,
  riskValgusRatio: 0.72,
  maxHipLevelDelta: 0.14,
} as const;

/**
 * Computes the interior angle (0..180 deg) at point B formed by segments BA and BC.
 */
export function calculateAngle(a: PoseLandmark, b: PoseLandmark, c: PoseLandmark): number {
  const bax = a.x - b.x;
  const bay = a.y - b.y;
  const bcx = c.x - b.x;
  const bcy = c.y - b.y;

  const magBA = Math.hypot(bax, bay);
  const magBC = Math.hypot(bcx, bcy);
  if (magBA < 1e-6 || magBC < 1e-6) {
    return 180;
  }

  const cosTheta = (bax * bcx + bay * bcy) / (magBA * magBC);
  const clamped = Math.max(-1, Math.min(1, cosTheta));
  return (Math.acos(clamped) * 180) / Math.PI;
}

/**
 * Computes the angle (0..90 deg) between vector (from -> to) and straight vertical upward (0, -1).
 */
export function angleFromVertical(from: PoseLandmark, to: PoseLandmark): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const mag = Math.hypot(dx, dy);
  if (mag < 1e-6) {
    return 0;
  }
  const cosTheta = Math.abs(dy) / mag;
  const clamped = Math.max(0, Math.min(1, cosTheta));
  return (Math.acos(clamped) * 180) / Math.PI;
}

function getVis(lm: PoseLandmark | undefined): number {
  if (!lm) return 0;
  return lm.visibility ?? 1;
}

function getPres(lm: PoseLandmark | undefined): number {
  if (!lm) return 0;
  return lm.presence ?? 1;
}

function midpoint(a: PoseLandmark, b: PoseLandmark): PoseLandmark {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    z: (a.z + b.z) / 2,
    visibility: Math.min(getVis(a), getVis(b)),
    presence: Math.min(getPres(a), getPres(b)),
  };
}

function averageVisibility(landmarks: PoseLandmark[], indices: number[]): number {
  if (indices.length === 0) return 0;
  let sum = 0;
  for (const idx of indices) {
    sum += getVis(landmarks[idx]);
  }
  return sum / indices.length;
}

function averagePresence(landmarks: PoseLandmark[], indices: number[]): number {
  if (indices.length === 0) return 0;
  let sum = 0;
  for (const idx of indices) {
    sum += getPres(landmarks[idx]);
  }
  return sum / indices.length;
}

function isInFrame(lm: PoseLandmark | undefined, margin = 0.08): boolean {
  if (!lm) return false;
  return (
    Number.isFinite(lm.x) &&
    Number.isFinite(lm.y) &&
    lm.x >= -margin &&
    lm.x <= 1 + margin &&
    lm.y >= -margin &&
    lm.y <= 1 + margin
  );
}

function hasValidHeadAnchor(landmarks: PoseLandmark[]): { ok: boolean; head: PoseLandmark | null } {
  const candidates = [
    landmarks[POSE_INDEX.NOSE],
    landmarks[POSE_INDEX.LEFT_EAR],
    landmarks[POSE_INDEX.RIGHT_EAR],
  ];
  let best: PoseLandmark | null = null;
  let bestScore = 0;

  for (const lm of candidates) {
    if (!lm || !isInFrame(lm)) continue;
    const vis = getVis(lm);
    const pres = getPres(lm);
    const score = Math.min(vis, pres);
    if (vis >= MIN_HEAD_VISIBILITY && pres >= MIN_JOINT_PRESENCE && score > bestScore) {
      bestScore = score;
      best = lm;
    }
  }
  return { ok: best !== null, head: best };
}

function segLen(a: PoseLandmark, b: PoseLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Validates that detected landmarks plausibly represent a full-body human
 * (standing or squatting) rather than a chair, doorframe, coat, or other object.
 */
export function isPlausibleHumanPose(
  landmarks: PoseLandmark[],
  viewMode: CameraViewMode,
): boolean {
  if (!landmarks || landmarks.length < 29) {
    return false;
  }

  const headCheck = hasValidHeadAnchor(landmarks);
  if (!headCheck.ok || !headCheck.head) {
    return false;
  }
  const head = headCheck.head;

  if (viewMode === 'front') {
    const core = [
      POSE_INDEX.LEFT_SHOULDER,
      POSE_INDEX.RIGHT_SHOULDER,
      POSE_INDEX.LEFT_HIP,
      POSE_INDEX.RIGHT_HIP,
      POSE_INDEX.LEFT_KNEE,
      POSE_INDEX.RIGHT_KNEE,
      POSE_INDEX.LEFT_ANKLE,
      POSE_INDEX.RIGHT_ANKLE,
    ];
    for (const idx of core) {
      const lm = landmarks[idx];
      if (!isInFrame(lm) || getVis(lm) < MIN_JOINT_VISIBILITY || getPres(lm) < MIN_JOINT_PRESENCE) {
        return false;
      }
    }
    if (averageVisibility(landmarks, core) < MIN_VISIBILITY) return false;
    if (averagePresence(landmarks, core) < MIN_PRESENCE) return false;

    const ls = landmarks[POSE_INDEX.LEFT_SHOULDER];
    const rs = landmarks[POSE_INDEX.RIGHT_SHOULDER];
    const lh = landmarks[POSE_INDEX.LEFT_HIP];
    const rh = landmarks[POSE_INDEX.RIGHT_HIP];
    const lk = landmarks[POSE_INDEX.LEFT_KNEE];
    const rk = landmarks[POSE_INDEX.RIGHT_KNEE];
    const la = landmarks[POSE_INDEX.LEFT_ANKLE];
    const ra = landmarks[POSE_INDEX.RIGHT_ANKLE];

    const midShoulder = midpoint(ls, rs);
    const midHip = midpoint(lh, rh);
    const midKnee = midpoint(lk, rk);
    const midAnkle = midpoint(la, ra);

    // Upright vertical ordering (allows deep squat foreshortening).
    if (head.y >= midHip.y - 0.04) return false;
    if (midHip.y <= midShoulder.y - 0.03) return false;
    if (midAnkle.y <= midKnee.y - 0.03) return false;
    if (midAnkle.y - head.y < 0.28) return false;

    // Human-scale body widths & segment lengths.
    const shoulderWidth = segLen(ls, rs);
    const hipWidth = segLen(lh, rh);
    const torsoLen = segLen(midShoulder, midHip);
    const avgShinLen = (segLen(lk, la) + segLen(rk, ra)) / 2;

    if (shoulderWidth < 0.035 || hipWidth < 0.025) return false;
    if (torsoLen < 0.075 || avgShinLen < 0.065) return false;
    // Reject absurdly flattened/elongated shapes (e.g. horizontal bars or poles).
    if (avgShinLen / torsoLen < 0.35 || avgShinLen / torsoLen > 2.2) return false;
    if (shoulderWidth / torsoLen > 1.8) return false;
    return true;
  }

  // Side view: validate the cleaner side facing the camera.
  const leftIndices = [
    POSE_INDEX.LEFT_SHOULDER,
    POSE_INDEX.LEFT_HIP,
    POSE_INDEX.LEFT_KNEE,
    POSE_INDEX.LEFT_ANKLE,
  ];
  const rightIndices = [
    POSE_INDEX.RIGHT_SHOULDER,
    POSE_INDEX.RIGHT_HIP,
    POSE_INDEX.RIGHT_KNEE,
    POSE_INDEX.RIGHT_ANKLE,
  ];
  const leftConf = averageVisibility(landmarks, leftIndices);
  const rightConf = averageVisibility(landmarks, rightIndices);
  const activeIndices = leftConf >= rightConf ? leftIndices : rightIndices;

  for (const idx of activeIndices) {
    const lm = landmarks[idx];
    if (!isInFrame(lm) || getVis(lm) < MIN_JOINT_VISIBILITY || getPres(lm) < MIN_JOINT_PRESENCE) {
      return false;
    }
  }
  if (averageVisibility(landmarks, activeIndices) < MIN_VISIBILITY) return false;
  if (averagePresence(landmarks, activeIndices) < MIN_PRESENCE) return false;

  const [shoulderIdx, hipIdx, kneeIdx, ankleIdx] = activeIndices;
  const shoulder = landmarks[shoulderIdx];
  const hip = landmarks[hipIdx];
  const knee = landmarks[kneeIdx];
  const ankle = landmarks[ankleIdx];

  // Upright vertical ordering (allows deep forward-lean squat).
  if (head.y >= hip.y - 0.03) return false;
  if (hip.y <= shoulder.y - 0.04) return false;
  if (ankle.y <= knee.y - 0.04) return false;
  if (ankle.y - head.y < 0.28) return false;

  // Segment length & human limb-ratio sanity checks.
  const torsoLen = segLen(shoulder, hip);
  const femurLen = segLen(hip, knee);
  const shinLen = segLen(knee, ankle);
  if (torsoLen < 0.08 || femurLen < 0.06 || shinLen < 0.06) return false;

  const femurToTorso = femurLen / torsoLen;
  const shinToTorso = shinLen / torsoLen;
  const shinToFemur = shinLen / femurLen;
  if (femurToTorso < 0.4 || femurToTorso > 2.1) return false;
  if (shinToTorso < 0.4 || shinToTorso > 2.1) return false;
  if (shinToFemur < 0.4 || shinToFemur > 2.1) return false;

  return true;
}

function emptyAnalysis(viewMode: CameraViewMode, confidence: number): FrameAnalysis {
  return {
    tracking: false,
    confidence,
    viewMode,
    angles: {
      kneeAngle: 180,
      hipAngle: 180,
      torsoLean: 0,
      shinAngle: 0,
      hipDepthDelta: -1,
      kneeValgusRatio: 1,
      hipLevelDelta: 0,
      activeSide: 'both',
    },
    muscleStatus: 'standby',
    muscleHeadline: 'Step into frame',
    muscleDetail: 'Keep shoulders, hips, knees, and ankles visible.',
    backStatus: 'standby',
    backHeadline: 'Waiting for pose',
    backDetail: 'Stand about 6 to 8 feet back in good lighting.',
    primaryCue: 'Show your full body from head to ankles so the auto-rig can lock on.',
    primaryTone: 'neutral',
    issues: [],
    depthPercent: 0,
    segmentColors: {
      torso: 'neutral',
      thighs: 'neutral',
      shins: 'neutral',
    },
  };
}

/**
 * Estimates whether the camera view is closer to side-on or front-on if desired,
 * using shoulder width relative to torso height.
 */
export function detectSuggestedView(landmarks: PoseLandmark[]): CameraViewMode {
  const ls = landmarks[POSE_INDEX.LEFT_SHOULDER];
  const rs = landmarks[POSE_INDEX.RIGHT_SHOULDER];
  const lh = landmarks[POSE_INDEX.LEFT_HIP];
  const rh = landmarks[POSE_INDEX.RIGHT_HIP];
  if (!ls || !rs || !lh || !rh) return 'side';

  const shoulderWidth = Math.abs(ls.x - rs.x);
  const torsoHeight = Math.hypot(
    (ls.x + rs.x) / 2 - (lh.x + rh.x) / 2,
    (ls.y + rs.y) / 2 - (lh.y + rh.y) / 2,
  );
  if (torsoHeight < 1e-4) return 'side';
  return shoulderWidth / torsoHeight > 0.5 ? 'front' : 'side';
}

export function extractJointAngles(
  landmarks: PoseLandmark[],
  viewMode: CameraViewMode,
): { angles: JointAngles; confidence: number; ok: boolean } {
  if (!landmarks || landmarks.length < 29) {
    return {
      angles: {
        kneeAngle: 180,
        hipAngle: 180,
        torsoLean: 0,
        shinAngle: 0,
        hipDepthDelta: -1,
        kneeValgusRatio: 1,
        hipLevelDelta: 0,
        activeSide: 'both',
      },
      confidence: 0,
      ok: false,
    };
  }

  const leftIndices = [
    POSE_INDEX.LEFT_SHOULDER,
    POSE_INDEX.LEFT_HIP,
    POSE_INDEX.LEFT_KNEE,
    POSE_INDEX.LEFT_ANKLE,
  ];
  const rightIndices = [
    POSE_INDEX.RIGHT_SHOULDER,
    POSE_INDEX.RIGHT_HIP,
    POSE_INDEX.RIGHT_KNEE,
    POSE_INDEX.RIGHT_ANKLE,
  ];

  const leftConf = averageVisibility(landmarks, leftIndices);
  const rightConf = averageVisibility(landmarks, rightIndices);

  if (!isPlausibleHumanPose(landmarks, viewMode)) {
    return {
      angles: {
        kneeAngle: 180,
        hipAngle: 180,
        torsoLean: 0,
        shinAngle: 0,
        hipDepthDelta: -1,
        kneeValgusRatio: 1,
        hipLevelDelta: 0,
        activeSide: 'both',
      },
      confidence: Math.max(leftConf, rightConf),
      ok: false,
    };
  }

  if (viewMode === 'front') {

    const ls = landmarks[POSE_INDEX.LEFT_SHOULDER];
    const rs = landmarks[POSE_INDEX.RIGHT_SHOULDER];
    const lh = landmarks[POSE_INDEX.LEFT_HIP];
    const rh = landmarks[POSE_INDEX.RIGHT_HIP];
    const lk = landmarks[POSE_INDEX.LEFT_KNEE];
    const rk = landmarks[POSE_INDEX.RIGHT_KNEE];
    const la = landmarks[POSE_INDEX.LEFT_ANKLE];
    const ra = landmarks[POSE_INDEX.RIGHT_ANKLE];

    const midShoulder = midpoint(ls, rs);
    const midHip = midpoint(lh, rh);
    const leftKneeAngle = calculateAngle(lh, lk, la);
    const rightKneeAngle = calculateAngle(rh, rk, ra);
    const kneeAngle = (leftKneeAngle + rightKneeAngle) / 2;

    // In front view, approximate apparent squat depth using thigh vertical foreshortening.
    const femurLen = Math.max(
      0.01,
      (Math.hypot(lh.x - lk.x, lh.y - lk.y) + Math.hypot(rh.x - rk.x, rh.y - rk.y)) / 2,
    );
    const hipY = (lh.y + rh.y) / 2;
    const kneeY = (lk.y + rk.y) / 2;
    const hipDepthDelta = (hipY - kneeY) / femurLen;

    const hipAngle = (calculateAngle(ls, lh, lk) + calculateAngle(rs, rh, rk)) / 2;
    // Lateral lean in front view (side bending / torso shift).
    const torsoLean = angleFromVertical(midHip, midShoulder);
    const shinAngle =
      (angleFromVertical(la, lk) + angleFromVertical(ra, rk)) / 2;

    const ankleWidth = Math.max(0.03, Math.abs(la.x - ra.x));
    const kneeWidth = Math.abs(lk.x - rk.x);
    const kneeValgusRatio = kneeWidth / ankleWidth;

    const hipWidth = Math.max(0.03, Math.abs(lh.x - rh.x));
    const hipLevelDelta = Math.abs(lh.y - rh.y) / hipWidth;

    return {
      ok: true,
      confidence: (leftConf + rightConf) / 2,
      angles: {
        kneeAngle,
        hipAngle,
        torsoLean,
        shinAngle,
        hipDepthDelta,
        kneeValgusRatio,
        hipLevelDelta,
        activeSide: 'both',
      },
    };
  }

  // Side view: pick the cleaner side (closer to camera).
  const activeSide: 'left' | 'right' = leftConf >= rightConf ? 'left' : 'right';
  const sideConf = Math.max(leftConf, rightConf);
  if (sideConf < MIN_VISIBILITY) {
    return {
      angles: {
        kneeAngle: 180,
        hipAngle: 180,
        torsoLean: 0,
        shinAngle: 0,
        hipDepthDelta: -1,
        kneeValgusRatio: 1,
        hipLevelDelta: 0,
        activeSide,
      },
      confidence: sideConf,
      ok: false,
    };
  }

  const shoulder = landmarks[activeSide === 'left' ? POSE_INDEX.LEFT_SHOULDER : POSE_INDEX.RIGHT_SHOULDER];
  const hip = landmarks[activeSide === 'left' ? POSE_INDEX.LEFT_HIP : POSE_INDEX.RIGHT_HIP];
  const knee = landmarks[activeSide === 'left' ? POSE_INDEX.LEFT_KNEE : POSE_INDEX.RIGHT_KNEE];
  const ankle = landmarks[activeSide === 'left' ? POSE_INDEX.LEFT_ANKLE : POSE_INDEX.RIGHT_ANKLE];

  const kneeAngle = calculateAngle(hip, knee, ankle);
  const hipAngle = calculateAngle(shoulder, hip, knee);
  const torsoLean = angleFromVertical(hip, shoulder);
  const shinAngle = angleFromVertical(ankle, knee);

  const femurLen = Math.max(0.01, Math.hypot(hip.x - knee.x, hip.y - knee.y));
  const hipDepthDelta = (hip.y - knee.y) / femurLen;

  return {
    ok: true,
    confidence: sideConf,
    angles: {
      kneeAngle,
      hipAngle,
      torsoLean,
      shinAngle,
      hipDepthDelta,
      kneeValgusRatio: 1,
      hipLevelDelta: 0,
      activeSide,
    },
  };
}

/**
 * Normalizes depth from 0% (standing ~170°) to 100% (parallel ~95° or hip crease below knee).
 */
export function computeDepthPercent(angles: JointAngles, viewMode: CameraViewMode): number {
  if (viewMode === 'front') {
    // In front view, hip crease approaching knee Y is the clearest signal.
    // hipDepthDelta goes from around -1.3 (standing) to >= 0 (parallel).
    const fromHeight = ((angles.hipDepthDelta + 1.25) / 1.25) * 100;
    return Math.round(Math.max(0, Math.min(100, fromHeight)));
  }
  const fromKnee = ((168 - angles.kneeAngle) / (168 - 95)) * 100;
  return Math.round(Math.max(0, Math.min(100, fromKnee)));
}

/**
 * Evaluates a single frame of pose landmarks and answers the user's two questions:
 * 1) Is this building muscle (depth & alignment)?
 * 2) Is my back safe (torso lean & shear load)?
 */
export function analyzeSquatFrame(
  landmarks: PoseLandmark[],
  viewMode: CameraViewMode,
  phase: SquatPhase = 'standing',
  hadGoodMorning = false,
): FrameAnalysis {
  const extracted = extractJointAngles(landmarks, viewMode);
  if (!extracted.ok) {
    return emptyAnalysis(viewMode, extracted.confidence);
  }

  const { angles, confidence } = extracted;
  const depthPercent = computeDepthPercent(angles, viewMode);
  const inSquat =
    viewMode === 'front'
      ? depthPercent >= 22 || phase !== 'standing'
      : angles.kneeAngle < THRESHOLDS.standingKnee || phase !== 'standing';

  const issues: FormIssue[] = [];

  // 1. Back / Spine Safety Evaluation
  let backStatus: BackStatus = 'safe';
  let backHeadline = 'Neutral spine';
  let backDetail = `Torso lean ${Math.round(angles.torsoLean)}° — low shear on your lower back.`;

  if (viewMode === 'side') {
    if (hadGoodMorning && (phase === 'ascending' || phase === 'bottom')) {
      backStatus = 'risk';
      backHeadline = 'Hips rising first';
      backDetail = 'Chest dipped as you stood up, shifting load onto your lower back.';
      issues.push({
        id: 'good-morning',
        severity: 'risk',
        title: 'Good-morning ascent',
        cue: 'Drive your shoulders up at the same speed as your hips.',
        segment: 'torso',
      });
    } else if (angles.torsoLean >= THRESHOLDS.riskTorsoLean) {
      backStatus = 'risk';
      backHeadline = 'High back strain';
      backDetail = `Torso leaned ${Math.round(angles.torsoLean)}° forward (keep under ${THRESHOLDS.maxSafeTorsoLean}°).`;
      issues.push({
        id: 'forward-lean',
        severity: 'risk',
        title: 'Excessive forward lean',
        cue: 'Keep your chest proud and brace your core to protect your lower back.',
        segment: 'torso',
      });
    } else if (angles.torsoLean >= THRESHOLDS.maxSafeTorsoLean && inSquat) {
      backStatus = 'watch';
      backHeadline = 'Watch forward lean';
      backDetail = `Torso at ${Math.round(angles.torsoLean)}° — stay tall as you go deeper.`;
      issues.push({
        id: 'forward-lean',
        severity: 'watch',
        title: 'Forward lean climbing',
        cue: 'Lift your sternum slightly and sit straighter between your heels.',
        segment: 'torso',
      });
    } else if (!inSquat) {
      backStatus = 'safe';
      backHeadline = 'Ready & upright';
      backDetail = 'Brace your core before starting your descent.';
    }

    if (inSquat && angles.shinAngle > 38) {
      issues.push({
        id: 'heel-drift',
        severity: 'watch',
        title: 'Forward knee drift',
        cue: 'Keep weight mid-foot to heel so your ankles stay grounded.',
        segment: 'ankles',
      });
    }
  } else {
    // Front view checks torso side-tilt, hip levelness, and knee cave (valgus).
    if (angles.torsoLean > 14) {
      backStatus = 'risk';
      backHeadline = 'Torso tilting sideways';
      backDetail = `Side bend of ${Math.round(angles.torsoLean)}° puts uneven load on your spine.`;
      issues.push({
        id: 'forward-lean',
        severity: 'risk',
        title: 'Lateral torso tilt',
        cue: 'Stack your shoulders directly over the middle of your hips.',
        segment: 'torso',
      });
    } else if (angles.hipLevelDelta > THRESHOLDS.maxHipLevelDelta && inSquat) {
      backStatus = 'watch';
      backHeadline = 'Uneven hip shift';
      backDetail = 'One hip is sitting lower than the other.';
      issues.push({
        id: 'hip-shift',
        severity: 'watch',
        title: 'Hip shift detected',
        cue: 'Distribute weight evenly through both feet as you press up.',
        segment: 'hips',
      });
    } else {
      backStatus = 'safe';
      backHeadline = 'Balanced midline';
      backDetail = 'Shoulders and hips are tracking level across center.';
    }

    if (inSquat && angles.kneeValgusRatio < THRESHOLDS.riskValgusRatio) {
      issues.push({
        id: 'knee-cave',
        severity: 'risk',
        title: 'Knees caving inward',
        cue: 'Push both knees outward so they track over your pinky toes.',
        segment: 'knees',
      });
    } else if (inSquat && angles.kneeValgusRatio < THRESHOLDS.minSafeValgusRatio) {
      issues.push({
        id: 'knee-cave',
        severity: 'watch',
        title: 'Slight knee cave',
        cue: 'Press knees gently outward to keep glutes engaged.',
        segment: 'knees',
      });
    }
  }

  // 2. Muscle Stimulus Evaluation (Depth & Engagement)
  let muscleStatus: MuscleStatus = 'standby';
  let muscleHeadline = 'Ready to squat';
  let muscleDetail = 'Lower hips slowly to reach full quad and glute depth.';

  const isParallelOrDeeper =
    viewMode === 'front'
      ? depthPercent >= 82 || angles.hipDepthDelta >= -0.2
      : angles.kneeAngle <= THRESHOLDS.parallelKnee || angles.hipDepthDelta >= -0.05;
  const isDeep =
    viewMode === 'front'
      ? depthPercent >= 95 || angles.hipDepthDelta >= 0.05
      : angles.kneeAngle <= THRESHOLDS.deepKnee || angles.hipDepthDelta >= 0.1;

  if (!inSquat) {
    muscleStatus = 'standby';
    muscleHeadline = 'Standing start';
    muscleDetail = 'Descend with control until your thighs hit parallel.';
  } else if (isDeep) {
    muscleStatus = 'building';
    muscleHeadline = 'Full muscle stimulus';
    muscleDetail = 'Deep range fires quads, glutes, and adductors strongly.';
  } else if (isParallelOrDeeper) {
    muscleStatus = 'building';
    muscleHeadline = 'Building muscle';
    muscleDetail = `Good parallel depth (${depthPercent}%) — strong quad and glute tension.`;
  } else if (depthPercent >= 55) {
    muscleStatus = phase === 'descending' ? 'approaching' : 'approaching';
    muscleHeadline = phase === 'descending' ? 'Lowering toward parallel' : 'Almost parallel';
    muscleDetail =
      phase === 'descending'
        ? `At ${depthPercent}% depth — keep descending smoothly to parallel.`
        : `At ${depthPercent}% depth — drop a little lower for full glute activation.`;
    if (phase === 'bottom' || phase === 'ascending') {
      issues.push({
        id: 'depth',
        severity: 'watch',
        title: 'Slightly shallow depth',
        cue: 'Sink 2 to 3 inches deeper until your hip crease matches your knee.',
        segment: 'hips',
      });
    }
  } else if (phase === 'descending') {
    muscleStatus = 'standby';
    muscleHeadline = 'Descending';
    muscleDetail = `At ${depthPercent}% depth — continue sitting down between your heels.`;
  } else {
    muscleStatus = 'shallow';
    muscleHeadline = 'Too shallow';
    muscleDetail = `Only ${depthPercent}% depth — limited muscle growth stimulus.`;
    if (phase === 'bottom' || phase === 'ascending') {
      issues.push({
        id: 'depth',
        severity: 'watch',
        title: 'Shallow squat',
        cue: 'Sit lower between your knees to get full leg muscle work.',
        segment: 'hips',
      });
    }
  }

  // Front view knee cave directly reduces glute quality and joint safety.
  const severeValgus = issues.find((i) => i.id === 'knee-cave' && i.severity === 'risk');
  const watchValgus = issues.find((i) => i.id === 'knee-cave' && i.severity === 'watch');

  // 3. Primary Coaching Cue (prioritize spine risk > knee cave > depth > positive)
  let primaryCue = 'Lower smoothly with your chest tall and knees tracking over your toes.';
  let primaryTone: 'neutral' | 'safe' | 'watch' | 'risk' = 'neutral';

  const topRisk = issues.find((i) => i.severity === 'risk');
  const topWatch = issues.find((i) => i.severity === 'watch');

  if (topRisk) {
    primaryCue = topRisk.cue;
    primaryTone = 'risk';
  } else if (topWatch) {
    primaryCue = topWatch.cue;
    primaryTone = 'watch';
  } else if (muscleStatus === 'building' && backStatus === 'safe') {
    primaryCue = 'Hold that depth, stay braced, and drive smoothly through mid-foot.';
    primaryTone = 'safe';
  } else if (inSquat) {
    primaryCue = 'Controlled tempo — keep your chest up and sink toward parallel.';
    primaryTone = 'neutral';
  }

  const segmentColors: FrameAnalysis['segmentColors'] = {
    torso:
      backStatus === 'risk'
        ? 'risk'
        : backStatus === 'watch'
          ? 'watch'
          : inSquat
            ? 'safe'
            : 'neutral',
    thighs: severeValgus
      ? 'risk'
      : watchValgus
        ? 'watch'
        : muscleStatus === 'building'
          ? 'safe'
          : muscleStatus === 'shallow'
            ? 'watch'
            : 'neutral',
    shins:
      severeValgus
        ? 'risk'
        : issues.some((i) => i.id === 'heel-drift' || i.id === 'knee-cave')
          ? 'watch'
          : inSquat
            ? 'safe'
            : 'neutral',
  };

  return {
    tracking: true,
    confidence,
    viewMode,
    angles,
    muscleStatus,
    muscleHeadline,
    muscleDetail,
    backStatus,
    backHeadline,
    backDetail,
    primaryCue,
    primaryTone,
    issues,
    depthPercent,
    segmentColors,
  };
}

export function createRepMachine(): RepMachineState {
  return {
    phase: 'standing',
    repStartTime: 0,
    minKneeAngle: 180,
    maxTorsoLean: 0,
    minHipAngle: 180,
    maxDepthPercent: 0,
    minValgusRatio: 1,
    bottomKneeAngle: 180,
    bottomTorsoLean: 0,
    hadGoodMorning: false,
    completedCount: 0,
    lastRep: null,
  };
}

/**
 * Pure hysteretic rep counter state machine.
 * Returns a new state object and an optional completed RepRecord.
 */
export function stepRepMachine(
  state: RepMachineState,
  angles: JointAngles,
  viewMode: CameraViewMode,
  timestampMs: number,
): { nextState: RepMachineState; completedRep: RepRecord | null } {
  const depthPercent = computeDepthPercent(angles, viewMode);
  const knee = angles.kneeAngle;

  // Use depthPercent in front view because 2D front knee angles appear wider.
  const isGoingDown =
    viewMode === 'front' ? depthPercent >= 25 : knee <= THRESHOLDS.descendingKnee;
  const isStandingBackUp =
    viewMode === 'front' ? depthPercent <= 14 : knee >= THRESHOLDS.standingKnee;
  const isDeepEnoughToBeBottom =
    viewMode === 'front' ? depthPercent >= 42 : knee <= 130;

  let next: RepMachineState = { ...state, lastRep: null };

  if (state.phase === 'standing') {
    if (isGoingDown) {
      next = {
        ...next,
        phase: 'descending',
        repStartTime: timestampMs,
        minKneeAngle: knee,
        maxTorsoLean: angles.torsoLean,
        minHipAngle: angles.hipAngle,
        maxDepthPercent: depthPercent,
        minValgusRatio: angles.kneeValgusRatio,
        bottomKneeAngle: knee,
        bottomTorsoLean: angles.torsoLean,
        hadGoodMorning: false,
      };
    }
    return { nextState: next, completedRep: null };
  }

  // Track peak values across the active rep.
  next.minKneeAngle = Math.min(next.minKneeAngle, knee);
  next.maxTorsoLean = Math.max(next.maxTorsoLean, angles.torsoLean);
  next.minHipAngle = Math.min(next.minHipAngle, angles.hipAngle);
  next.maxDepthPercent = Math.max(next.maxDepthPercent, depthPercent);
  if (viewMode === 'front' && depthPercent >= 40) {
    next.minValgusRatio = Math.min(next.minValgusRatio, angles.kneeValgusRatio);
  }

  if (state.phase === 'descending') {
    if (isDeepEnoughToBeBottom && depthPercent >= state.maxDepthPercent - 3) {
      next.bottomKneeAngle = next.minKneeAngle;
      next.bottomTorsoLean = angles.torsoLean;
    }
    // Transition to ascending once the athlete clearly reverses upward.
    const reversedUp =
      isDeepEnoughToBeBottom &&
      (viewMode === 'front'
        ? depthPercent < state.maxDepthPercent - 8
        : knee > state.minKneeAngle + 8);
    if (reversedUp) {
      next.phase = 'ascending';
    } else if (isDeepEnoughToBeBottom && depthPercent >= 82) {
      next.phase = 'bottom';
      next.bottomKneeAngle = Math.min(next.bottomKneeAngle, knee);
      next.bottomTorsoLean = Math.max(next.bottomTorsoLean, angles.torsoLean);
    } else if (isStandingBackUp) {
      // Aborted tiny bend, don't count as rep.
      next.phase = 'standing';
    }
    return { nextState: next, completedRep: null };
  }

  if (state.phase === 'bottom') {
    const startedUp =
      viewMode === 'front'
        ? depthPercent < state.maxDepthPercent - 8
        : knee > state.minKneeAngle + 8;
    if (startedUp) {
      next.phase = 'ascending';
    }
    return { nextState: next, completedRep: null };
  }

  // Ascending phase: detect "good morning" pattern where torso leans more forward while legs extend.
  if (viewMode === 'side') {
    const legsExtending = knee > state.bottomKneeAngle + 10;
    const torsoCollapsedMore =
      angles.torsoLean > state.bottomTorsoLean + THRESHOLDS.goodMorningLeanJump;
    if (legsExtending && torsoCollapsedMore && knee < 150) {
      next.hadGoodMorning = true;
    }
  }

  if (isStandingBackUp) {
    const durationSec = Math.max(0.6, (timestampMs - state.repStartTime) / 1000);
    // Ignore unrealistically fast flicker under 0.45s unless in unit test timestamps >= 450ms.
    if (timestampMs - state.repStartTime >= 400 && state.maxDepthPercent >= 32) {
      const repNumber = state.completedCount + 1;
      const reachedParallel =
        viewMode === 'front'
          ? state.maxDepthPercent >= 80
          : state.minKneeAngle <= THRESHOLDS.parallelKnee + 3 || state.maxDepthPercent >= 85;
      const backRisk =
        viewMode === 'side'
          ? state.hadGoodMorning || state.maxTorsoLean >= THRESHOLDS.riskTorsoLean
          : state.maxTorsoLean > 14;
      const valgusRisk =
        viewMode === 'front' && state.minValgusRatio < THRESHOLDS.minSafeValgusRatio;

      let grade: RepGrade = 'clean';
      let note = 'Great depth and neutral spine';
      if (backRisk) {
        grade = 'back-warning';
        note = state.hadGoodMorning
          ? 'Hips shot up before chest'
          : `Torso leaned ${Math.round(state.maxTorsoLean)}° forward`;
      } else if (valgusRisk) {
        grade = 'knee-cave';
        note = 'Knees caved inward on rep';
      } else if (!reachedParallel) {
        grade = 'shallow';
        note = `Stopped at ${state.maxDepthPercent}% depth`;
      } else if (state.minKneeAngle <= THRESHOLDS.deepKnee) {
        note = 'Deep squat, strong stimulus';
      }

      const completedRep: RepRecord = {
        id: `rep-${timestampMs}-${repNumber}`,
        repNumber,
        timestamp: timestampMs,
        minKneeAngle: Math.round(state.minKneeAngle),
        maxTorsoLean: Math.round(state.maxTorsoLean),
        minValgusRatio: Number(state.minValgusRatio.toFixed(2)),
        durationSec: Number(durationSec.toFixed(1)),
        depthPercent: state.maxDepthPercent,
        grade,
        note,
        hadGoodMorning: state.hadGoodMorning,
      };

      return {
        nextState: {
          ...next,
          phase: 'standing',
          completedCount: repNumber,
          lastRep: completedRep,
          hadGoodMorning: false,
        },
        completedRep,
      };
    }

    return {
      nextState: {
        ...next,
        phase: 'standing',
        hadGoodMorning: false,
      },
      completedRep: null,
    };
  }

  return { nextState: next, completedRep: null };
}
