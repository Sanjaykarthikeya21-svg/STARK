# STARK 2K89 — Threat Model (STRIDE Summary)

Scope: Browser SPA (React + R3F), Express/Supabase Edge API, Postgres with RLS, and local-dev sandbox adapter.

## Assets to Protect
1. Student identity and classroom roster data (`name`, `class`, `section`, `roll_number`).
2. Learning progress, uploaded study passages, and reward decorations.
3. Staff credentials, TOTP MFA secrets, and server-side service keys.
4. Tenant boundary (`school_id`) and append-only security audit trail.

## STRIDE Analysis

| Category | Threat | Control in Codebase | Residual Risk / Follow-Up |
| --- | --- | --- | --- |
| **Spoofing** | Student attempts staff portal sign-in (or vice versa), or brute-force password guessing. | Separate `/login/student` and `/login/admin` endpoints; neutral `Check your details and try again` error; salted `scrypt` (server) / `PBKDF2` (client) hashes; timing-equalized dummy check; exponential backoff rate limiting; mandatory RFC 6238 TOTP MFA for all staff. | Live Supabase Auth CAPTCHA/bot protection recommended in prod. |
| **Tampering** | Client sends forged `school_id`, `role`, or `quest_progress` award claims; CSV formula injection on export. | Every server handler derives `actor` from verified session token (never request body); Postgres RLS enforces `school_id` + `assigned_classes` in `supabase/migrations/`; `escapeCsvExportCell` prefixes `= + - @ \t \r` with `'`. | Verify deployed Edge Function JWT verification and pgTAP suite against live Supabase. |
| **Repudiation** | Disputed student deletion, consent update, or mass roster import. | Append-only `audit_log` records `actorId`, `actorRole`, `eventType`, opaque `targetId`, timestamp, and minimal metadata; readable strictly by `super_admin` in the same school. | Mirror audit exports to immutable cold storage in prod. |
| **Information Disclosure** | Cross-school read, classmate snooping, teacher viewing unassigned section, secret leaked in bundle, third-party CDN tracking. | RLS + `server/accessControl.ts` scope every read by `school_id` and `assigned_classes`; `scripts/production-build-guard.ts` fails CI if `service_role`, demo credentials, or TOTP secrets appear in `dist/`; Google Fonts removed; strict CSP with `frame-ancestors 'none'`. | Run independent pen-test and `gitleaks` in CI before launch. |
| **Denial of Service** | Oversized JSON/CSV imports or login floods; GPU crash on low-end Chromebooks. | `express.json({ limit: '1mb' })`, CSV size cap (`100_000` chars), per-IP+account rate limiting with `Retry-After`; adaptive quality tiers (`low`/`medium`/`high`) for 3D scene. | Add edge-layer WAF rate limits and M1b AI per-school monthly budget caps. |
| **Elevation of Privilege** | Student accesses `/admin` routes, bypasses forced password change, or reuses stolen session on shared device. | `requireStaff`, `requireSuperAdmin`, and `requirePasswordCurrent` (`403 PASSWORD_CHANGE_REQUIRED`) enforced server-side; `sharedComputer` mode enforces 5-min idle timeout and never persists tokens; `logout-everywhere` revokes all active sessions. | Rotate signing keys and test session revocation in staging before pilot. |
