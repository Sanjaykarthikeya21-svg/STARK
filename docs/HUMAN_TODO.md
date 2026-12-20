# STARK 2K89 — Human & School Launch TODO

These tasks require real people, contracts, or external accounts and cannot be completed automatically by code alone.

- [ ] **Legal Review of Notices**: Have qualified counsel review and finalize the Privacy Notice and Acceptable Use Policy (`src/components/PolicyNoticeModal.tsx`), removing the `REVIEW WITH LEGAL BEFORE USE` banner once approved.
- [ ] **Signed DPAs**: Execute Data Processing Agreements with your hosting/Supabase provider and any AI provider (confirming zero retention / no training on student content).
- [ ] **DPO / Grievance Officer Contact**: Appoint and publish the contact email/address for guardian rights requests and incident reporting.
- [ ] **Provision Supabase Projects**: Create separate `dev`, `staging`, and `prod` projects in the required compliance region (`ap-south-1`, `us-east-1`, or `eu-central-1`), store secrets in CI only, and run `supabase/migrations/` + `supabase/tests/rls_verification.sql`.
- [ ] **Guardian Consent Collection**: Gather verifiable parent/guardian consent forms before switching student accounts from `pending` to `granted`.
- [ ] **Staff MFA Enrollment**: Enroll every `super_admin` and `teacher` account in an authenticator app (TOTP) before opening the school pilot.
- [ ] **Independent Penetration Test**: Commission a third-party security review covering auth, RLS isolation, CSV import/export, and M1b–M1e upload/AI pipelines prior to school-wide rollout.
- [ ] **Teacher Onboarding & Incident Drill**: Train assigned teachers on class-scoped rosters, shared-device sign-out, and reporting suspicious activity.
- [ ] **Staged Pilot**: Start with 1–2 classes before expanding school-wide; verify performance on the oldest school Chromebooks.
