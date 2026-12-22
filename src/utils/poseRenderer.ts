import type {
  CameraViewMode,
  FrameAnalysis,
  PoseLandmark,
  RigDisplayOptions,
} from '../types/squat';
import { POSE_INDEX } from './squatBiomechanics';

const TONE_HEX = {
  neutral: '#38BDF8',
  safe: '#10B981',
  watch: '#F59E0B',
  risk: '#F43F5E',
} as const;

export interface RenderViewport {
  offsetX: number;
  offsetY: number;
  drawWidth: number;
  drawHeight: number;
}

/**
 * Computes object-cover or object-contain video rectangle inside the canvas
 * so skeleton landmarks stay pinned directly onto the athlete's body.
 */
export function computeContainedRect(
  canvasW: number,
  canvasH: number,
  mediaW: number,
  mediaH: number,
): RenderViewport {
  if (mediaW <= 0 || mediaH <= 0 || canvasW <= 0 || canvasH <= 0) {
    return { offsetX: 0, offsetY: 0, drawWidth: canvasW, drawHeight: canvasH };
  }
  const mediaAspect = mediaW / mediaH;
  const canvasAspect = canvasW / canvasH;

  if (mediaAspect > canvasAspect) {
    const drawWidth = canvasW;
    const drawHeight = canvasW / mediaAspect;
    return {
      offsetX: 0,
      offsetY: (canvasH - drawHeight) / 2,
      drawWidth,
      drawHeight,
    };
  }

  const drawHeight = canvasH;
  const drawWidth = canvasH * mediaAspect;
  return {
    offsetX: (canvasW - drawWidth) / 2,
    offsetY: 0,
    drawWidth,
    drawHeight,
  };
}

function projectPoint(
  lm: PoseLandmark,
  rect: RenderViewport,
  mirror: boolean,
): { x: number; y: number } {
  const normX = mirror ? 1 - lm.x : lm.x;
  return {
    x: rect.offsetX + normX * rect.drawWidth,
    y: rect.offsetY + lm.y * rect.drawHeight,
  };
}

function drawLine(
  ctx: CanvasRenderingContext2D,
  a: { x: number; y: number },
  b: { x: number; y: number },
  color: string,
  width: number,
  dashed = false,
): void {
  ctx.save();
  ctx.beginPath();
  if (dashed) ctx.setLineDash([5, 5]);
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}

function drawJointNode(
  ctx: CanvasRenderingContext2D,
  pt: { x: number; y: number },
  radius: number,
  strokeColor: string,
  primary = false,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, radius + (primary ? 2.5 : 0), 0, Math.PI * 2);
  ctx.fillStyle = '#0A0D12';
  ctx.fill();
  ctx.lineWidth = primary ? 2.5 : 1.75;
  ctx.strokeStyle = strokeColor;
  ctx.stroke();

  if (primary) {
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, Math.max(2, radius * 0.42), 0, Math.PI * 2);
    ctx.fillStyle = strokeColor;
    ctx.fill();
  }
  ctx.restore();
}

function drawAngleLabel(
  ctx: CanvasRenderingContext2D,
  pt: { x: number; y: number },
  label: string,
  color: string,
  offsetX: number,
  offsetY: number,
): void {
  const x = pt.x + offsetX;
  const y = pt.y + offsetY;
  ctx.save();
  ctx.font = '600 11px "IBM Plex Mono", ui-monospace, monospace';
  const metrics = ctx.measureText(label);
  const padX = 6;
  const boxW = metrics.width + padX * 2;
  const boxH = 20;

  ctx.fillStyle = 'rgba(10, 13, 18, 0.86)';
  ctx.strokeStyle = 'rgba(44, 56, 75, 0.9)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x - boxW / 2, y - boxH / 2, boxW, boxH, 4);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y + 0.5);
  ctx.restore();
}

function drawAngleArc(
  ctx: CanvasRenderingContext2D,
  vertex: { x: number; y: number },
  a: { x: number; y: number },
  b: { x: number; y: number },
  radius: number,
  color: string,
): void {
  const ang1 = Math.atan2(a.y - vertex.y, a.x - vertex.x);
  const ang2 = Math.atan2(b.y - vertex.y, b.x - vertex.x);
  let diff = ang2 - ang1;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;

  ctx.save();
  ctx.beginPath();
  ctx.arc(vertex.x, vertex.y, radius, ang1, ang1 + diff, diff < 0);
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.72;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(vertex.x, vertex.y);
  ctx.arc(vertex.x, vertex.y, radius, ang1, ang1 + diff, diff < 0);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.14;
  ctx.fill();
  ctx.restore();
}

/**
 * Draws calibrated reference grid & floor plane when previewing without webcam video.
 */
export function drawStudioStageBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  viewMode: CameraViewMode,
): void {
  ctx.save();
  const bgGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.45,
    width * 0.05,
    width * 0.5,
    height * 0.5,
    width * 0.75,
  );
  bgGrad.addColorStop(0, '#131A26');
  bgGrad.addColorStop(1, '#0A0D12');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle calibration grid lines
  const step = Math.max(44, Math.round(width / 18));
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.055)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = step; x < width; x += step) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, height);
  }
  for (let y = step; y < height; y += step) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(width, y + 0.5);
  }
  ctx.stroke();

  // Floor baseline matched to preview ankle level (~0.855 * 0.85 + 0.02 = ~0.75)
  const floorY = height * 0.765;
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(width * 0.12, floorY);
  ctx.lineTo(width * 0.88, floorY);
  ctx.stroke();

  // Center plumb line
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.setLineDash([4, 6]);
  ctx.beginPath();
  ctx.moveTo(width * 0.5, height * 0.08);
  ctx.lineTo(width * 0.5, floorY);
  ctx.stroke();
  ctx.setLineDash([]);

  // Subtle floor tick marks
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  for (let i = -3; i <= 3; i++) {
    const tx = width * 0.5 + i * (width * 0.08);
    ctx.beginPath();
    ctx.moveTo(tx, floorY);
    ctx.lineTo(tx, floorY + (i === 0 ? 9 : 5));
    ctx.stroke();
  }

  // Faint axis caption in bottom right above scrubber
  if (width >= 480) {
    ctx.font = '500 10px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.42)';
    ctx.textAlign = 'right';
    ctx.fillText(
      viewMode === 'side' ? 'SAGITTAL PLANE · SIDE VIEW' : 'FRONTAL PLANE · FRONT VIEW',
      width - 20,
      floorY + 20,
    );
  }
  ctx.restore();
}

/**
 * Draws the auto-rigged human skeleton, angle arcs, ideal posture guide, and joint labels.
 */
export function drawAutoRig(
  ctx: CanvasRenderingContext2D,
  landmarks: PoseLandmark[],
  analysis: FrameAnalysis,
  rect: RenderViewport,
  options: RigDisplayOptions,
  isPreviewMode: boolean,
): void {
  if (!options.showRig || !landmarks || landmarks.length < 29) {
    return;
  }

  const p = (idx: number) => projectPoint(landmarks[idx], rect, options.mirror);

  const torsoColor = TONE_HEX[analysis.segmentColors.torso];
  const thighColor = TONE_HEX[analysis.segmentColors.thighs];
  const shinColor = TONE_HEX[analysis.segmentColors.shins];
  const subtleColor = 'rgba(148, 163, 184, 0.48)';

  const ls = p(POSE_INDEX.LEFT_SHOULDER);
  const rs = p(POSE_INDEX.RIGHT_SHOULDER);
  const lh = p(POSE_INDEX.LEFT_HIP);
  const rh = p(POSE_INDEX.RIGHT_HIP);
  const lk = p(POSE_INDEX.LEFT_KNEE);
  const rk = p(POSE_INDEX.RIGHT_KNEE);
  const la = p(POSE_INDEX.LEFT_ANKLE);
  const ra = p(POSE_INDEX.RIGHT_ANKLE);
  const le = p(POSE_INDEX.LEFT_ELBOW);
  const re = p(POSE_INDEX.RIGHT_ELBOW);
  const lw = p(POSE_INDEX.LEFT_WRIST);
  const rw = p(POSE_INDEX.RIGHT_WRIST);
  const lHeel = p(POSE_INDEX.LEFT_HEEL);
  const rHeel = p(POSE_INDEX.RIGHT_HEEL);
  const lToe = p(POSE_INDEX.LEFT_FOOT_INDEX);
  const rToe = p(POSE_INDEX.RIGHT_FOOT_INDEX);
  const nose = p(POSE_INDEX.NOSE);
  const lEar = p(POSE_INDEX.LEFT_EAR);
  const rEar = p(POSE_INDEX.RIGHT_EAR);

  const midShoulder = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 };
  const midHip = { x: (lh.x + rh.x) / 2, y: (lh.y + rh.y) / 2 };
  const midHead = {
    x: (lEar.x + rEar.x) / 2,
    y: (lEar.y + rEar.y) / 2,
  };

  const viewMode = analysis.viewMode;

  if (viewMode === 'side') {
    const useLeft = analysis.angles.activeSide === 'left';
    const shoulder = useLeft ? ls : rs;
    const hip = useLeft ? lh : rh;
    const knee = useLeft ? lk : rk;
    const ankle = useLeft ? la : ra;
    const heel = useLeft ? lHeel : rHeel;
    const toe = useLeft ? lToe : rToe;
    const elbow = useLeft ? le : re;
    const wrist = useLeft ? lw : rw;

    const farShoulder = useLeft ? rs : ls;
    const farHip = useLeft ? rh : lh;
    const farKnee = useLeft ? rk : lk;
    const farAnkle = useLeft ? ra : la;

    // 1. Optional Ideal Guide Lines (vertical back reference & parallel depth line)
    if (options.showIdealGuide) {
      // Mid-foot balance vertical line
      const midFootX = (heel.x + toe.x) / 2;
      drawLine(
        ctx,
        { x: midFootX, y: rect.offsetY + rect.drawHeight * 0.14 },
        { x: midFootX, y: ankle.y + 12 },
        'rgba(56, 189, 248, 0.25)',
        1.25,
        true,
      );

      // Parallel knee height line (hip crease target)
      const lineLeft = Math.min(hip.x, knee.x) - rect.drawWidth * 0.08;
      const lineRight = Math.max(hip.x, knee.x) + rect.drawWidth * 0.05;
      drawLine(
        ctx,
        { x: lineLeft, y: knee.y },
        { x: lineRight, y: knee.y },
        analysis.muscleStatus === 'building'
          ? 'rgba(16, 185, 129, 0.55)'
          : 'rgba(148, 163, 184, 0.3)',
        1.25,
        true,
      );

      if (rect.drawWidth >= 340) {
        ctx.save();
        ctx.font = '500 10px "IBM Plex Mono", ui-monospace, monospace';
        ctx.fillStyle =
          analysis.muscleStatus === 'building'
            ? 'rgba(16, 185, 129, 0.85)'
            : 'rgba(148, 163, 184, 0.58)';
        ctx.textAlign = 'right';
        ctx.fillText('PARALLEL', lineLeft - 6, knee.y + 3.5);
        ctx.restore();
      }

      // Vertical spine reference from hip
      const refTop = { x: hip.x, y: hip.y - Math.hypot(shoulder.x - hip.x, shoulder.y - hip.y) * 1.05 };
      drawLine(ctx, hip, refTop, 'rgba(148, 163, 184, 0.28)', 1.25, true);
    }

    // 2. Subtle far-side ghost limb for depth context
    drawLine(ctx, farShoulder, farHip, 'rgba(148, 163, 184, 0.2)', 2);
    drawLine(ctx, farHip, farKnee, 'rgba(148, 163, 184, 0.2)', 2);
    drawLine(ctx, farKnee, farAnkle, 'rgba(148, 163, 184, 0.2)', 2);

    // 3. Soft translucent body silhouette volume in Preview mode so figure reads human & anatomical
    if (isPreviewMode) {
      drawLine(ctx, shoulder, hip, 'rgba(226, 232, 240, 0.14)', 26);
      drawLine(ctx, hip, knee, 'rgba(226, 232, 240, 0.14)', 20);
      drawLine(ctx, knee, ankle, 'rgba(226, 232, 240, 0.12)', 15);
      drawLine(ctx, shoulder, elbow, 'rgba(226, 232, 240, 0.1)', 11);
      drawLine(ctx, elbow, wrist, 'rgba(226, 232, 240, 0.08)', 9);
    }

    // 4. Angle arcs
    if (options.showAngles) {
      drawAngleArc(ctx, knee, hip, ankle, 28, thighColor);
      const verticalUp = { x: hip.x, y: hip.y - 60 };
      drawAngleArc(ctx, hip, verticalUp, shoulder, 30, torsoColor);
    }

    // 5. Primary skeletal rig bones
    const boneWidth = isPreviewMode ? 4.5 : 3.5;
    drawLine(ctx, heel, toe, subtleColor, 2.5);
    drawLine(ctx, ankle, heel, shinColor, 2.5);
    drawLine(ctx, ankle, toe, shinColor, 2.5);
    drawLine(ctx, knee, ankle, shinColor, boneWidth);
    drawLine(ctx, hip, knee, thighColor, boneWidth);
    drawLine(ctx, shoulder, hip, torsoColor, boneWidth + 0.5);
    drawLine(ctx, shoulder, elbow, subtleColor, 2.5);
    drawLine(ctx, elbow, wrist, subtleColor, 2);

    // Head stem & clean cranium reticle
    const neck = { x: (shoulder.x + midHead.x) * 0.52, y: (shoulder.y + midHead.y) * 0.48 };
    drawLine(ctx, shoulder, neck, torsoColor, 2.2);
    const headRadius = Math.max(12, Math.hypot(shoulder.x - hip.x, shoulder.y - hip.y) * 0.16);
    ctx.save();
    ctx.beginPath();
    ctx.arc(midHead.x, midHead.y, headRadius, 0, Math.PI * 2);
    ctx.fillStyle = isPreviewMode ? 'rgba(226, 232, 240, 0.1)' : 'rgba(10, 13, 18, 0.25)';
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = torsoColor;
    ctx.stroke();
    // Subtle nose direction tick
    ctx.beginPath();
    ctx.moveTo(midHead.x, midHead.y);
    ctx.lineTo(nose.x, nose.y);
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.restore();

    // 6. Joint nodes
    drawJointNode(ctx, shoulder, 5.5, torsoColor, true);
    drawJointNode(ctx, hip, 6, torsoColor, true);
    drawJointNode(ctx, knee, 6, thighColor, true);
    drawJointNode(ctx, ankle, 5, shinColor, true);
    drawJointNode(ctx, elbow, 3.5, subtleColor);
    drawJointNode(ctx, wrist, 3, subtleColor);

    // 7. Compact monospace angle labels near joints
    if (options.showAngles) {
      const sign = options.mirror ? -1 : 1;
      drawAngleLabel(
        ctx,
        knee,
        `${Math.round(analysis.angles.kneeAngle)}°`,
        thighColor,
        36 * sign,
        -10,
      );
      drawAngleLabel(
        ctx,
        hip,
        `Lean ${Math.round(analysis.angles.torsoLean)}°`,
        torsoColor,
        -52 * sign,
        -18,
      );
    }
  } else {
    // FRONT VIEW
    if (options.showIdealGuide) {
      // Vertical knee-over-ankle tracking lines
      drawLine(ctx, la, { x: la.x, y: lh.y }, 'rgba(56, 189, 248, 0.28)', 1.25, true);
      drawLine(ctx, ra, { x: ra.x, y: rh.y }, 'rgba(56, 189, 248, 0.28)', 1.25, true);
    }

    if (isPreviewMode) {
      drawLine(ctx, ls, rs, 'rgba(226, 232, 240, 0.14)', 18);
      drawLine(ctx, midShoulder, midHip, 'rgba(226, 232, 240, 0.12)', 48);
      drawLine(ctx, lh, lk, 'rgba(226, 232, 240, 0.14)', 18);
      drawLine(ctx, rh, rk, 'rgba(226, 232, 240, 0.14)', 18);
      drawLine(ctx, lk, la, 'rgba(226, 232, 240, 0.12)', 13);
      drawLine(ctx, rk, ra, 'rgba(226, 232, 240, 0.12)', 13);
    }

    const boneWidth = isPreviewMode ? 4.5 : 3.5;

    // Spine center & pelvis/shoulder bars
    drawLine(ctx, ls, rs, torsoColor, boneWidth);
    drawLine(ctx, lh, rh, torsoColor, boneWidth);
    drawLine(ctx, midShoulder, midHip, torsoColor, 3);

    // Legs
    drawLine(ctx, lh, lk, thighColor, boneWidth);
    drawLine(ctx, rh, rk, thighColor, boneWidth);
    drawLine(ctx, lk, la, shinColor, boneWidth);
    drawLine(ctx, rk, ra, shinColor, boneWidth);

    // Feet
    drawLine(ctx, lHeel, lToe, shinColor, 2.5);
    drawLine(ctx, rHeel, rToe, shinColor, 2.5);

    // Arms
    drawLine(ctx, ls, le, subtleColor, 2.2);
    drawLine(ctx, le, lw, subtleColor, 2);
    drawLine(ctx, rs, re, subtleColor, 2.2);
    drawLine(ctx, re, rw, subtleColor, 2);

    // Head
    const headRadius = Math.max(12, Math.abs(ls.x - rs.x) * 0.22);
    ctx.save();
    ctx.beginPath();
    ctx.arc(midHead.x, midHead.y, headRadius, 0, Math.PI * 2);
    ctx.fillStyle = isPreviewMode ? 'rgba(226, 232, 240, 0.1)' : 'rgba(10, 13, 18, 0.25)';
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = torsoColor;
    ctx.stroke();
    ctx.restore();
    drawLine(ctx, midShoulder, { x: midHead.x, y: midHead.y + headRadius }, torsoColor, 2);

    // Knee width indicator line
    if (options.showAngles) {
      drawLine(ctx, lk, rk, thighColor, 1.5, true);
      const midKnee = { x: (lk.x + rk.x) / 2, y: (lk.y + rk.y) / 2 };
      drawAngleLabel(
        ctx,
        midKnee,
        `Track ${Math.round(analysis.angles.kneeValgusRatio * 100)}%`,
        thighColor,
        0,
        24,
      );
      drawAngleLabel(
        ctx,
        midShoulder,
        `Tilt ${Math.round(analysis.angles.torsoLean)}°`,
        torsoColor,
        0,
        -24,
      );
    }

    drawJointNode(ctx, ls, 5, torsoColor, true);
    drawJointNode(ctx, rs, 5, torsoColor, true);
    drawJointNode(ctx, lh, 5.5, torsoColor, true);
    drawJointNode(ctx, rh, 5.5, torsoColor, true);
    drawJointNode(ctx, lk, 6, thighColor, true);
    drawJointNode(ctx, rk, 6, thighColor, true);
    drawJointNode(ctx, la, 4.5, shinColor, true);
    drawJointNode(ctx, ra, 4.5, shinColor, true);
  }
}
