import {
  PALETTE,
  type PaletteToken,
  hexToLinear01,
  hexToSrgb01,
  linearChannelToSrgb,
  srgbChannelToLinear,
} from './palette';

/**
 * Compute WCAG 2.2 relative luminance for a hex colour.
 */
export function relativeLuminanceFromLinear(
  r: number,
  g: number,
  b: number,
): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function relativeLuminance(token: PaletteToken): number {
  const [r, g, b] = hexToLinear01(PALETTE[token]);
  return relativeLuminanceFromLinear(r, g, b);
}

/**
 * Composite foreground alpha-blended surface over a plum backdrop in sRGB space
 * so contrast checks accurately reflect frosted/glass UI surfaces.
 */
export function compositeOverPlumLuminance(
  token: PaletteToken,
  alpha: number,
): number {
  const bg = hexToSrgb01(PALETTE.plum);
  const fg = hexToSrgb01(PALETTE[token]);
  const a = Math.max(0, Math.min(1, alpha));
  const r = srgbChannelToLinear(fg[0] * a + bg[0] * (1 - a));
  const g = srgbChannelToLinear(fg[1] * a + bg[1] * (1 - a));
  const b = srgbChannelToLinear(fg[2] * a + bg[2] * (1 - a));
  return relativeLuminanceFromLinear(r, g, b);
}

/**
 * Compute WCAG contrast ratio (L1 + 0.05) / (L2 + 0.05) >= 1.
 */
export function contrastRatioFromLuminance(l1: number, l2: number): number {
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function contrastRatio(fg: PaletteToken, bg: PaletteToken): number {
  return contrastRatioFromLuminance(relativeLuminance(fg), relativeLuminance(bg));
}

export function formatSrgbTuple(r: number, g: number, b: number): string {
  return `rgb(${Math.round(linearChannelToSrgb(r) * 255)}, ${Math.round(
    linearChannelToSrgb(g) * 255,
  )}, ${Math.round(linearChannelToSrgb(b) * 255)})`;
}
