import { useCallback, useEffect, useState } from 'react';
import { TopBar } from './components/TopBar';
import { PoseStage } from './components/PoseStage';
import { VerdictStrip } from './components/VerdictStrip';
import { CoachingPanel } from './components/CoachingPanel';
import { FormGuideView } from './components/FormGuideView';
import { HistoryView } from './components/HistoryView';
import type {
  AppTab,
  CameraViewMode,
  FrameAnalysis,
  InputSource,
  PreviewPresetId,
  RepRecord,
  RigDisplayOptions,
  SavedSession,
} from './types/squat';
import { getPresetById } from './utils/demoPoseGenerator';
import {
  deleteSavedSession,
  loadSavedSessions,
  saveSessions,
} from './utils/sessionStorage';

const INITIAL_ANALYSIS: FrameAnalysis = {
  tracking: false,
  confidence: 0,
  viewMode: 'side',
  angles: {
    kneeAngle: 170,
    hipAngle: 172,
    torsoLean: 6,
    shinAngle: 4,
    hipDepthDelta: -1,
    kneeValgusRatio: 1,
    hipLevelDelta: 0,
    activeSide: 'right',
  },
  muscleStatus: 'standby',
  muscleHeadline: 'Standing start',
  muscleDetail: 'Descend with control until your thighs hit parallel.',
  backStatus: 'safe',
  backHeadline: 'Ready & upright',
  backDetail: 'Brace your core before starting your descent.',
  primaryCue: 'Lower smoothly with your chest tall and knees tracking over your toes.',
  primaryTone: 'neutral',
  issues: [],
  depthPercent: 0,
  segmentColors: {
    torso: 'neutral',
    thighs: 'neutral',
    shins: 'neutral',
  },
};

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('live');
  const [inputSource, setInputSource] = useState<InputSource>('preview');
  const [viewMode, setViewMode] = useState<CameraViewMode>('side');
  const [presetId, setPresetId] = useState<PreviewPresetId>('proper');
  const [displayOptions, setDisplayOptions] = useState<RigDisplayOptions>({
    mirror: true,
    showRig: true,
    showAngles: true,
    showIdealGuide: true,
    soundCues: false,
  });

  const [analysis, setAnalysis] = useState<FrameAnalysis>(INITIAL_ANALYSIS);
  const [phase, setPhase] = useState('standing');
  const [reps, setReps] = useState<RepRecord[]>([]);
  const [resetSignal, setResetSignal] = useState(0);
  const [cameraRequestSignal, setCameraRequestSignal] = useState(0);
  const [isCameraLoading, setIsCameraLoading] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [sessions, setSessions] = useState<SavedSession[]>(() => loadSavedSessions());

  useEffect(() => {
    if (!savedNotice) return;
    const t = window.setTimeout(() => setSavedNotice(false), 2200);
    return () => window.clearTimeout(t);
  }, [savedNotice]);

  const handleAnalysisUpdate = useCallback((nextAnalysis: FrameAnalysis, nextPhase: string) => {
    setAnalysis(nextAnalysis);
    setPhase(nextPhase);
  }, []);

  const handleRepComplete = useCallback((rep: RepRecord) => {
    setReps((prev) => [...prev, rep]);
  }, []);

  const handleResetSet = useCallback(() => {
    setReps([]);
    setResetSignal((s) => s + 1);
  }, []);

  const handleSaveSet = useCallback(() => {
    if (reps.length === 0) return;
    const cleanReps = reps.filter((r) => r.grade === 'clean').length;
    const shallowReps = reps.filter((r) => r.grade === 'shallow').length;
    const warningReps = reps.filter((r) => r.grade !== 'clean').length;
    const avgDepthPercent = Math.round(
      reps.reduce((acc, r) => acc + r.depthPercent, 0) / reps.length,
    );
    const maxTorsoLean = Math.max(...reps.map((r) => r.maxTorsoLean));

    const newSession: SavedSession = {
      id: `set-${Date.now()}`,
      date: Date.now(),
      source: inputSource,
      viewMode,
      totalReps: reps.length,
      cleanReps,
      shallowReps,
      warningReps,
      avgDepthPercent,
      maxTorsoLean,
      reps,
    };

    setSessions((prev) => {
      const next = [newSession, ...prev];
      saveSessions(next);
      return next;
    });
    setSavedNotice(true);
  }, [inputSource, reps, viewMode]);

  const handleDeleteSession = useCallback((id: string) => {
    const next = deleteSavedSession(id);
    setSessions(next);
  }, []);

  const handleClearHistory = useCallback(() => {
    saveSessions([]);
    setSessions([]);
  }, []);

  const handleSelectPresetFromGuide = useCallback((id: PreviewPresetId) => {
    const preset = getPresetById(id);
    setPresetId(id);
    setViewMode(preset.viewMode);
    setInputSource('preview');
    setReps([]);
    setResetSignal((s) => s + 1);
    setActiveTab('live');
  }, []);

  const handleToggleCamera = useCallback(() => {
    setActiveTab('live');
    setCameraRequestSignal((s) => s + 1);
  }, []);

  const handleInputSourceChange = useCallback((nextSource: InputSource) => {
    setInputSource(nextSource);
    setReps([]);
    setResetSignal((s) => s + 1);
  }, []);

  const currentPreset = getPresetById(presetId);

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <TopBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        isCameraActive={inputSource === 'webcam'}
        isCameraLoading={isCameraLoading}
        onToggleCamera={handleToggleCamera}
      />

      <main>
        {activeTab === 'live' && (
          <div className="mx-auto max-w-[1400px] px-3 py-3 sm:px-6 sm:py-6">
            {/* Compact Heading Line */}
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-1.5 sm:mb-4 sm:gap-2">
              <h1 className="text-lg font-bold tracking-tight text-ink sm:text-2xl">
                Squat Auto-Rig &amp; Form Check
              </h1>
              <p className="text-xs text-ink-muted">
                {inputSource === 'preview'
                  ? `Previewing: ${currentPreset.summary}`
                  : inputSource === 'webcam'
                    ? 'Live on-device tracking — video never leaves your browser'
                    : 'Analyzing uploaded video locally in your browser'}
              </p>
            </div>

            {/* Asymmetric Split Console */}
            <div className="grid grid-cols-1 items-start gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
              <div className="flex flex-col gap-4">
                <PoseStage
                  inputSource={inputSource}
                  onInputSourceChange={handleInputSourceChange}
                  viewMode={viewMode}
                  onViewModeChange={setViewMode}
                  presetId={presetId}
                  onPresetChange={(next) => {
                    setPresetId(next);
                    setReps([]);
                    setResetSignal((s) => s + 1);
                  }}
                  displayOptions={displayOptions}
                  onDisplayOptionsChange={setDisplayOptions}
                  onAnalysisUpdate={handleAnalysisUpdate}
                  onRepComplete={handleRepComplete}
                  cameraRequestSignal={cameraRequestSignal}
                  cameraError={cameraError}
                  onCameraError={setCameraError}
                  onCameraLoadingChange={setIsCameraLoading}
                  resetSignal={resetSignal}
                />

                <VerdictStrip analysis={analysis} />
              </div>

              <CoachingPanel
                analysis={analysis}
                phase={phase}
                reps={reps}
                onResetSet={handleResetSet}
                onSaveSet={handleSaveSet}
                savedNotice={savedNotice}
              />
            </div>
          </div>
        )}

        {activeTab === 'guide' && (
          <FormGuideView onSelectPreset={handleSelectPresetFromGuide} />
        )}

        {activeTab === 'history' && (
          <HistoryView
            sessions={sessions}
            onDeleteSession={handleDeleteSession}
            onClearAll={handleClearHistory}
            onGoToLive={() => setActiveTab('live')}
          />
        )}
      </main>
    </div>
  );
}
