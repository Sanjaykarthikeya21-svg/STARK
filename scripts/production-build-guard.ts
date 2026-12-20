/**
 * CI Production Bundle Guard (`npm run check:prod-bundle`).
 *
 * Scans dist/ assets after `vite build` to verify NO service-role key,
 * demo credential, seed account, or dev-only auth literal leaked into
 * the browser bundle.
 */
import fs from 'node:fs';
import path from 'node:path';

const DIST_DIR = path.resolve(process.cwd(), 'dist');

const FORBIDDEN_BUNDLE_PATTERNS: ReadonlyArray<{ label: string; re: RegExp }> = [
  { label: 'Supabase service_role reference', re: /SUPABASE_SERVICE_ROLE_KEY|service_role/i },
  { label: 'Demo admin password literal', re: /AdminQuest!2089/ },
  { label: 'Demo student password literal', re: /LearnQuest!2089/ },
  { label: 'Demo password env reference', re: /DEMO_ADMIN_PASSWORD|DEMO_STUDENT_PASSWORD/ },
  { label: 'Hardcoded demo TOTP secret', re: /JBSWY3DPEHPK3PXP/ },
  { label: 'Demo school invite code in bundle', re: /KAVERI-2089|CEDAR-2089/ },
  { label: 'Seed admin email in bundle', re: /admin@stark2k89\.local/i },
  { label: 'Seed teacher email in bundle', re: /teacher\.8a@stark2k89\.local/i },
  { label: 'Offline AI stub forced primary flag', re: /ALLOW_OFFLINE_STUB\s*=\s*["']?true/i },
];

function walk(dir: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(full));
    else if (/\.(js|mjs|css|html)$/.test(e.name)) out.push(full);
  }
  return out;
}

const files = walk(DIST_DIR);
if (files.length === 0) {
  console.error('[FAIL] dist/ is empty. Run `npm run build` first.');
  process.exit(1);
}

const findings: string[] = [];
for (const file of files) {
  const content = fs.readFileSync(file, 'utf8');
  const rel = path.relative(process.cwd(), file);
  for (const rule of FORBIDDEN_BUNDLE_PATTERNS) {
    if (rule.re.test(content)) {
      findings.push(`${rel}: matched forbidden pattern (${rule.label})`);
    }
  }
}

if (findings.length > 0) {
  console.error('[FAIL] Production bundle guard violations:');
  for (const f of findings) console.error(`  - ${f}`);
  process.exit(1);
}

console.log(`[PASS] Production bundle guard scanned ${files.length} asset(s): 0 leaks found.`);
