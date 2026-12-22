import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';

let landmarkerPromise: Promise<PoseLandmarker> | null = null;

const WASM_CDN =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm';
const MODEL_FULL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';
const MODEL_LITE_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

const CONFIDENCE_OPTIONS = {
  numPoses: 1,
  minPoseDetectionConfidence: 0.72,
  minPosePresenceConfidence: 0.72,
  minTrackingConfidence: 0.65,
} as const;

/**
 * Lazily initializes the browser-side MediaPipe Pose Landmarker (auto-rig engine).
 * Uses the higher-accuracy Full model to reject non-human objects, with GPU->CPU
 * and Full->Lite fallbacks for older devices.
 */
export async function getPoseLandmarker(): Promise<PoseLandmarker> {
  if (landmarkerPromise) {
    return landmarkerPromise;
  }

  landmarkerPromise = (async () => {
    const vision = await FilesetResolver.forVisionTasks(WASM_CDN);

    const candidates: Array<{ modelAssetPath: string; delegate: 'GPU' | 'CPU' }> = [
      { modelAssetPath: MODEL_FULL_URL, delegate: 'GPU' },
      { modelAssetPath: MODEL_FULL_URL, delegate: 'CPU' },
      { modelAssetPath: MODEL_LITE_URL, delegate: 'GPU' },
      { modelAssetPath: MODEL_LITE_URL, delegate: 'CPU' },
    ];

    let lastErr: unknown;
    for (const candidate of candidates) {
      try {
        return await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: candidate.modelAssetPath,
            delegate: candidate.delegate,
          },
          runningMode: 'VIDEO',
          ...CONFIDENCE_OPTIONS,
        });
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr ?? new Error('Failed to initialize pose landmarker');
  })();

  try {
    return await landmarkerPromise;
  } catch (err) {
    landmarkerPromise = null;
    throw err;
  }
}

export function disposePoseLandmarker(): void {
  if (landmarkerPromise) {
    landmarkerPromise.then((lm) => lm.close()).catch(() => {});
    landmarkerPromise = null;
  }
}
