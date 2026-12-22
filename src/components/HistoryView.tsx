import { useState } from 'react';
import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import type { SavedSession } from '../types/squat';

interface HistoryViewProps {
  sessions: SavedSession[];
  onDeleteSession: (id: string) => void;
  onClearAll: () => void;
  onGoToLive: () => void;
}

function formatDate(ts: number): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ts));
}

function sourceLabel(source: SavedSession['source']): string {
  if (source === 'webcam') return 'Live Webcam';
  if (source === 'video') return 'Uploaded Video';
  return 'Form Preview';
}

export function HistoryView({
  sessions,
  onDeleteSession,
  onClearAll,
  onGoToLive,
}: HistoryViewProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const totalReps = sessions.reduce((acc, s) => acc + s.totalReps, 0);
  const totalClean = sessions.reduce((acc, s) => acc + s.cleanReps, 0);
  const cleanRate = totalReps > 0 ? Math.round((totalClean / totalReps) * 100) : 0;

  return (
    <div className="mx-auto max-w-[1000px] px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Workout History
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Saved sets are stored locally in this browser.
          </p>
        </div>

        {sessions.length > 0 && (
          <div className="flex items-center gap-2">
            {confirmClear ? (
              <>
                <span className="text-xs text-ink-muted">Clear all sets?</span>
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="h-8 rounded-md bg-risk/20 px-3 text-xs font-semibold text-risk border border-risk/40 hover:bg-risk/30 cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="h-8 rounded-md border border-line px-3 text-xs text-ink-muted hover:text-ink cursor-pointer"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="h-8 rounded-md border border-line px-3 text-xs font-medium text-ink-muted hover:border-risk/40 hover:text-risk transition-colors cursor-pointer"
              >
                Clear History
              </button>
            )}
          </div>
        )}
      </div>

      {/* Summary Metrics */}
      {sessions.length > 0 && (
        <div className="mb-6 grid grid-cols-3 gap-4 rounded-lg border border-line bg-surface p-4">
          <div>
            <div className="text-xs text-ink-muted">Saved Sets</div>
            <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-ink">
              {sessions.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-ink-muted">Total Reps</div>
            <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-ink">
              {totalReps}
            </div>
          </div>
          <div>
            <div className="text-xs text-ink-muted">Clean Form Rate</div>
            <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-safe">
              {cleanRate}%
            </div>
          </div>
        </div>
      )}

      {/* Sessions List or Empty State */}
      {sessions.length === 0 ? (
        <div className="rounded-lg border border-line bg-surface px-6 py-12 text-center">
          <h2 className="text-base font-semibold text-ink">No saved squat sets yet</h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-muted">
            Run a squat set in Live Check or Form Preview, then click Save Set to track your depth and back-safety progress over time.
          </p>
          <button
            type="button"
            onClick={onGoToLive}
            className="mt-5 inline-flex h-9 items-center rounded-md bg-accent px-4 text-xs font-semibold text-[#06131E] hover:bg-[#5CCBF9] transition-colors cursor-pointer"
          >
            Open Live Check
          </button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-line bg-surface">
          <ul className="divide-y divide-line">
            {sessions.map((session) => {
              const expanded = expandedId === session.id;
              return (
                <li key={session.id} className="p-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
                        <span>{formatDate(session.date)}</span>
                        <span aria-hidden="true" className="text-ink-subtle font-normal">·</span>
                        <span className="font-normal text-ink-muted text-xs">
                          {sourceLabel(session.source)}
                        </span>
                        <span aria-hidden="true" className="text-ink-subtle font-normal">·</span>
                        <span className="font-normal text-ink-muted text-xs capitalize">
                          {session.viewMode} view
                        </span>
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-4 font-mono tabular-nums text-xs text-ink-muted">
                        <span className="text-ink">{session.totalReps} reps</span>
                        <span className="text-safe">{session.cleanReps} clean</span>
                        {session.warningReps > 0 && (
                          <span className="text-caution">{session.warningReps} to fix</span>
                        )}
                        <span>avg {session.avgDepthPercent}% deep</span>
                        <span>peak {session.maxTorsoLean}° lean</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedId(expanded ? null : session.id)}
                        aria-expanded={expanded}
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-line px-2.5 text-xs text-ink-muted hover:text-ink transition-colors cursor-pointer"
                      >
                        <span>Reps</span>
                        {expanded ? (
                          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteSession(session.id)}
                        aria-label={`Delete set from ${formatDate(session.date)}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-line text-ink-muted hover:border-risk/40 hover:text-risk transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {expanded && (
                    <div className="mt-4 border-t border-line pt-3">
                      <ul className="divide-y divide-line/60">
                        {session.reps.map((rep) => (
                          <li
                            key={rep.id}
                            className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-xs"
                          >
                            <div className="flex items-center gap-3">
                              <span className="font-mono tabular-nums text-ink-subtle">
                                #{rep.repNumber}
                              </span>
                              <span
                                className={`font-medium ${
                                  rep.grade === 'clean'
                                    ? 'text-safe'
                                    : rep.grade === 'back-warning'
                                      ? 'text-risk'
                                      : 'text-caution'
                                }`}
                              >
                                {rep.grade === 'clean'
                                  ? 'Clean'
                                  : rep.grade === 'shallow'
                                    ? 'Shallow'
                                    : rep.grade === 'knee-cave'
                                      ? 'Knee cave'
                                      : 'Back risk'}
                              </span>
                              <span className="text-ink-muted">{rep.note}</span>
                            </div>
                            <span className="font-mono tabular-nums text-ink-subtle">
                              {rep.depthPercent}% deep · {rep.minKneeAngle}° knee · {rep.maxTorsoLean}° lean
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
