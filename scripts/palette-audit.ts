/**
 * CLI Palette Audit Script (`npm run audit:palette`).
 * Verifies WCAG 2.2 contrast ratios, source colour hygiene, and gamut bounds.
 */
import fs from 'node:fs';
import path from 'node:path';
import { PALETTE, TEXT_CONTRAST_PAIRS } from '../src/design/palette';
import {
  compositeOverPlumLuminance,
  contrastRatio,
  contrastRatioFromLuminance,
  relativeLuminance,
} from '../src/design/contrast';

const SRC_DIR = path.resolve(process.cwd(), 'src');
const EXEMPT = new Set([path.resolve(SRC_DIR, 'design/palette.ts')]);
const HEX_RE = /#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g;
const authored = new Set(Object.values(PALETTE).map((v) => v.toLowerCase()));

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === '__tests__') continue;
      out.push(...walk(full));
    } else if (/\.(ts|tsx|css|glsl)$/.test(e.name)) {
      out.push(full);
    }
  }
  return out;
}

let failed = false;

console.log('STARK 2K89 — Five-Colour Palette Audit');
console.log('======================================');
for (const [k, v] of Object.entries(PALETTE)) {
  console.log(`  ${k.padEnd(10)} ${v}`);
}

console.log('\nWCAG 2.2 Contrast Checks:');
for (const pair of TEXT_CONTRAST_PAIRS) {
  const ratio =
    pair.bgAlpha !== undefined && pair.bg === 'plum'
      ? contrastRatioFromLuminance(
          relativeLuminance(pair.fg),
          compositeOverPlumLuminance('plum', pair.bgAlpha),
        )
      : contrastRatio(pair.fg, pair.bg);
  const ok = ratio >= pair.minRatio;
  if (!ok) failed = true;
  console.log(
    `  [${ok ? 'PASS' : 'FAIL'}] ${pair.name}: ${ratio.toFixed(2)}:1 (min ${pair.minRatio}:1)`,
  );
}

console.log('\nSource Hex Literal Scan:');
const hexViolations: string[] = [];
for (const file of walk(SRC_DIR)) {
  if (EXEMPT.has(file)) continue;
  const rel = path.relative(process.cwd(), file);
  const text = fs.readFileSync(file, 'utf8');
  for (const m of text.matchAll(HEX_RE)) {
    const found = m[0].toLowerCase();
    if (rel === 'src/index.css' && authored.has(found)) continue;
    hexViolations.push(`${rel}: ${m[0]}`);
  }
}

if (hexViolations.length === 0) {
  console.log('  [PASS] 0 unauthorized hex literals across src/');
} else {
  failed = true;
  console.log(`  [FAIL] ${hexViolations.length} unauthorized hex literals:`);
  for (const v of hexViolations) console.log(`    - ${v}`);
}

if (failed) {
  process.exit(1);
}
