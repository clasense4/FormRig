import { useState } from 'react';
import { ArrowRight, ExternalLink } from 'lucide-react';
import type { PreviewPreset, PreviewPresetId } from '../types/squat';
import { PREVIEW_PRESETS, generateDemoPose } from '../utils/demoPoseGenerator';
import { POSE_INDEX } from '../utils/squatBiomechanics';

interface FormGuideViewProps {
  onSelectPreset: (presetId: PreviewPresetId) => void;
}

type SquatVariantId = 'bodyweight' | 'barbell';

interface SquatFormStandard {
  id: SquatVariantId;
  label: string;
  difficulty: string;
  primaryMuscles: string;
  secondaryMuscles: string;
  summary: string;
  steps: {
    phase: string;
    instruction: string;
  }[];
  proTips: string[];
}

const SQUAT_FORM_STANDARDS: Record<SquatVariantId, SquatFormStandard> = {
  bodyweight: {
    id: 'bodyweight',
    label: 'Bodyweight Squat',
    difficulty: 'Beginner',
    primaryMuscles: 'Quadriceps · Glutes',
    secondaryMuscles: 'Hamstrings · Calves · Core · Lower Back',
    summary:
      'Build clean depth, knee tracking, and a neutral spine before adding external load.',
    steps: [
      {
        phase: 'Setup',
        instruction:
          'Stand with feet about shoulder-width apart and toes pointed slightly outward (15–30°). Engage your core, lift your chest, keep a neutral spine, and reach both hands straight out in front for balance.',
      },
      {
        phase: 'Descent',
        instruction:
          'Push your hips back and bend your knees at the same time—as if sitting into a chair. Lower slowly with control while keeping your heels flat on the floor until your thighs reach at least parallel (or deeper if your back stays flat).',
      },
      {
        phase: 'Ascent',
        instruction:
          'Drive firmly through your feet back to standing. Extend your hips and knees together and gently squeeze your glutes at the top.',
      },
    ],
    proTips: [
      'Keep knees tracking in line with your toes—never let them cave inward.',
      'Hold a neutral spine from head to tailbone without rounding your lower back.',
      'Use a steady, controlled tempo and avoid bouncing out of the bottom.',
      'If your heels lift, widen your stance slightly and work on ankle and calf mobility.',
    ],
  },
  barbell: {
    id: 'barbell',
    label: 'Barbell Back Squat',
    difficulty: 'Intermediate',
    primaryMuscles: 'Quadriceps · Glutes · Hamstrings',
    secondaryMuscles: 'Core · Upper Back',
    summary:
      'Load your legs safely by keeping the bar braced on your upper back and moving hips and chest together.',
    steps: [
      {
        phase: 'Setup & Unrack',
        instruction:
          'Place the bar across your upper back on your traps (not on your neck bone) with an overhand grip slightly wider than shoulder-width. Squeeze your shoulder blades together, raise your chest, straighten your legs to unrack, and take 1–2 controlled steps back into a shoulder-width stance with toes slightly out.',
      },
      {
        phase: 'Descent',
        instruction:
          'Inhale and brace your core with a natural neutral arch in your lower back. Bend your hips and knees together, keeping your chest up and weight evenly balanced over mid-foot and heels, until your hips drop parallel or slightly below your knees without rounding.',
      },
      {
        phase: 'Ascent',
        instruction:
          'Drive up through your heels and mid-foot, extending knees and hips at the same pace so your chest does not pitch forward. Exhale near or at the top.',
      },
    ],
    proTips: [
      'Rest the bar across your muscular upper traps—never directly against the neck vertebrae.',
      'Keep elbows tucked down and back gently braced to lock the bar solidly in place.',
      'Stop your depth right before your lower back begins to tuck or round under load.',
      'Rise with shoulders and hips together to avoid turning the lift into a lower-back hinge.',
    ],
  },
};

function MiniRigDiagram({ preset }: { preset: PreviewPreset }) {
  const samplePhase = preset.id === 'good_morning' ? 0.68 : 0.5;
  const lm = generateDemoPose(preset.id, samplePhase);

  const mapPt = (idx: number) => ({
    x: lm[idx].x * 200,
    y: lm[idx].y * 170,
  });

  const accentColor =
    preset.id === 'proper'
      ? '#10B981'
      : preset.id === 'shallow'
        ? '#F59E0B'
        : '#F43F5E';

  if (preset.viewMode === 'front') {
    const ls = mapPt(POSE_INDEX.LEFT_SHOULDER);
    const rs = mapPt(POSE_INDEX.RIGHT_SHOULDER);
    const lh = mapPt(POSE_INDEX.LEFT_HIP);
    const rh = mapPt(POSE_INDEX.RIGHT_HIP);
    const lk = mapPt(POSE_INDEX.LEFT_KNEE);
    const rk = mapPt(POSE_INDEX.RIGHT_KNEE);
    const la = mapPt(POSE_INDEX.LEFT_ANKLE);
    const ra = mapPt(POSE_INDEX.RIGHT_ANKLE);
    const midS = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 };
    const midH = { x: (lh.x + rh.x) / 2, y: (lh.y + rh.y) / 2 };
    const nose = mapPt(POSE_INDEX.NOSE);

    return (
      <svg viewBox="0 0 200 170" className="h-40 w-full rounded bg-canvas" aria-hidden="true">
        <line x1="20" y1="148" x2="180" y2="148" stroke="#1F2836" strokeWidth="1" />
        {/* Ankle vertical ideal tracking lines */}
        <line x1={la.x} y1={la.y} x2={la.x} y2={lh.y - 10} stroke="#38BDF8" strokeOpacity="0.3" strokeDasharray="3 4" />
        <line x1={ra.x} y1={ra.y} x2={ra.x} y2={rh.y - 10} stroke="#38BDF8" strokeOpacity="0.3" strokeDasharray="3 4" />
        {/* Body rig */}
        <line x1={ls.x} y1={ls.y} x2={rs.x} y2={rs.y} stroke="#94A3B8" strokeWidth="3" strokeLinecap="round" />
        <line x1={lh.x} y1={lh.y} x2={rh.x} y2={rh.y} stroke="#94A3B8" strokeWidth="3" strokeLinecap="round" />
        <line x1={midS.x} y1={midS.y} x2={midH.x} y2={midH.y} stroke="#94A3B8" strokeWidth="2.5" />
        <line x1={lh.x} y1={lh.y} x2={lk.x} y2={lk.y} stroke={accentColor} strokeWidth="3.5" strokeLinecap="round" />
        <line x1={rh.x} y1={rh.y} x2={rk.x} y2={rk.y} stroke={accentColor} strokeWidth="3.5" strokeLinecap="round" />
        <line x1={lk.x} y1={lk.y} x2={la.x} y2={la.y} stroke={accentColor} strokeWidth="3.5" strokeLinecap="round" />
        <line x1={rk.x} y1={rk.y} x2={ra.x} y2={ra.y} stroke={accentColor} strokeWidth="3.5" strokeLinecap="round" />
        <circle cx={nose.x} cy={nose.y - 4} r="10" fill="#11161F" stroke="#94A3B8" strokeWidth="2" />
        {[lk, rk].map((pt, i) => (
          <circle key={i} cx={pt.x} cy={pt.y} r="4.5" fill="#0A0D12" stroke={accentColor} strokeWidth="2" />
        ))}
        {[lh, rh, la, ra].map((pt, i) => (
          <circle key={i} cx={pt.x} cy={pt.y} r="3.5" fill="#0A0D12" stroke="#94A3B8" strokeWidth="1.5" />
        ))}
      </svg>
    );
  }

  const shoulder = mapPt(POSE_INDEX.RIGHT_SHOULDER);
  const hip = mapPt(POSE_INDEX.RIGHT_HIP);
  const knee = mapPt(POSE_INDEX.RIGHT_KNEE);
  const ankle = mapPt(POSE_INDEX.RIGHT_ANKLE);
  const toe = mapPt(POSE_INDEX.RIGHT_FOOT_INDEX);
  const heel = mapPt(POSE_INDEX.RIGHT_HEEL);
  const ear = mapPt(POSE_INDEX.RIGHT_EAR);

  const torsoColor =
    preset.id === 'forward_lean' || preset.id === 'good_morning' ? accentColor : '#10B981';
  const thighColor = preset.id === 'shallow' ? accentColor : '#10B981';

  return (
    <svg viewBox="0 0 200 170" className="h-40 w-full rounded bg-canvas" aria-hidden="true">
      <line x1="20" y1="148" x2="180" y2="148" stroke="#1F2836" strokeWidth="1" />
      {/* Parallel reference line at knee height */}
      <line x1="40" y1={knee.y} x2="160" y2={knee.y} stroke="#38BDF8" strokeOpacity="0.28" strokeDasharray="3 4" />
      {/* Vertical reference line from hip */}
      <line x1={hip.x} y1={hip.y} x2={hip.x} y2={Math.max(20, hip.y - 54)} stroke="#94A3B8" strokeOpacity="0.3" strokeDasharray="3 4" />
      {/* Bones */}
      <line x1={heel.x} y1={heel.y} x2={toe.x} y2={toe.y} stroke="#64748B" strokeWidth="2.5" strokeLinecap="round" />
      <line x1={knee.x} y1={knee.y} x2={ankle.x} y2={ankle.y} stroke="#94A3B8" strokeWidth="3.5" strokeLinecap="round" />
      <line x1={hip.x} y1={hip.y} x2={knee.x} y2={knee.y} stroke={thighColor} strokeWidth="3.5" strokeLinecap="round" />
      <line x1={shoulder.x} y1={shoulder.y} x2={hip.x} y2={hip.y} stroke={torsoColor} strokeWidth="4" strokeLinecap="round" />
      <line x1={shoulder.x} y1={shoulder.y} x2={ear.x} y2={ear.y} stroke={torsoColor} strokeWidth="2" />
      <circle cx={ear.x} cy={ear.y} r="10" fill="#11161F" stroke={torsoColor} strokeWidth="2" />
      <circle cx={shoulder.x} cy={shoulder.y} r="4" fill="#0A0D12" stroke={torsoColor} strokeWidth="2" />
      <circle cx={hip.x} cy={hip.y} r="4.5" fill="#0A0D12" stroke={torsoColor} strokeWidth="2" />
      <circle cx={knee.x} cy={knee.y} r="4.5" fill="#0A0D12" stroke={thighColor} strokeWidth="2" />
      <circle cx={ankle.x} cy={ankle.y} r="3.5" fill="#0A0D12" stroke="#94A3B8" strokeWidth="1.5" />
    </svg>
  );
}

export function FormGuideView({ onSelectPreset }: FormGuideViewProps) {
  const [variant, setVariant] = useState<SquatVariantId>('bodyweight');
  const activeGuide = SQUAT_FORM_STANDARDS[variant];

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6">
      <div className="mb-8 max-w-2xl">
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl [text-wrap:balance]">
          Correct squat form and how to spot back strain
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted sm:text-[15px]">
          Follow the step-by-step squat standards below, adapted from MuscleWiki reference form,
          then compare against common faults in the live auto-rig.
        </p>
      </div>

      {/* Camera Setup Checklist */}
      <div className="mb-8 grid grid-cols-1 gap-4 border-y border-line py-5 sm:grid-cols-3">
        <div>
          <div className="text-xs font-medium text-ink-muted">01. Camera height &amp; lens</div>
          <p className="mt-1 text-sm text-ink">
            Place your lens at hip to chest height. On a phone, switch between Rear Cam (un-mirrored)
            for clear tripod framing and Front Cam (mirrored) for quick solo checks.
          </p>
        </div>
        <div>
          <div className="text-xs font-medium text-ink-muted">02. Full-body framing</div>
          <p className="mt-1 text-sm text-ink">
            Keep shoulders, hips, knees, and ankles visible from standing top to bottom.
          </p>
        </div>
        <div>
          <div className="text-xs font-medium text-ink-muted">03. Side vs front view</div>
          <p className="mt-1 text-sm text-ink">
            Side view checks back lean and depth. Front view catches knee cave and hip shift.
          </p>
        </div>
      </div>

      {/* MuscleWiki-Sourced Correct Squat Form */}
      <section className="mb-10 rounded-lg border border-line bg-surface p-5 sm:p-6">
        <div className="flex flex-col gap-4 border-b border-line pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-ink">Correct squat form</h2>
            <p className="mt-1 text-xs text-ink-muted">
              Form standard sourced from{' '}
              <a
                href="https://musclewiki.com"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-accent hover:underline"
              >
                <span>MuscleWiki</span>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Squat variation"
            className="inline-flex self-start rounded-md border border-line bg-canvas p-0.5"
          >
            {(['bodyweight', 'barbell'] as const).map((id) => {
              const selected = variant === id;
              return (
                <button
                  key={id}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  onClick={() => setVariant(id)}
                  className={`whitespace-nowrap shrink-0 rounded px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    selected
                      ? 'bg-accent text-canvas'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {SQUAT_FORM_STANDARDS[id].label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-1.5 text-xs text-ink-muted sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3">
          <span>
            <span className="text-ink-subtle">Level: </span>
            <span className="font-medium text-ink">{activeGuide.difficulty}</span>
          </span>
          <span className="hidden text-line sm:inline" aria-hidden="true">·</span>
          <span>
            <span className="text-ink-subtle">Primary: </span>
            <span className="font-medium text-safe">{activeGuide.primaryMuscles}</span>
          </span>
          <span className="hidden text-line sm:inline" aria-hidden="true">·</span>
          <span>
            <span className="text-ink-subtle">Support: </span>
            <span className="text-ink/90">{activeGuide.secondaryMuscles}</span>
          </span>
        </div>

        <p className="mt-2.5 text-sm leading-relaxed text-ink-muted">
          {activeGuide.summary}
        </p>

        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <ol className="space-y-4 lg:col-span-7">
            {activeGuide.steps.map((step, index) => (
              <li key={step.phase} className="flex gap-3">
                <span className="mt-0.5 font-mono text-xs font-semibold text-accent tabular-nums">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-ink">{step.phase}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                    {step.instruction}
                  </p>
                </div>
              </li>
            ))}
          </ol>

          <div className="border-t border-line pt-5 lg:col-span-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
            <h3 className="text-xs font-semibold text-ink">Key form &amp; safety cues</h3>
            <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-ink/90">
              {activeGuide.proTips.map((tip) => (
                <li key={tip} className="flex gap-2.5">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-safe" aria-hidden="true" />
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Common Faults Header */}
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 className="text-lg font-semibold text-ink">Common form patterns</h2>
        <span className="text-xs text-ink-subtle">Load any example into Preview</span>
      </div>

      {/* 5 Squat Pattern Breakdown Cards */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        {PREVIEW_PRESETS.map((preset) => (
          <article
            key={preset.id}
            className="flex flex-col rounded-lg border border-line bg-surface p-4"
          >
            <MiniRigDiagram preset={preset} />

            <div className="mt-4 flex items-baseline justify-between gap-2">
              <h3 className="text-base font-semibold text-ink">{preset.name}</h3>
              <span className="text-xs text-ink-subtle capitalize">
                {preset.viewMode} view
              </span>
            </div>

            <div className="mt-2 flex flex-col gap-1 text-xs text-ink-muted">
              <div>
                <span className="text-ink-subtle">Muscle: </span>
                <span className="text-ink/90">{preset.expectedMuscle}</span>
              </div>
              <div>
                <span className="text-ink-subtle">Spine: </span>
                <span className="text-ink/90">{preset.expectedBack}</span>
              </div>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-ink-muted">
              {preset.whatHappens}
            </p>

            <p className="mt-2.5 text-xs leading-relaxed text-ink/90">
              <span className="font-semibold text-accent">Fix: </span>
              {preset.howToFix}
            </p>

            <button
              type="button"
              onClick={() => onSelectPreset(preset.id)}
              className="mt-auto pt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline self-start cursor-pointer"
            >
              <span>Try in Preview</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </article>
        ))}
      </div>
    </div>
  );
}
