import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { FrameAnalysis } from '../types/squat';

interface VerdictStripProps {
  analysis: FrameAnalysis;
}

export function VerdictStrip({ analysis }: VerdictStripProps) {
  const muscleColor =
    analysis.muscleStatus === 'building'
      ? 'text-safe'
      : analysis.muscleStatus === 'shallow' || analysis.muscleStatus === 'approaching'
        ? 'text-caution'
        : 'text-ink-muted';

  const muscleBorder =
    analysis.muscleStatus === 'building'
      ? 'border-safe/30'
      : analysis.muscleStatus === 'shallow' || analysis.muscleStatus === 'approaching'
        ? 'border-caution/30'
        : 'border-line';

  const backColor =
    analysis.backStatus === 'risk'
      ? 'text-risk'
      : analysis.backStatus === 'watch'
        ? 'text-caution'
        : analysis.backStatus === 'safe'
          ? 'text-safe'
          : 'text-ink-muted';

  const backBorder =
    analysis.backStatus === 'risk'
      ? 'border-risk/35'
      : analysis.backStatus === 'watch'
        ? 'border-caution/30'
        : analysis.backStatus === 'safe'
          ? 'border-safe/30'
          : 'border-line';

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {/* Muscle Stimulus Answer */}
      <section
        aria-label="Muscle stimulus verdict"
        className={`rounded-lg border ${muscleBorder} bg-surface p-4 transition-colors`}
      >
        <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
          <span>Muscle Stimulus</span>
          <span className="font-mono tabular-nums text-ink-subtle">
            Depth {analysis.depthPercent}%
          </span>
        </div>

        <div className="mt-2 flex items-center gap-2">
          {analysis.muscleStatus === 'building' ? (
            <CheckCircle2 className="h-5 w-5 text-safe shrink-0" aria-hidden="true" />
          ) : analysis.muscleStatus === 'shallow' || analysis.muscleStatus === 'approaching' ? (
            <AlertTriangle className="h-5 w-5 text-caution shrink-0" aria-hidden="true" />
          ) : (
            <Activity className="h-5 w-5 text-ink-subtle shrink-0" aria-hidden="true" />
          )}
          <h2 className={`text-lg font-semibold tracking-tight ${muscleColor}`}>
            {analysis.muscleHeadline}
          </h2>
        </div>

        <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
          {analysis.muscleDetail}
        </p>
      </section>

      {/* Lower Back Safety Answer */}
      <section
        aria-label="Lower back safety verdict"
        className={`rounded-lg border ${backBorder} bg-surface p-4 transition-colors`}
      >
        <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
          <span>Lower Back Safety</span>
          <span className="font-mono tabular-nums text-ink-subtle">
            Lean {Math.round(analysis.angles.torsoLean)}°
          </span>
        </div>

        <div className="mt-2 flex items-center gap-2">
          {analysis.backStatus === 'risk' ? (
            <ShieldAlert className="h-5 w-5 text-risk shrink-0" aria-hidden="true" />
          ) : analysis.backStatus === 'watch' ? (
            <AlertTriangle className="h-5 w-5 text-caution shrink-0" aria-hidden="true" />
          ) : (
            <ShieldCheck
              className={`h-5 w-5 shrink-0 ${
                analysis.backStatus === 'safe' ? 'text-safe' : 'text-ink-subtle'
              }`}
              aria-hidden="true"
            />
          )}
          <h2 className={`text-lg font-semibold tracking-tight ${backColor}`}>
            {analysis.backHeadline}
          </h2>
        </div>

        <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
          {analysis.backDetail}
        </p>
      </section>
    </div>
  );
}
