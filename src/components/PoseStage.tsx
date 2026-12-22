import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import {
  AlertTriangle,
  Bone,
  Camera,
  FlipHorizontal2,
  Pause,
  Play,
  Ruler,
  SwitchCamera,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  CameraFacingMode,
  CameraViewMode,
  FrameAnalysis,
  InputSource,
  PoseLandmark,
  PreviewPresetId,
  RepRecord,
  RigDisplayOptions,
} from '../types/squat';
import {
  analyzeSquatFrame,
  createRepMachine,
  stepRepMachine,
} from '../utils/squatBiomechanics';
import {
  PREVIEW_PRESETS,
  generateDemoPose,
  getPresetById,
} from '../utils/demoPoseGenerator';
import {
  computeContainedRect,
  drawAutoRig,
  drawStudioStageBackground,
} from '../utils/poseRenderer';
import { getPoseLandmarker } from '../utils/poseLandmarkerService';
import { playTone } from '../utils/audioCues';

interface PoseStageProps {
  inputSource: InputSource;
  onInputSourceChange: (source: InputSource) => void;
  viewMode: CameraViewMode;
  onViewModeChange: (mode: CameraViewMode) => void;
  presetId: PreviewPresetId;
  onPresetChange: (preset: PreviewPresetId) => void;
  displayOptions: RigDisplayOptions;
  onDisplayOptionsChange: (next: RigDisplayOptions) => void;
  onAnalysisUpdate: (analysis: FrameAnalysis, phase: string) => void;
  onRepComplete: (rep: RepRecord) => void;
  cameraRequestSignal: number;
  cameraError: string | null;
  onCameraError: (err: string | null) => void;
  onCameraLoadingChange: (loading: boolean) => void;
  resetSignal: number;
}

const PREVIEW_CYCLE_MS = 3200;
const LOCK_ON_FRAMES = 3;
const DROP_GRACE_FRAMES = 2;

export function PoseStage({
  inputSource,
  onInputSourceChange,
  viewMode,
  onViewModeChange,
  presetId,
  onPresetChange,
  displayOptions,
  onDisplayOptionsChange,
  onAnalysisUpdate,
  onRepComplete,
  cameraRequestSignal,
  cameraError,
  onCameraError,
  onCameraLoadingChange,
  resetSignal,
}: PoseStageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const videoUrlRef = useRef<string | null>(null);

  const [isPlaying, setIsPlaying] = useState(true);
  const [phaseValue, setPhaseValue] = useState(0.42);
  const [cameraFacing, setCameraFacing] = useState<CameraFacingMode>('user');
  const [modelStatus, setModelStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [videoFileName, setVideoFileName] = useState<string | null>(null);
  const [modelError, setModelError] = useState<string | null>(null);
  const [hasPersonLock, setHasPersonLock] = useState(false);

  // Refs read inside the rAF loop so React state changes never tear down the loop.
  const inputSourceRef = useRef(inputSource);
  const viewModeRef = useRef(viewMode);
  const presetIdRef = useRef(presetId);
  const displayOptionsRef = useRef(displayOptions);
  const isPlayingRef = useRef(isPlaying);
  const cameraFacingRef = useRef(cameraFacing);
  const previewPhaseRef = useRef(0.42);
  const dirtyRef = useRef(true);
  const bgCacheRef = useRef<{
    canvas: HTMLCanvasElement;
    w: number;
    h: number;
    view: CameraViewMode;
  } | null>(null);
  const lastFrameTimeRef = useRef(0);
  const lastUiPushRef = useRef(0);
  const lastVideoTimeRef = useRef(-1);
  const lastRawLandmarksRef = useRef<PoseLandmark[] | null>(null);
  const consecutiveValidRef = useRef(0);
  const consecutiveInvalidRef = useRef(0);
  const trackingLockedRef = useRef(false);
  const repMachineRef = useRef(createRepMachine());
  const onAnalysisUpdateRef = useRef(onAnalysisUpdate);
  const onRepCompleteRef = useRef(onRepComplete);

  inputSourceRef.current = inputSource;
  viewModeRef.current = viewMode;
  presetIdRef.current = presetId;
  displayOptionsRef.current = displayOptions;
  isPlayingRef.current = isPlaying;
  cameraFacingRef.current = cameraFacing;
  onAnalysisUpdateRef.current = onAnalysisUpdate;
  onRepCompleteRef.current = onRepComplete;

  useEffect(() => {
    repMachineRef.current = createRepMachine();
    lastRawLandmarksRef.current = null;
    consecutiveValidRef.current = 0;
    consecutiveInvalidRef.current = 0;
    trackingLockedRef.current = false;
    setHasPersonLock(false);
    dirtyRef.current = true;
  }, [resetSignal, presetId, inputSource, viewMode, displayOptions]);

  const stopWebcam = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current && videoRef.current.srcObject) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const clearVideoUrl = useCallback(() => {
    if (videoUrlRef.current) {
      URL.revokeObjectURL(videoUrlRef.current);
      videoUrlRef.current = null;
    }
    setVideoFileName(null);
  }, []);

  const ensureModelLoaded = useCallback(async () => {
    setModelError(null);
    setModelStatus('loading');
    try {
      const landmarker = await getPoseLandmarker();
      setModelStatus('ready');
      return landmarker;
    } catch {
      setModelStatus('error');
      setModelError('Could not download pose tracking model. Check your connection or try Form Preview.');
      return null;
    }
  }, []);

  const openCameraStream = useCallback(async (facing: CameraFacingMode): Promise<MediaStream> => {
    const isPortraitViewport =
      typeof window !== 'undefined' && window.innerHeight > window.innerWidth;
    const idealWidth = isPortraitViewport ? 720 : 1280;
    const idealHeight = isPortraitViewport ? 1280 : 720;

    try {
      return await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { exact: facing },
          width: { ideal: idealWidth },
          height: { ideal: idealHeight },
        },
        audio: false,
      });
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      // Desktop webcams or single-lens devices throw OverconstrainedError/NotFoundError on exact.
      if (name === 'OverconstrainedError' || name === 'NotFoundError' || name === 'TypeError') {
        try {
          return await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: facing },
              width: { ideal: idealWidth },
              height: { ideal: idealHeight },
            },
            audio: false,
          });
        } catch {
          return await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }
      }
      throw err;
    }
  }, []);

  const startWebcam = useCallback(
    async (requestedFacing?: CameraFacingMode) => {
      const facing = requestedFacing ?? cameraFacingRef.current;
      onCameraError(null);
      onCameraLoadingChange(true);
      clearVideoUrl();
      stopWebcam();

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        onCameraLoadingChange(false);
        onCameraError('This browser does not expose live webcam access. Upload a clip or use Form Preview.');
        onInputSourceChange('preview');
        return;
      }

      try {
        const stream = await openCameraStream(facing);

        // Read actual active facingMode from the granted track if browser reports it.
        const trackSettings = stream.getVideoTracks()[0]?.getSettings?.();
        const actualFacing: CameraFacingMode =
          trackSettings?.facingMode === 'environment'
            ? 'environment'
            : trackSettings?.facingMode === 'user'
              ? 'user'
              : facing;

        setCameraFacing(actualFacing);
        cameraFacingRef.current = actualFacing;

        // Default to mirrored for front selfie camera and natural un-mirrored for rear camera.
        const shouldMirror = actualFacing === 'user';
        if (displayOptionsRef.current.mirror !== shouldMirror) {
          onDisplayOptionsChange({ ...displayOptionsRef.current, mirror: shouldMirror });
        }

        streamRef.current = stream;
        const videoEl = videoRef.current;
        if (videoEl) {
          videoEl.srcObject = stream;
          videoEl.src = '';
          videoEl.loop = false;
          await videoEl.play().catch(() => {});
        }
        lastVideoTimeRef.current = -1;
        lastRawLandmarksRef.current = null;
        consecutiveValidRef.current = 0;
        consecutiveInvalidRef.current = 0;
        trackingLockedRef.current = false;
        setHasPersonLock(false);
        onCameraLoadingChange(false);
        onInputSourceChange('webcam');
        await ensureModelLoaded();
      } catch (err) {
        onCameraLoadingChange(false);
        const name = err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          onCameraError('Camera access was blocked. Allow camera permission in your browser bar, or upload a squat video.');
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          onCameraError('No camera was detected on this device. You can upload a squat video or explore Form Preview.');
        } else {
          onCameraError('Unable to start camera stream. Try switching camera lens, uploading a clip, or using Form Preview.');
        }
        onInputSourceChange('preview');
      }
    },
    [
      clearVideoUrl,
      ensureModelLoaded,
      onCameraError,
      onCameraLoadingChange,
      onDisplayOptionsChange,
      onInputSourceChange,
      openCameraStream,
      stopWebcam,
    ],
  );

  const handleToggleCameraFacing = useCallback(() => {
    const nextFacing: CameraFacingMode = cameraFacingRef.current === 'user' ? 'environment' : 'user';
    setCameraFacing(nextFacing);
    cameraFacingRef.current = nextFacing;
    if (inputSourceRef.current === 'webcam') {
      void startWebcam(nextFacing);
    } else {
      onDisplayOptionsChange({
        ...displayOptionsRef.current,
        mirror: nextFacing === 'user',
      });
    }
  }, [onDisplayOptionsChange, startWebcam]);

  // Respond to TopBar Start/Stop Camera button.
  const prevSignalRef = useRef(0);
  useEffect(() => {
    if (cameraRequestSignal === prevSignalRef.current) return;
    prevSignalRef.current = cameraRequestSignal;
    if (inputSourceRef.current === 'webcam') {
      stopWebcam();
      onInputSourceChange('preview');
      onCameraError(null);
    } else {
      void startWebcam(cameraFacingRef.current);
    }
  }, [cameraRequestSignal, onCameraError, onInputSourceChange, startWebcam, stopWebcam]);

  // Clean up media on unmount or switching away from webcam.
  useEffect(() => {
    if (inputSource !== 'webcam') {
      stopWebcam();
    }
    if (inputSource !== 'video') {
      clearVideoUrl();
    }
  }, [inputSource, stopWebcam, clearVideoUrl]);

  useEffect(() => {
    return () => {
      stopWebcam();
      clearVideoUrl();
    };
  }, [stopWebcam, clearVideoUrl]);

  const handleVideoUpload = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      onCameraError(null);
      stopWebcam();
      clearVideoUrl();

      const objectUrl = URL.createObjectURL(file);
      videoUrlRef.current = objectUrl;
      setVideoFileName(file.name);
      const videoEl = videoRef.current;
      if (videoEl) {
        videoEl.srcObject = null;
        videoEl.src = objectUrl;
        videoEl.loop = true;
        videoEl.muted = true;
        await videoEl.play().catch(() => {});
      }
      setIsPlaying(true);
      onInputSourceChange('video');
      await ensureModelLoaded();
    },
    [clearVideoUrl, ensureModelLoaded, onCameraError, onInputSourceChange, stopWebcam],
  );

  const togglePlayPause = useCallback(() => {
    setIsPlaying((prev) => {
      const next = !prev;
      const videoEl = videoRef.current;
      if (inputSourceRef.current === 'video' && videoEl) {
        if (next) {
          videoEl.play().catch(() => {});
        } else {
          videoEl.pause();
        }
      }
      return next;
    });
  }, []);

  // Keyboard shortcut: Space toggles play/pause in preview or video mode.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === 'Space' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'BUTTON' &&
        document.activeElement?.tagName !== 'SELECT' &&
        inputSourceRef.current !== 'webcam'
      ) {
        e.preventDefault();
        togglePlayPause();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlayPause]);

  // Keep MediaPipe landmarker ref synced without triggering loop restarts.
  const landmarkerRef = useRef<Awaited<ReturnType<typeof getPoseLandmarker>> | null>(null);
  useEffect(() => {
    if (modelStatus === 'ready') {
      getPoseLandmarker()
        .then((lm) => {
          landmarkerRef.current = lm;
        })
        .catch(() => {});
    }
  }, [modelStatus]);

  // Single persistent rAF loop for rendering + pose evaluation.
  useEffect(() => {
    let rafId = 0;

    const resizeCanvas = () => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w <= 0 || h <= 0) return;
      const targetW = Math.round(w * dpr);
      const targetH = Math.round(h * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
        dirtyRef.current = true;
      }
    };

    const emitRep = (rep: RepRecord) => {
      if (displayOptionsRef.current.soundCues) {
        if (rep.grade === 'clean') playTone('clean');
        else if (rep.grade === 'shallow') playTone('shallow');
        else playTone('warning');
      }
      onRepCompleteRef.current(rep);
    };

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      resizeCanvas();

      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = container.clientWidth;
      const cssH = container.clientHeight;
      if (cssW <= 0 || cssH <= 0) return;

      const mode = inputSourceRef.current;
      const activeView = viewModeRef.current;
      const opts = displayOptionsRef.current;

      const wasDirty = dirtyRef.current;
      if (mode === 'preview' && !isPlayingRef.current && !wasDirty) {
        return;
      }
      dirtyRef.current = false;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      const dt = lastFrameTimeRef.current ? Math.min(100, now - lastFrameTimeRef.current) : 16.6;
      lastFrameTimeRef.current = now;

      let landmarks: PoseLandmark[] | null = null;
      let renderRect = { offsetX: 0, offsetY: 0, drawWidth: cssW, drawHeight: cssH };

      if (mode === 'preview') {
        const cache = bgCacheRef.current;
        if (!cache || cache.w !== cssW || cache.h !== cssH || cache.view !== activeView) {
          const off = document.createElement('canvas');
          off.width = Math.round(cssW * dpr);
          off.height = Math.round(cssH * dpr);
          const octx = off.getContext('2d');
          if (octx) {
            octx.setTransform(dpr, 0, 0, dpr, 0, 0);
            drawStudioStageBackground(octx, cssW, cssH, activeView);
          }
          bgCacheRef.current = { canvas: off, w: cssW, h: cssH, view: activeView };
        }
        if (bgCacheRef.current) {
          ctx.drawImage(bgCacheRef.current.canvas, 0, 0, cssW, cssH);
        }
        if (isPlayingRef.current) {
          previewPhaseRef.current = (previewPhaseRef.current + dt / PREVIEW_CYCLE_MS) % 1;
        }
        landmarks = generateDemoPose(presetIdRef.current, previewPhaseRef.current);
        const stageSide = Math.min(cssW * 0.92, cssH * 0.9);
        renderRect = {
          offsetX: (cssW - stageSide) / 2,
          offsetY: cssH * 0.10,
          drawWidth: stageSide,
          drawHeight: cssH * 0.77,
        };
      } else {
        ctx.fillStyle = '#0A0D12';
        ctx.fillRect(0, 0, cssW, cssH);

        const videoEl = videoRef.current;
        if (videoEl && videoEl.readyState >= 2) {
          renderRect = computeContainedRect(cssW, cssH, videoEl.videoWidth, videoEl.videoHeight);

          ctx.save();
          if (opts.mirror) {
            ctx.translate(cssW, 0);
            ctx.scale(-1, 1);
            ctx.drawImage(
              videoEl,
              cssW - renderRect.offsetX - renderRect.drawWidth,
              renderRect.offsetY,
              renderRect.drawWidth,
              renderRect.drawHeight,
            );
          } else {
            ctx.drawImage(
              videoEl,
              renderRect.offsetX,
              renderRect.offsetY,
              renderRect.drawWidth,
              renderRect.drawHeight,
            );
          }
          ctx.restore();

          const vignette = ctx.createLinearGradient(0, 0, 0, cssH);
          vignette.addColorStop(0, 'rgba(10, 13, 18, 0.35)');
          vignette.addColorStop(0.2, 'rgba(10, 13, 18, 0)');
          vignette.addColorStop(0.82, 'rgba(10, 13, 18, 0)');
          vignette.addColorStop(1, 'rgba(10, 13, 18, 0.45)');
          ctx.fillStyle = vignette;
          ctx.fillRect(0, 0, cssW, cssH);

          const landmarker = landmarkerRef.current;
          if (landmarker && videoEl.currentTime !== lastVideoTimeRef.current) {
            lastVideoTimeRef.current = videoEl.currentTime;
            let detected: PoseLandmark[] | null = null;
            try {
              const result = landmarker.detectForVideo(videoEl, now);
              if (result.landmarks && result.landmarks.length > 0) {
                detected = result.landmarks[0] as PoseLandmark[];
              }
            } catch {
              // Skip transient decode error on frame seek.
            }

            const candidateAnalysis = analyzeSquatFrame(
              detected ?? [],
              activeView,
              repMachineRef.current.phase,
              repMachineRef.current.hadGoodMorning,
            );

            if (detected && candidateAnalysis.tracking) {
              consecutiveValidRef.current += 1;
              consecutiveInvalidRef.current = 0;
              lastRawLandmarksRef.current = detected;
              if (consecutiveValidRef.current >= LOCK_ON_FRAMES) {
                trackingLockedRef.current = true;
              }
            } else {
              consecutiveValidRef.current = 0;
              consecutiveInvalidRef.current += 1;
              if (consecutiveInvalidRef.current >= DROP_GRACE_FRAMES) {
                trackingLockedRef.current = false;
                lastRawLandmarksRef.current = null;
              }
            }
          }

          if (trackingLockedRef.current && lastRawLandmarksRef.current) {
            landmarks = lastRawLandmarksRef.current;
          }
        }
      }

      const analysis = analyzeSquatFrame(
        landmarks ?? [],
        activeView,
        repMachineRef.current.phase,
        repMachineRef.current.hadGoodMorning,
      );

      if (landmarks && analysis.tracking && (mode !== 'preview' || isPlayingRef.current)) {
        const step = stepRepMachine(repMachineRef.current, analysis.angles, activeView, now);
        repMachineRef.current = step.nextState;
        if (step.completedRep) {
          emitRep(step.completedRep);
        }
      }

      if (landmarks && analysis.tracking) {
        const effectiveOpts = mode === 'preview' ? { ...opts, mirror: false } : opts;
        drawAutoRig(ctx, landmarks, analysis, renderRect, effectiveOpts, mode === 'preview');
      }

      ctx.restore();

      if (now - lastUiPushRef.current > 100 || (mode === 'preview' && !isPlayingRef.current)) {
        lastUiPushRef.current = now;
        const displayPhase =
          mode === 'preview' && !isPlayingRef.current
            ? analysis.depthPercent >= 80
              ? 'bottom'
              : analysis.depthPercent >= 25
                ? 'mid-squat'
                : 'standing'
            : repMachineRef.current.phase;
        onAnalysisUpdateRef.current(analysis, displayPhase);
        if (mode !== 'preview') {
          setHasPersonLock(trackingLockedRef.current && analysis.tracking);
        }
        if (mode === 'preview') {
          setPhaseValue(previewPhaseRef.current);
        }
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const currentPreset = getPresetById(presetId);

  return (
    <div className="flex flex-col gap-3">
      {/* Hidden video element driving webcam or local file decoding */}
      <video ref={videoRef} playsInline muted className="hidden" aria-hidden="true" />
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*"
        onChange={handleVideoUpload}
        className="hidden"
        aria-label="Upload squat video"
      />

      {/* Primary Viewport Stage */}
      <div
        ref={containerRef}
        className={`relative w-full overflow-hidden rounded-lg border border-line bg-surface sm:h-auto sm:aspect-[16/10] sm:min-h-0 sm:max-h-none lg:aspect-auto lg:h-[470px] xl:h-[500px] ${
          inputSource === 'preview'
            ? 'h-[48svh] min-h-[350px] max-h-[460px]'
            : 'h-[64svh] min-h-[420px] max-h-[680px]'
        }`}
      >
        <canvas
          ref={canvasRef}
          data-testid="pose-canvas"
          className="h-full w-full block"
          aria-label="Real-time squat auto-rig canvas"
        />

        {/* Subtle Top Overlay Labels (unboxed, measured scrim) */}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/65 to-transparent px-4 py-3 text-xs">
          <div className="flex items-center gap-2 text-ink/90 font-medium">
            <span>
              {inputSource === 'preview'
                ? 'Form Preview'
                : inputSource === 'webcam'
                  ? cameraFacing === 'environment'
                    ? 'Rear Camera'
                    : 'Front Camera'
                  : 'Uploaded Video'}
            </span>
            <span aria-hidden="true" className="text-ink-subtle">·</span>
            <span className="text-ink-muted truncate max-w-[180px] sm:max-w-[260px]">
              {inputSource === 'preview'
                ? currentPreset.name
                : inputSource === 'video' && videoFileName
                  ? videoFileName
                  : viewMode === 'side'
                    ? 'Side View'
                    : 'Front View'}
            </span>
          </div>

          <span className="font-mono tabular-nums text-[11px] text-ink-muted whitespace-nowrap">
            {viewMode === 'side' ? 'Side angle' : 'Front angle'}
          </span>
        </div>

        {/* Loading indicator while WASM pose model initializes */}
        {(inputSource === 'webcam' || inputSource === 'video') && modelStatus === 'loading' && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/55 backdrop-blur-[2px]">
            <div className="rounded-md border border-line-strong bg-surface px-4 py-2.5 text-sm text-ink">
              Loading pose tracking rig…
            </div>
          </div>
        )}

        {/* Calm prompt when camera/video is active but no full human body is locked */}
        {(inputSource === 'webcam' || inputSource === 'video') &&
          modelStatus === 'ready' &&
          !modelError &&
          !hasPersonLock && (
            <div className="pointer-events-none absolute inset-x-4 bottom-4 flex justify-center">
              <div className="rounded-md border border-line-strong/80 bg-canvas/85 px-3.5 py-2 text-center backdrop-blur-[2px]">
                <p className="text-xs font-semibold text-ink">No person detected</p>
                <p className="mt-0.5 text-[11px] text-ink-muted">
                  Step back so head, hips, knees, and ankles fit inside frame
                </p>
              </div>
            </div>
          )}

        {/* Model Error Banner */}
        {modelError && inputSource !== 'preview' && (
          <div className="absolute inset-x-4 bottom-4 flex items-center justify-between gap-3 rounded-md border border-risk/40 bg-canvas/92 px-3.5 py-2.5 text-xs text-ink">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-risk shrink-0" aria-hidden="true" />
              <span>{modelError}</span>
            </div>
            <button
              type="button"
              onClick={() => onInputSourceChange('preview')}
              className="text-accent hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Use Preview
            </button>
          </div>
        )}

        {/* Preview Playback Controls inside bottom edge */}
        {inputSource === 'preview' && (
          <div className="absolute inset-x-0 bottom-0 flex items-center gap-3 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-4 py-3">
            <button
              type="button"
              onClick={togglePlayPause}
              aria-label={isPlaying ? 'Pause form preview' : 'Play form preview'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/15 bg-canvas/85 text-ink hover:border-accent hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              {isPlaying ? (
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>

            <div className="flex flex-1 items-center gap-3">
              <label htmlFor="preview-scrubber" className="sr-only">
                Squat repetition phase
              </label>
              <input
                id="preview-scrubber"
                type="range"
                min={0}
                max={0.99}
                step={0.01}
                value={phaseValue}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setIsPlaying(false);
                  previewPhaseRef.current = val;
                  dirtyRef.current = true;
                  setPhaseValue(val);
                }}
                className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-white/20 accent-[#38BDF8]"
              />
              <span className="w-20 text-right font-mono tabular-nums text-[11px] text-ink-muted whitespace-nowrap shrink-0">
                {Math.round((0.5 - 0.5 * Math.cos(phaseValue * Math.PI * 2)) * 100)}% depth
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Inline Camera Error Message if webcam permission denied or unavailable */}
      {cameraError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-caution/40 bg-caution/10 px-4 py-2.5 text-sm text-ink"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 text-caution shrink-0" aria-hidden="true" />
            <span>{cameraError}</span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="text-xs font-semibold text-accent hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Upload Video
            </button>
            <button
              type="button"
              onClick={() => onCameraError(null)}
              className="text-xs text-ink-muted hover:text-ink whitespace-nowrap shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Compact Stage Toolbar: Input Source, Lens Switch, View Angle, Display Toggles */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        {/* Source Selector + Mobile Front/Rear Lens Toggle */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-md border border-line bg-surface p-0.5">
            <button
              type="button"
              onClick={() => onInputSourceChange('preview')}
              className={`inline-flex h-8 items-center gap-1.5 rounded px-2.5 sm:px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                inputSource === 'preview'
                  ? 'bg-surface-raised text-ink'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Preview
            </button>
            <button
              type="button"
              onClick={() => {
                if (inputSource !== 'webcam') void startWebcam(cameraFacingRef.current);
              }}
              className={`inline-flex h-8 items-center gap-1.5 rounded px-2.5 sm:px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                inputSource === 'webcam'
                  ? 'bg-surface-raised text-ink'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              Camera
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`inline-flex h-8 items-center gap-1.5 rounded px-2.5 sm:px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                inputSource === 'video'
                  ? 'bg-surface-raised text-ink'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Upload Clip</span>
              <span className="sm:hidden">Upload</span>
            </button>
          </div>

          {/* Front / Rear Camera Switch (useful before or during mobile sessions) */}
          <button
            type="button"
            onClick={handleToggleCameraFacing}
            aria-label={
              cameraFacing === 'user'
                ? 'Switch to rear camera'
                : 'Switch to front camera'
            }
            title={
              cameraFacing === 'user'
                ? 'Using front camera — tap to switch to rear'
                : 'Using rear camera — tap to switch to front'
            }
            className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              inputSource === 'webcam'
                ? 'border-accent/40 bg-accent/10 text-accent hover:bg-accent/20'
                : 'border-line bg-surface text-ink-muted hover:text-ink'
            }`}
          >
            <SwitchCamera className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{cameraFacing === 'environment' ? 'Rear Cam' : 'Front Cam'}</span>
          </button>
        </div>

        {/* View Mode + Rig Display Toggles */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-md border border-line bg-surface p-0.5">
            <button
              type="button"
              onClick={() => onViewModeChange('side')}
              className={`h-8 rounded px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'side'
                  ? 'bg-surface-raised text-ink'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Side View
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('front')}
              className={`h-8 rounded px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'front'
                  ? 'bg-surface-raised text-ink'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Front View
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              onDisplayOptionsChange({ ...displayOptions, showRig: !displayOptions.showRig })
            }
            aria-pressed={displayOptions.showRig}
            title="Toggle skeleton rig"
            className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              displayOptions.showRig
                ? 'border-accent/40 bg-accent/10 text-accent'
                : 'border-line bg-surface text-ink-muted hover:text-ink'
            }`}
          >
            <Bone className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Rig</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onDisplayOptionsChange({
                ...displayOptions,
                showIdealGuide: !displayOptions.showIdealGuide,
              })
            }
            aria-pressed={displayOptions.showIdealGuide}
            title="Toggle parallel and plumb guides"
            className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              displayOptions.showIdealGuide
                ? 'border-accent/40 bg-accent/10 text-accent'
                : 'border-line bg-surface text-ink-muted hover:text-ink'
            }`}
          >
            <Ruler className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Guides</span>
          </button>

          <button
            type="button"
            disabled={inputSource === 'preview'}
            onClick={() =>
              onDisplayOptionsChange({ ...displayOptions, mirror: !displayOptions.mirror })
            }
            aria-pressed={inputSource !== 'preview' && displayOptions.mirror}
            title={
              inputSource === 'preview'
                ? 'Mirror applies to live camera and uploaded videos'
                : 'Mirror horizontal orientation'
            }
            aria-label="Mirror camera horizontally"
            className={`inline-flex h-8 items-center justify-center rounded-md border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer ${
              inputSource !== 'preview' && displayOptions.mirror
                ? 'border-accent/40 bg-accent/10 text-accent'
                : 'border-line bg-surface text-ink-muted hover:text-ink'
            }`}
          >
            <FlipHorizontal2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() =>
              onDisplayOptionsChange({
                ...displayOptions,
                soundCues: !displayOptions.soundCues,
              })
            }
            aria-pressed={displayOptions.soundCues}
            title="Toggle audio rep cues"
            aria-label={displayOptions.soundCues ? 'Mute audio cues' : 'Enable audio cues'}
            className={`inline-flex h-8 items-center justify-center rounded-md border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              displayOptions.soundCues
                ? 'border-accent/40 bg-accent/10 text-accent'
                : 'border-line bg-surface text-ink-muted hover:text-ink'
            }`}
          >
            {displayOptions.soundCues ? (
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Preview Form Presets Strip */}
      {inputSource === 'preview' && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs text-ink-subtle">Test pattern:</span>
          {PREVIEW_PRESETS.map((preset) => {
            const active = preset.id === presetId;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  onPresetChange(preset.id);
                  onViewModeChange(preset.viewMode);
                }}
                className={`h-8 rounded-md border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'border-accent/50 bg-accent/12 text-ink'
                    : 'border-line bg-transparent text-ink-muted hover:border-line-strong hover:text-ink'
                }`}
              >
                {preset.shortLabel}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
