import {
  AlertTriangle,
  BookmarkCheck,
  CheckCircle2,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { FrameAnalysis, RepRecord } from '../types/squat';

interface CoachingPanelProps {
  analysis: FrameAnalysis;
  phase: string;
  reps: RepRecord[];
  onResetSet: () => void;
  onSaveSet: () => void;
  savedNotice: boolean;
}

const TONE_TEXT = {
  neutral: 'text-accent',
  safe: 'text-safe',
  watch: 'text-caution',
  risk: 'text-risk',
} as const;

const TONE_BAR = {
  neutral: 'bg-accent',
  safe: 'bg-safe',
  watch: 'bg-caution',
  risk: 'bg-risk',
} as const;

function gradeLabel(grade: RepRecord['grade']): { text: string; color: string } {
  if (grade === 'clean') return { text: 'Clean', color: 'text-safe' };
  if (grade === 'shallow') return { text: 'Shallow', color: 'text-caution' };
  if (grade === 'knee-cave') return { text: 'Knee cave', color: 'text-caution' };
  return { text: 'Back risk', color: 'text-risk' };
}

interface GaugeRowProps {
  label: string;
  valueText: string;
  percent: number;
  targetHint: string;
  tone: 'neutral' | 'safe' | 'watch' | 'risk';
}

function GaugeRow({ label, valueText, percent, targetHint, tone }: GaugeRowProps) {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium text-ink-muted">{label}</span>
        <div className="flex items-baseline gap-1.5">
          <span className={`font-mono tabular-nums text-sm font-semibold ${TONE_TEXT[tone]}`}>
            {valueText}
          </span>
          <span className="text-[11px] text-ink-subtle">{targetHint}</span>
        </div>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
        <div
          className={`h-full rounded-full ${TONE_BAR[tone]}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}

export function CoachingPanel({
  analysis,
  phase,
  reps,
  onResetSet,
  onSaveSet,
  savedNotice,
}: CoachingPanelProps) {
  const cleanCount = reps.filter((r) => r.grade === 'clean').length;
  const warningCount = reps.filter((r) => r.grade !== 'clean').length;

  const isFront = analysis.viewMode === 'front';

  const depthTone =
    analysis.muscleStatus === 'building'
      ? 'safe'
      : analysis.muscleStatus === 'shallow' || analysis.muscleStatus === 'approaching'
        ? 'watch'
        : 'neutral';

  const leanTone =
    analysis.backStatus === 'risk'
      ? 'risk'
      : analysis.backStatus === 'watch'
        ? 'watch'
        : 'safe';

  const valgusPercent = Math.round(analysis.angles.kneeValgusRatio * 100);
  const valgusTone =
    analysis.angles.kneeValgusRatio < 0.72
      ? 'risk'
      : analysis.angles.kneeValgusRatio < 0.84
        ? 'watch'
        : 'safe';

  return (
    <aside
      aria-label="Real-time squat coaching"
      className="flex flex-col gap-5 rounded-lg border border-line bg-surface p-5"
    >
      {/* Live Coaching Cue */}
      <div className="border-b border-line pb-4">
        <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
          <span className="font-medium text-ink-muted">Live Form Cue</span>
          <span className="font-mono text-[11px] text-ink-subtle capitalize">{phase}</span>
        </div>
        <div className="flex items-start gap-2.5">
          {analysis.primaryTone === 'risk' ? (
            <ShieldAlert className="mt-0.5 h-5 w-5 text-risk shrink-0" aria-hidden="true" />
          ) : analysis.primaryTone === 'watch' ? (
            <AlertTriangle className="mt-0.5 h-5 w-5 text-caution shrink-0" aria-hidden="true" />
          ) : analysis.primaryTone === 'safe' ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 text-safe shrink-0" aria-hidden="true" />
          ) : (
            <ShieldCheck className="mt-0.5 h-5 w-5 text-accent shrink-0" aria-hidden="true" />
          )}
          <p className="text-[15px] font-medium leading-snug text-ink">
            {analysis.primaryCue}
          </p>
        </div>
      </div>

      {/* Rep Counter & Actions */}
      <div className="border-b border-line pb-4">
        <div className="grid grid-cols-3 gap-3">
          <div>
            <div className="text-xs text-ink-muted">Reps</div>
            <div
              data-testid="rep-count"
              className="mt-0.5 font-mono tabular-nums text-3xl font-semibold text-ink"
            >
              {reps.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-ink-muted">Clean</div>
            <div className="mt-0.5 font-mono tabular-nums text-3xl font-semibold text-safe">
              {cleanCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-ink-muted">To Fix</div>
            <div className="mt-0.5 font-mono tabular-nums text-3xl font-semibold text-caution">
              {warningCount}
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={onSaveSet}
            disabled={reps.length === 0}
            className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-md bg-accent/15 px-3 text-xs font-semibold text-accent border border-accent/35 hover:bg-accent/25 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{savedNotice ? 'Saved to History' : 'Save Set'}</span>
          </button>
          <button
            type="button"
            onClick={onResetSet}
            disabled={reps.length === 0}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-line-strong px-3 text-xs font-medium text-ink-muted hover:text-ink hover:border-ink-subtle transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Live Joint Gauges */}
      <div className="flex flex-col gap-3.5 border-b border-line pb-4">
        <div className="text-xs font-medium text-ink-muted">Live Mechanics</div>

        <GaugeRow
          label="Squat Depth"
          valueText={`${analysis.depthPercent}%`}
          percent={analysis.depthPercent}
          targetHint="goal ≥ 90%"
          tone={depthTone}
        />

        {isFront ? (
          <>
            <GaugeRow
              label="Knee Tracking"
              valueText={`${valgusPercent}%`}
              percent={Math.min(100, (analysis.angles.kneeValgusRatio / 1.15) * 100)}
              targetHint="goal ≥ 84%"
              tone={valgusTone}
            />
            <GaugeRow
              label="Lateral Spine Tilt"
              valueText={`${Math.round(analysis.angles.torsoLean)}°`}
              percent={(analysis.angles.torsoLean / 25) * 100}
              targetHint="keep < 14°"
              tone={leanTone}
            />
          </>
        ) : (
          <>
            <GaugeRow
              label="Knee Angle"
              valueText={`${Math.round(analysis.angles.kneeAngle)}°`}
              percent={((180 - analysis.angles.kneeAngle) / 110) * 100}
              targetHint="parallel ≤ 102°"
              tone={analysis.angles.kneeAngle <= 102 ? 'safe' : 'neutral'}
            />
            <GaugeRow
              label="Torso Lean (Back)"
              valueText={`${Math.round(analysis.angles.torsoLean)}°`}
              percent={(analysis.angles.torsoLean / 65) * 100}
              targetHint="keep < 42°"
              tone={leanTone}
            />
          </>
        )}
      </div>

      {/* Recent Reps in Current Set */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-ink-muted">Recent Reps</span>
          {reps.length > 0 && (
            <span className="font-mono tabular-nums text-[11px] text-ink-subtle">
              Last {Math.min(5, reps.length)}
            </span>
          )}
        </div>

        {reps.length === 0 ? (
          <p className="py-3 text-xs leading-relaxed text-ink-subtle">
            Complete a squat down and back up to log your first rep with depth and back-safety notes.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {reps
              .slice(-5)
              .reverse()
              .map((rep) => {
                const badge = gradeLabel(rep.grade);
                return (
                  <li key={rep.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono tabular-nums text-ink-subtle">
                          #{rep.repNumber}
                        </span>
                        <span className={`font-semibold ${badge.color}`}>{badge.text}</span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-ink-muted">{rep.note}</p>
                    </div>
                    <div className="text-right font-mono tabular-nums text-[11px] text-ink-muted shrink-0">
                      <div>{rep.depthPercent}% deep</div>
                      <div className="text-ink-subtle">{rep.maxTorsoLean}° lean</div>
                    </div>
                  </li>
                );
              })}
          </ul>
        )}
      </div>
    </aside>
  );
}
