# STARK 2K89 — Compliance Readiness Checklist

> **Status: Engineering Readiness Guide — NOT Legal Advice.**  
> All policy notices, consent forms, and data-processing terms must be reviewed and approved by qualified legal counsel before onboarding real students.

## Jurisdiction Profiles (Configured via `School.complianceProfile`)

### 1. India — DPDP Act 2023 (`IN-DPDP`)
- [ ] Verify verifiable parental / guardian consent workflow prior to activating any student account under 18 (`consentStatus` defaults to `pending`; login is blocked until `granted`).
- [ ] Publish final plain-language Privacy Notice and Grievance Officer / DPO contact details (replace `REVIEW WITH LEGAL BEFORE USE` draft).
- [ ] Select India data-residency Supabase region (`ap-south-1`, Mumbai).
- [ ] Disable behavioural monitoring, ads, and cross-student tracking (already disabled in architecture).
- [ ] Confirm automated retention purge schedule (`settings.retentionDaysInactive`) matches school policy.
- [ ] Execute Data Processing Agreements (DPAs) with hosting and AI vendors confirming zero training on student data.

### 2. United States — COPPA & FERPA (`US-COPPA-FERPA`)
- [ ] Confirm whether school operates under the school-official exception or collects direct verifiable parental consent.
- [ ] Restrict directory information disclosure; student roll numbers, names, and progress remain strictly private per student + assigned teacher + school super-admin.
- [ ] Ensure parent/guardian inspection, export, and deletion requests are served through `super_admin` rights tooling (`/api/admin/students/:id/export` and `DELETE /api/admin/students/:id`).
- [ ] Select US Supabase region (`us-east-1` or `us-west-2`).
- [ ] Confirm AI vendor zero-data-retention / no-training contract and FERPA-aligned DPA.

### 3. European Union / UK — GDPR & AADC (`EU-GDPR`)
- [ ] Complete Data Protection Impact Assessment (DPIA) for educational AI features before launch.
- [ ] Verify lawful basis (public task / legitimate interest / explicit consent per member state digital age of consent).
- [ ] Select EU Supabase region (`eu-central-1` or `eu-west-1`).
- [ ] Keep telemetry/analytics opt-in and off by default (`analyticsOptIn: false`).
- [ ] Test Subject Access Request (JSON/CSV export) and Right to Erasure (cascading hard delete).

### 4. Generic School Profile (`GENERIC-CHILD`)
- [ ] Minimum data collection: name, class, section, roll number, opaque user ID, learning progress. No student email, phone, photo, or location required.
- [ ] No ads, no social feeds, no public leaderboards, no third-party CDNs or analytics beacons.
- [ ] Staff MFA (TOTP) mandatory on all staff accounts.

## Data Residency & Vendor Controls
- **Database & Storage**: Provisioned in the school's selected Supabase region (one project per environment: `dev`, `staging`, `prod`).
- **AI Generation (M1b+)**: Server-side Edge Function / API proxy only. Strip student identifiers (PII firewall) before sending pasted educational text. Configure vendor APIs with zero training and no prompt retention where offered.
- **Zero External Browser Assets**: Fonts, icons, and WebGL textures are bundled or generated locally; `index.html` makes zero third-party CDN requests.
