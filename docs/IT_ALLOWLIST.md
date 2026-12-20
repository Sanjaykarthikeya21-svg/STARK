# STARK 2K89 — School IT & Firewall Allow-List

Designed for managed school Chromebooks, locked-down Windows/macOS labs, and strict content filters.

## Required Outbound Domains (HTTPS Port 443)
| Hostname | Purpose | Notes |
| --- | --- | --- |
| `<your-app-domain>` | Web application shell, JS/CSS bundles, and API proxy | First-party origin only. |
| `<your-project-ref>.supabase.co` | Authentication, Postgres RLS API, private Storage, Edge Functions | Region-pinned per school compliance profile. |

## Domains NOT Required (Zero Third-Party CDNs)
- Google Fonts (`fonts.googleapis.com`, `fonts.gstatic.com`) — **not used**. System sans/serif/mono stacks are configured locally.
- Third-party analytics, ads, or crash beacons — **not used**.
- Social OAuth/embed widgets — **not used** unless the school explicitly enables Google Workspace or Microsoft SSO.

## Browser & Hardware Requirements
- **Browser**: Current Chrome / Chromebook OS (120+), Edge (120+), Firefox (121+), or Safari (17+) with **WebGL 2** enabled.
- **Software fallback**: On integrated GPUs without hardware acceleration, the scene automatically drops to a lighter quality tier; core learning flows remain accessible by keyboard.
- **Storage / Shared Devices**: Checking **"This is a shared computer"** on login prevents saving sessions across refreshes and lowers the idle timeout to **5 minutes**.
- **PDF Uploads (M1e)**: Browser reads files locally via file picker; no Flash, Java, or browser extensions required.

## Recommended Content Security Policy Headers
Production responses emit strict headers (see `server/security.ts`):
- `default-src 'self'`
- `script-src 'self'` (strict in production)
- `connect-src 'self'` (extend with `https://<your-project-ref>.supabase.co` when hosted separately)
- `frame-ancestors 'none'` (anti-clickjacking)
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: no-referrer`
- `Strict-Transport-Security: max-age=31536000; includeSubDomains` (production only)
