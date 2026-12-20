# STARK 2K89 — Operations Runbook

## 1. Environments & Deploy
Maintain three separate Supabase projects and hosting environments: `dev`, `staging`, and `prod`.
1. Verify CI passes: `npm run lint`, `npm test`, `npm run audit:palette`, `npm run build`, and `npm run check:prod-bundle`.
2. Apply database migrations sequentially from `supabase/migrations/` (test `.up` and `.down` on a fresh staging DB first).
3. Run `supabase/tests/rls_verification.sql` (pgTAP) against staging before promoting to prod.
4. Deploy frontend bundle (`dist/`) and Edge Functions using CI secret store (never commit `.env` files).

## 2. Rollback
1. Roll back the hosted frontend artifact to the previous immutable release tag.
2. If a schema migration caused the regression, run the paired `*.down.sql` migration in reverse chronological order after confirming a fresh snapshot exists.
3. Verify `/api/health` and run a smoke login on both `/login/student` and `/login/admin` (including MFA).

## 3. Rotate Secrets
- **Supabase `service_role` key / DB password**: Rotate in Supabase dashboard, update CI/Edge Function secret stores only (never browser env vars), redeploy Edge Functions, run `npm run check:prod-bundle`.
- **AI provider key (M1b+)**: Rotate in vendor console, update Edge Function secret, verify generation smoke test.
- **Session compromise**: Trigger global token revocation in Auth admin panel; force affected users to sign in again.

## 4. Reset Staff MFA
1. Verify staff member's identity through an out-of-band school procedure (phone/in-person with principal/IT owner).
2. As `super_admin`, unenroll the existing TOTP factor in Supabase Auth and issue a fresh MFA enrollment challenge.
3. Record the reset event in the audit trail (opaque user IDs only).

## 5. Student Data Export or Erasure Request
1. Confirm requester identity and authority (verified guardian or authorized school official).
2. Export: sign in as school `super_admin` → Admin Roster → **Export** (JSON or CSV; formula-injection protected).
3. Erase: use **Delete** (cascades user, profile, progress, awards, uploads, consent records). An opaque audit log entry (`STUDENT_DELETED_CASCADE`) remains without personal details.
4. For live Supabase Storage, confirm orphaned object blobs under `<school_id>/` are deleted by the `student-lifecycle` Edge Function.

## 6. Suspected Security Incident / Breach
1. **Contain**: Pause affected accounts or rotate compromised keys; use "Sign out everywhere" or revoke Supabase refresh tokens.
2. **Preserve**: Export the school's append-only audit log for the incident window. Do not alter logs.
3. **Assess**: Determine affected `school_id`, opaque user IDs, data categories, and timeframe.
4. **Notify**: Follow your jurisdiction's statutory breach notification clock (`IN-DPDP`, `US-COPPA-FERPA`, `EU-GDPR`) with legal counsel and school leadership.

## 7. Quarterly Staging Restore Drill
1. Restore the latest encrypted production database backup into an isolated `staging-restore` Supabase project.
2. Verify row counts across `schools`, `student_profiles`, `quest_progress`, and `audit_log`.
3. Re-run `supabase/tests/rls_verification.sql` and test one student login + one admin MFA login.
4. Record RTO (time to restore) and RPO (data age) in the IT operations log, then destroy the temporary restore project.
