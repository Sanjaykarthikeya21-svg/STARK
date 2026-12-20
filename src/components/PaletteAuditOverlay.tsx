import { PALETTE } from '../design/palette';
import { useQuestStore } from '../state/questStore';

/**
 * Runtime palette-audit overlay sampling the live WebGL framebuffer.
 * Flags any pixel outside the five-colour palette convex gamut beyond tolerance.
 */
export function PaletteAuditOverlay() {
  const enabled = useQuestStore((s) => s.paletteAuditEnabled);
  const audit = useQuestStore((s) => s.audit);
  const telemetry = useQuestStore((s) => s.telemetry);

  if (!enabled) return null;

  const passed = audit.flaggedPixels === 0;

  return (
    <div
      aria-label="Palette audit overlay"
      className="pointer-events-none fixed inset-0 z-25"
    >
      {/* Visual markers strictly in ivory/sand if any pixel ever exceeds tolerance */}
      {audit.flaggedPoints.map((pt, idx) => (
        <div
          key={`flag-${idx}`}
          style={{
            left: `${(pt.x * 100).toFixed(2)}%`,
            top: `${(pt.y * 100).toFixed(2)}%`,
          }}
          className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-sand/40"
        />
      ))}

      {/* Compact readout anchored top-right below navigation */}
      <aside className="stark-glass-panel fixed right-5 top-20 w-72 rounded-xl p-4 text-sm text-ivory">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold text-white">
            Palette audit
          </h2>
          <span className="font-mono text-sm font-medium text-white">
            {passed ? 'PASS' : 'FLAGGED'}
          </span>
        </div>

        <dl className="mt-3 space-y-1.5 font-mono text-sm tabular-nums">
          <div className="flex justify-between">
            <dt className="text-ivory">Flagged pixels</dt>
            <dd className="text-white">{audit.flaggedPixels}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-ivory">Sampled grid</dt>
            <dd className="text-white">{audit.sampledPixels}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-ivory">Max gamut dist</dt>
            <dd className="text-white">{audit.maxDistance.toFixed(4)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-ivory">Tolerance</dt>
            <dd className="text-white">{audit.tolerance.toFixed(3)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-ivory">Backend</dt>
            <dd className="truncate max-w-[140px] text-white">
              {telemetry.isSoftwareGl ? 'Software GL' : 'Hardware GL'}
            </dd>
          </div>
        </dl>

        {/* Five authored swatches for quick visual check */}
        <div className="mt-3 grid grid-cols-5 gap-1.5">
          {(Object.keys(PALETTE) as Array<keyof typeof PALETTE>).map((token) => (
            <div key={token} className="text-center">
              <div
                className="h-5 w-full rounded border border-ivory/40"
                style={{ backgroundColor: `var(--palette-${token})` }}
              />
              <span className="mt-1 block text-xs text-ivory">{token}</span>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}
