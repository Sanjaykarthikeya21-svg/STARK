import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GAMUT_TOLERANCE,
  PALETTE,
  PALETTE_SRGB,
  TEXT_CONTRAST_PAIRS,
  distanceToPaletteGamut,
} from '../design/palette';
import {
  compositeOverPlumLuminance,
  contrastRatio,
  contrastRatioFromLuminance,
  relativeLuminance,
} from '../design/contrast';

describe('Five-colour palette WCAG 2.2 AAA contrast compliance (≥ 7:1)', () => {
  for (const pair of TEXT_CONTRAST_PAIRS) {
    it(`meets ≥ ${pair.minRatio}:1 for ${pair.name}`, () => {
      const ratio =
        pair.bgAlpha !== undefined && pair.bg === 'plum'
          ? contrastRatioFromLuminance(
              relativeLuminance(pair.fg),
              compositeOverPlumLuminance('plum', pair.bgAlpha),
            )
          : contrastRatio(pair.fg, pair.bg);

      expect(ratio).toBeGreaterThanOrEqual(pair.minRatio);
    });
  }

  it('confirms lavender and sand are lower contrast and reserved for non-body accents', () => {
    expect(contrastRatio('lavender', 'plum')).toBeLessThan(7);
    expect(contrastRatio('sand', 'plum')).toBeLessThan(7);
  });
});

describe('Palette gamut distance math', () => {
  it('returns ~0 for all five authored tokens', () => {
    for (const token of Object.keys(PALETTE) as Array<keyof typeof PALETTE>) {
      const [r, g, b] = PALETTE_SRGB[token];
      expect(distanceToPaletteGamut(r, g, b)).toBeLessThan(0.0001);
    }
  });

  it('returns ~0 for linear interpolations between palette tokens', () => {
    const p = PALETTE_SRGB;
    const midWarm = [
      (p.plum[0] + p.sand[0]) * 0.5,
      (p.plum[1] + p.sand[1]) * 0.5,
      (p.plum[2] + p.sand[2]) * 0.5,
    ];
    const midCool = [
      (p.lavender[0] + p.ivory[0]) * 0.5,
      (p.lavender[1] + p.ivory[1]) * 0.5,
      (p.lavender[2] + p.ivory[2]) * 0.5,
    ];
    expect(distanceToPaletteGamut(midWarm[0], midWarm[1], midWarm[2])).toBeLessThan(0.001);
    expect(distanceToPaletteGamut(midCool[0], midCool[1], midCool[2])).toBeLessThan(0.001);
  });

  it('flags forbidden off-palette hues (cyan, neon green, pure gold)', () => {
    expect(distanceToPaletteGamut(0, 1, 1)).toBeGreaterThan(DEFAULT_GAMUT_TOLERANCE * 5);
    expect(distanceToPaletteGamut(0.1, 1, 0.2)).toBeGreaterThan(DEFAULT_GAMUT_TOLERANCE * 5);
    expect(distanceToPaletteGamut(1, 0.84, 0)).toBeGreaterThan(DEFAULT_GAMUT_TOLERANCE * 4);
  });
});
