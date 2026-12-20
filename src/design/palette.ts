/**
 * STARK 2K89 — Single Source of Truth for the Strict Five-Colour Palette.
 *
 * Every authored colour in the application (UI, CSS variables, Tailwind tokens,
 * Three.js PBR materials, lights, fog, particles, emissives, and GLSL uniforms)
 * MUST derive from these five tokens or their interpolations / alpha scales.
 *
 * This is the ONLY file under src/ permitted to contain colour hex literals.
 */

export const PALETTE = {
  plum: '#2D2B38',
  lavender: '#6E6A94',
  sand: '#C9A982',
  ivory: '#FAF9F6',
  white: '#FFFFFF',
} as const;

export type PaletteToken = keyof typeof PALETTE;
export type PaletteHex = (typeof PALETTE)[PaletteToken];

export interface RgbTuple {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

/**
 * Convert an authored hex colour string into 0–255 sRGB channel values.
 */
export function hexToRgb255(hex: string): RgbTuple {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) {
    throw new Error(`Expected 6-digit hex colour, received: ${hex}`);
  }
  return {
    r: Number.parseInt(clean.slice(0, 2), 16),
    g: Number.parseInt(clean.slice(2, 4), 16),
    b: Number.parseInt(clean.slice(4, 6), 16),
  };
}

/**
 * Convert a single sRGB channel in [0, 1] to linear light space (IEC 61966-2-1).
 */
export function srgbChannelToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/**
 * Convert a single linear channel in [0, 1] to sRGB space.
 */
export function linearChannelToSrgb(c: number): number {
  const clamped = Math.max(0, Math.min(1, c));
  return clamped <= 0.0031308
    ? clamped * 12.92
    : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
}

export function hexToSrgb01(hex: string): readonly [number, number, number] {
  const { r, g, b } = hexToRgb255(hex);
  return [r / 255, g / 255, b / 255] as const;
}

export function hexToLinear01(hex: string): readonly [number, number, number] {
  const [r, g, b] = hexToSrgb01(hex);
  return [
    srgbChannelToLinear(r),
    srgbChannelToLinear(g),
    srgbChannelToLinear(b),
  ] as const;
}

/**
 * Precomputed sRGB [0, 255] tuples for fast framebuffer palette auditing.
 */
export const PALETTE_RGB255: Record<PaletteToken, RgbTuple> = {
  plum: hexToRgb255(PALETTE.plum),
  lavender: hexToRgb255(PALETTE.lavender),
  sand: hexToRgb255(PALETTE.sand),
  ivory: hexToRgb255(PALETTE.ivory),
  white: hexToRgb255(PALETTE.white),
};

/**
 * Precomputed sRGB [0, 1] tuples.
 */
export const PALETTE_SRGB: Record<PaletteToken, readonly [number, number, number]> = {
  plum: hexToSrgb01(PALETTE.plum),
  lavender: hexToSrgb01(PALETTE.lavender),
  sand: hexToSrgb01(PALETTE.sand),
  ivory: hexToSrgb01(PALETTE.ivory),
  white: hexToSrgb01(PALETTE.white),
};

/**
 * Precomputed linear-space [0, 1] tuples for Three.js shader uniforms.
 */
export const PALETTE_LINEAR: Record<PaletteToken, readonly [number, number, number]> = {
  plum: hexToLinear01(PALETTE.plum),
  lavender: hexToLinear01(PALETTE.lavender),
  sand: hexToLinear01(PALETTE.sand),
  ivory: hexToLinear01(PALETTE.ivory),
  white: hexToLinear01(PALETTE.white),
};

/**
 * Interpolate linearly between two palette tokens in sRGB and return CSS rgb().
 * Used for derived shadows, darkened plum surfaces, or warm highlights without
 * introducing any new hex literals anywhere else in the codebase.
 */
export function mixPaletteCss(
  a: PaletteToken,
  b: PaletteToken,
  t: number,
  alpha = 1,
): string {
  const k = Math.max(0, Math.min(1, t));
  const ca = PALETTE_RGB255[a];
  const cb = PALETTE_RGB255[b];
  const r = Math.round(ca.r + (cb.r - ca.r) * k);
  const g = Math.round(ca.g + (cb.g - ca.g) * k);
  const bl = Math.round(ca.b + (cb.b - ca.b) * k);
  return alpha >= 1
    ? `rgb(${r} ${g} ${bl})`
    : `rgb(${r} ${g} ${bl} / ${alpha.toFixed(3)})`;
}

/**
 * Return an RGB integer suitable for Three.js Color constructor with optional
 * luminance scale (keeping strictly within the authored hue).
 */
export function scalePaletteHex(token: PaletteToken, scale: number): number {
  const { r, g, b } = PALETTE_RGB255[token];
  const s = Math.max(0, scale);
  const cr = Math.min(255, Math.round(r * s));
  const cg = Math.min(255, Math.round(g * s));
  const cb = Math.min(255, Math.round(b * s));
  return (cr << 16) | (cg << 8) | cb;
}

/**
 * Interpolate between two palette tokens and return a packed 24-bit integer
 * for Three.js Color / Material props.
 */
export function mixPaletteInt(a: PaletteToken, b: PaletteToken, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const ca = PALETTE_RGB255[a];
  const cb = PALETTE_RGB255[b];
  const r = Math.round(ca.r + (cb.r - ca.r) * k);
  const g = Math.round(ca.g + (cb.g - ca.g) * k);
  const bl = Math.round(ca.b + (cb.b - ca.b) * k);
  return (r << 16) | (g << 8) | bl;
}

/**
 * Canonical semantic surface & text pairings audited by WCAG 2.2 AAA contrast tests (≥ 7:1).
 */
export const TEXT_CONTRAST_PAIRS: ReadonlyArray<{
  readonly name: string;
  readonly fg: PaletteToken;
  readonly bg: PaletteToken;
  readonly bgAlpha?: number;
  readonly minRatio: number;
}> = [
  { name: 'ivory on plum', fg: 'ivory', bg: 'plum', minRatio: 7.0 },
  { name: 'white on plum', fg: 'white', bg: 'plum', minRatio: 7.0 },
  {
    name: 'ivory on plum glass (0.86)',
    fg: 'ivory',
    bg: 'plum',
    bgAlpha: 0.86,
    minRatio: 7.0,
  },
  {
    name: 'white on plum high-contrast',
    fg: 'white',
    bg: 'plum',
    bgAlpha: 1.0,
    minRatio: 7.0,
  },
];

/**
 * Distance from an sRGB [0, 1] pixel to the nearest point inside the palette's
 * valid gamut (convex triangles spanning plum, lavender, sand, ivory, white,
 * plus pure luminance scaling down to 0 from plum).
 *
 * Returns Euclidean distance in sRGB [0, 1]. Exact palette interpolations return ~0.
 */
export function distanceToPaletteGamut(r: number, g: number, b: number): number {
  const p = PALETTE_SRGB;
  const zero: readonly [number, number, number] = [0, 0, 0];

  // Valid triangles covering the entire graded manifold
  const triangles: ReadonlyArray<
    readonly [
      readonly [number, number, number],
      readonly [number, number, number],
      readonly [number, number, number],
    ]
  > = [
    [zero, p.plum, p.lavender],
    [zero, p.plum, p.sand],
    [p.plum, p.lavender, p.sand],
    [p.lavender, p.sand, p.ivory],
    [p.lavender, p.ivory, p.white],
    [p.sand, p.ivory, p.white],
  ];

  let minSq = Number.POSITIVE_INFINITY;
  for (let i = 0; i < triangles.length; i += 1) {
    const [a, bPt, c] = triangles[i];
    const sq = pointToTriangleDistSq(r, g, b, a, bPt, c);
    if (sq < minSq) minSq = sq;
  }
  return Math.sqrt(minSq);
}

/**
 * Exact squared distance from point P to triangle ABC in R^3.
 * Allocation-free for fast framebuffer auditing.
 */
function pointToTriangleDistSq(
  px: number,
  py: number,
  pz: number,
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  c: readonly [number, number, number],
): number {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const abz = b[2] - a[2];
  const acx = c[0] - a[0];
  const acy = c[1] - a[1];
  const acz = c[2] - a[2];
  const apx = px - a[0];
  const apy = py - a[1];
  const apz = pz - a[2];

  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) {
    return apx * apx + apy * apy + apz * apz;
  }

  const bpx = px - b[0];
  const bpy = py - b[1];
  const bpz = pz - b[2];
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) {
    return bpx * bpx + bpy * bpy + bpz * bpz;
  }

  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    const dx = px - (a[0] + v * abx);
    const dy = py - (a[1] + v * aby);
    const dz = pz - (a[2] + v * abz);
    return dx * dx + dy * dy + dz * dz;
  }

  const cpx = px - c[0];
  const cpy = py - c[1];
  const cpz = pz - c[2];
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) {
    return cpx * cpx + cpy * cpy + cpz * cpz;
  }

  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    const dx = px - (a[0] + w * acx);
    const dy = py - (a[1] + w * acy);
    const dz = pz - (a[2] + w * acz);
    return dx * dx + dy * dy + dz * dz;
  }

  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    const dx = px - (b[0] + w * (c[0] - b[0]));
    const dy = py - (b[1] + w * (c[1] - b[1]));
    const dz = pz - (b[2] + w * (c[2] - b[2]));
    return dx * dx + dy * dy + dz * dz;
  }

  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  const qx = a[0] + abx * v + acx * w;
  const qy = a[1] + aby * v + acy * w;
  const qz = a[2] + abz * v + acz * w;
  const dx = px - qx;
  const dy = py - qy;
  const dz = pz - qz;
  return dx * dx + dy * dy + dz * dz;
}

/**
 * Default tolerance in sRGB [0, 1] Euclidean distance for out-of-gamut pixel detection.
 * 0.045 allows for 8-bit quantization and bilinear dithering while catching any stray hue.
 */
export const DEFAULT_GAMUT_TOLERANCE = 0.045;
