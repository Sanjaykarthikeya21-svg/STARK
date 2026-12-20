import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PALETTE } from '../design/palette';

const SRC_DIR = path.resolve(process.cwd(), 'src');
const EXEMPT_FILES = new Set([
  path.resolve(SRC_DIR, 'design/palette.ts'),
]);

const FORBIDDEN_DEFAULT_TW_COLOR_RE =
  /\b(?:bg|text|border|ring|outline|fill|stroke|from|via|to|decoration|divide|placeholder)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|black)(?:-\d{2,3})?(?:\/\d{1,3})?\b/g;

const HEX_COLOR_RE = /#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g;

function walkFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__') continue;
      results.push(...walkFiles(full));
    } else if (/\.(ts|tsx|css|glsl|js|jsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe('Strict palette source lint', () => {
  const authoredHexes = new Set(
    Object.values(PALETTE).map((h) => h.toLowerCase()),
  );

  it('contains zero hex colour literals outside src/design/palette.ts (and exact CSS root mirror)', () => {
    const violations: string[] = [];
    for (const file of walkFiles(SRC_DIR)) {
      if (EXEMPT_FILES.has(file)) continue;
      const content = fs.readFileSync(file, 'utf8');
      const rel = path.relative(process.cwd(), file);

      const matches = content.matchAll(HEX_COLOR_RE);
      for (const m of matches) {
        const found = m[0].toLowerCase();
        // src/index.css is allowed ONLY the 5 exact --palette-* mirror declarations
        if (rel === 'src/index.css' && authoredHexes.has(found)) {
          continue;
        }
        violations.push(`${rel}: forbidden hex literal "${m[0]}"`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('contains zero default Tailwind colour utilities anywhere in src/', () => {
    const violations: string[] = [];
    for (const file of walkFiles(SRC_DIR)) {
      const content = fs.readFileSync(file, 'utf8');
      const rel = path.relative(process.cwd(), file);
      const matches = content.matchAll(FORBIDDEN_DEFAULT_TW_COLOR_RE);
      for (const m of matches) {
        violations.push(`${rel}: forbidden Tailwind colour utility "${m[0]}"`);
      }
    }
    expect(violations).toEqual([]);
  });
});
