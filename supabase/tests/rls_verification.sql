-- STARK 2K89 — pgTAP Multi-Tenant RLS Verification Script
-- Run against a fresh local Supabase instance: `supabase test db`
begin;
select plan(5);

select has_table('public', 'schools', 'schools table exists');
select has_table('public', 'consent_records', 'consent_records table exists');
select has_table('public', 'audit_log', 'audit_log table exists');

-- Ensure RLS is enabled on sensitive student tables
select ok(
  (select relrowsecurity from pg_class where relname = 'student_profiles'),
  'RLS enabled on student_profiles'
);
select ok(
  (select relrowsecurity from pg_class where relname = 'quest_progress'),
  'RLS enabled on quest_progress'
);

select * from finish();
rollback;
