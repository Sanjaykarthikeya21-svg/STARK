# STARK 2K89 — QuestForge Learn

A browser-based 3D educational platform turning pasted study passages into Treasure Quests and interactive simulations, rendered strictly in a five-colour cinematic PBR palette (`plum #2D2B38`, `lavender #6E6A94`, `sand #C9A982`, `ivory #FAF9F6`, `white #FFFFFF`).

## Running Locally

```bash
npm install
npm run dev
```

## Verification Scripts

- `npm run lint` — TypeScript strict typecheck (`tsc --noEmit`)
- `npm test` — Vitest unit, palette-lint, contrast, state-machine, multi-tenant RBAC/RLS, MFA, CSV, consent, and audit-log tests
- `npm run audit:palette` — CLI palette contrast and source hex-literal audit
- `npm run build` — Production Vite bundle
- `npm run check:prod-bundle` — Scans `dist/` to ensure zero `service_role` keys, demo passwords, TOTP secrets, or seed emails leak into the browser bundle

## Production Docs

- `docs/COMPLIANCE_CHECKLIST.md` — Jurisdiction profiles (`IN-DPDP`, `US-COPPA-FERPA`, `EU-GDPR`, `GENERIC-CHILD`)
- `docs/THREAT_MODEL.md` — STRIDE security summary
- `docs/IT_ALLOWLIST.md` — School Chromebook/firewall allow-list & CSP headers
- `docs/RUNBOOK.md` — Deploy, rollback, secret rotation, MFA reset, student rights, incident response, restore drill
- `docs/HUMAN_TODO.md` — Legal review, DPAs, Supabase provisioning, consent collection, pen-test, pilot plan

## DEV ONLY

The local development server seeds two isolated schools (`school-alpha`: Kaveri Public School, `school-beta`: Cedar Valley Academy), staff accounts with mandatory RFC 6238 TOTP MFA, 3 students in `school-alpha` (plus 1 in `school-beta`), 2 branches (`Botany`, `Computer Science`), and 2 sample quests using salted `scrypt` password hashes in memory. Override defaults via `DEMO_ADMIN_PASSWORD`, `DEMO_STUDENT_PASSWORD`, `DEMO_ADMIN_TOTP_SECRET`, and `DEMO_TEACHER_TOTP_SECRET` before sharing.

| Portal | School | Role | Username / Email | Default Dev Password | Notes |
| --- | --- | --- | --- | --- | --- |
| Staff Portal | `school-alpha` | `super_admin` | `admin@stark2k89.local` | `AdminQuest!2089` | Step 2 TOTP MFA required (`devTotpHint` shown in dev only) |
| Staff Portal | `school-alpha` | `teacher` | `teacher.8a@stark2k89.local` | `AdminQuest!2089` | Assigned `8-A` only; Step 2 TOTP MFA required |
| Student Portal | `school-alpha` | `student` | `aarav.patel` | `LearnQuest!2089` | Class 8 · Section A · Roll 101 |
| Student Portal | `school-alpha` | `student` | `meera.nair` | `LearnQuest!2089` | Class 8 · Section A · Roll 102 |
| Student Portal | `school-alpha` | `student` | `kabir.sen` | `LearnQuest!2089` | Class 8 · Section B · Roll 101 (`mustChangePassword: true`) |
| Student Portal | `school-beta` | `student` | `zoya.khan` | `LearnQuest!2089` | Cross-school isolation check |

Role separation is enforced server-side: student credentials fail neutrally on `/login/admin`, and staff credentials fail neutrally on `/login/student`.

Student self-signup (`/signup`, alias `/signup/student`) requires a school invite code (`DEMO_ALPHA_INVITE_CODE` / `DEMO_BETA_INVITE_CODE`):
- `school-alpha` (Kaveri Public School): `KAVERI-2089`
- `school-beta` (Cedar Valley Academy): `CEDAR-2089`

Self-registered student accounts start with `consentStatus: 'pending'` and `active: false` until a school `super_admin` approves guardian consent.

