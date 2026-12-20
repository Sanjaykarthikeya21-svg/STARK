import { ChevronDown, ChevronUp, Contrast, Eye, Gauge, Sparkles } from 'lucide-react';
import { Button } from './ui/button';
import { useQuestStore } from '../state/questStore';
import { TIER_BUDGETS, type QualityTier } from '../3d/utils/gpuDetect';

const TIERS: ReadonlyArray<QualityTier> = ['low', 'balanced', 'high'];

export function DevHudDock() {
  const telemetry = useQuestStore((s) => s.telemetry);
  const audit = useQuestStore((s) => s.audit);
  const reducedMotion = useQuestStore((s) => s.reducedMotion);
  const highContrast = useQuestStore((s) => s.highContrast);
  const qualityTier = useQuestStore((s) => s.qualityTier);
  const paletteAuditEnabled = useQuestStore((s) => s.paletteAuditEnabled);
  const hudExpanded = useQuestStore((s) => s.hudExpanded);

  const setReducedMotion = useQuestStore((s) => s.setReducedMotion);
  const setHighContrast = useQuestStore((s) => s.setHighContrast);
  const setQualityTier = useQuestStore((s) => s.setQualityTier);
  const setPaletteAuditEnabled = useQuestStore((s) => s.setPaletteAuditEnabled);
  const setHudExpanded = useQuestStore((s) => s.setHudExpanded);

  const budget = TIER_BUDGETS[qualityTier];
  const drawWarn = telemetry.drawCalls > budget.maxDrawCalls;
  const triWarn = telemetry.triangles > budget.maxTriangles;

  return (
    <div className="pointer-events-none fixed bottom-3 left-1/2 z-30 flex w-full max-w-[940px] -translate-x-1/2 flex-col items-center px-3">
      <button
        type="button"
        onClick={() => setHudExpanded(!hudExpanded)}
        aria-expanded={hudExpanded}
        aria-controls="stark-dev-dock"
        className="pointer-events-auto mb-1 inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-t-lg border border-b-0 border-lavender/55 bg-plum px-3.5 py-1 text-sm text-ivory hover:border-sand hover:text-white"
      >
        {hudExpanded ? (
          <>
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
            <span>Hide controls</span>
          </>
        ) : (
          <>
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
            <span>Show controls</span>
          </>
        )}
      </button>

      {hudExpanded && (
        <div
          id="stark-dev-dock"
          className="stark-glass-panel pointer-events-auto flex w-full flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-2"
        >
          {/* Live performance metrics */}
          <div className="flex flex-wrap items-center gap-2 text-sm text-ivory">
            <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-white">
              <Gauge className="h-4 w-4 text-sand" aria-hidden="true" />
              {telemetry.fps} fps
            </span>
            <span aria-hidden="true" className="text-lavender">·</span>
            <span
              className={`font-mono tabular-nums ${
                drawWarn ? 'underline decoration-sand' : 'text-ivory'
              }`}
              title={`Budget: ${budget.maxDrawCalls} draw calls`}
            >
              {telemetry.drawCalls} calls
            </span>
            <span aria-hidden="true" className="text-lavender">·</span>
            <span
              className={`font-mono tabular-nums ${
                triWarn ? 'underline decoration-sand' : 'text-ivory'
              }`}
              title={`Budget: ${budget.maxTriangles.toLocaleString()} triangles`}
            >
              {(telemetry.triangles / 1000).toFixed(1)}k tris
            </span>
            {paletteAuditEnabled && (
              <>
                <span aria-hidden="true" className="text-lavender">·</span>
                <span className="font-mono tabular-nums text-white">
                  {audit.flaggedPixels} flagged
                </span>
              </>
            )}
          </div>

          {/* Accessibility, Tier, and Palette Audit controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant={reducedMotion ? 'toggleActive' : 'toggle'}
              size="compact"
              aria-pressed={reducedMotion}
              onClick={() => setReducedMotion(!reducedMotion)}
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>Reduced motion</span>
            </Button>

            <Button
              variant={highContrast ? 'toggleActive' : 'toggle'}
              size="compact"
              aria-pressed={highContrast}
              onClick={() => setHighContrast(!highContrast)}
            >
              <Contrast className="h-4 w-4" aria-hidden="true" />
              <span>High contrast</span>
            </Button>

            <Button
              variant={paletteAuditEnabled ? 'toggleActive' : 'toggle'}
              size="compact"
              aria-pressed={paletteAuditEnabled}
              onClick={() => setPaletteAuditEnabled(!paletteAuditEnabled)}
            >
              <Eye className="h-4 w-4" aria-hidden="true" />
              <span>Palette audit</span>
            </Button>

            <label className="sr-only" htmlFor="quality-tier-select">
              Quality tier
            </label>
            <select
              id="quality-tier-select"
              value={qualityTier}
              onChange={(e) => setQualityTier(e.target.value as QualityTier)}
              className="min-h-[44px] cursor-pointer rounded-lg border border-lavender/60 bg-plum px-3 py-1.5 text-sm font-medium text-ivory hover:border-sand"
            >
              {TIERS.map((t) => (
                <option key={t} value={t}>
                  {TIER_BUDGETS[t].label}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
    </div>
  );
}
