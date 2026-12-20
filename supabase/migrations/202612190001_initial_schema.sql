-- STARK 2K89 — Versioned Schema Migration 0001 (Forward)
-- Multi-tenant school schema with strict school_id scoping on every table.
-- Target: Supabase Postgres 15+

create extension if not exists "pgcrypto";

do $$ begin
  create type public.user_role as enum ('super_admin', 'teacher', 'student');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.compliance_profile as enum ('IN-DPDP', 'US-COPPA-FERPA', 'EU-GDPR', 'GENERIC-CHILD');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.consent_status as enum ('pending', 'granted', 'withdrawn');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.topic_source as enum ('admin', 'student-upload');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.topic_visibility as enum ('class', 'private');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.topic_status as enum ('draft', 'review', 'published');
exception when duplicate_object then null; end $$;

create table if not exists public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  region text not null,
  compliance_profile public.compliance_profile not null default 'GENERIC-CHILD',
  settings jsonb not null default '{"aiEnabled": true, "uploadsEnabled": true, "monthlyAiBudgetUsd": 50}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.staff_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  role public.user_role not null check (role in ('super_admin', 'teacher')),
  name text not null,
  assigned_classes text[] not null default '{}',
  mfa_enrolled boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.student_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  username text not null,
  name text not null,
  class_name text not null,
  section text not null,
  roll_number text not null,
  avatar_seed text not null default 'default',
  must_change_password boolean not null default true,
  consent_status public.consent_status not null default 'pending',
  active boolean not null default false,
  accepted_policy_version text,
  created_at timestamptz not null default now(),
  unique (school_id, username),
  unique (school_id, class_name, section, roll_number)
);

create table if not exists public.consent_records (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null references public.student_profiles(user_id) on delete cascade,
  guardian_reference text not null,
  policy_version text not null,
  granted_at timestamptz,
  withdrawn_at timestamptz,
  recorded_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.branches (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  name text not null,
  slug text not null,
  icon text not null default 'leaf',
  display_order integer not null default 0,
  unique (school_id, slug)
);

create table if not exists public.topics (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  title text not null,
  source_type public.topic_source not null default 'admin',
  owner_id uuid not null references auth.users(id),
  visibility public.topic_visibility not null default 'private',
  target_classes text[] not null default '{}',
  status public.topic_status not null default 'draft',
  created_at timestamptz not null default now()
);

create table if not exists public.decorations (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  topic_id uuid not null references public.topics(id) on delete cascade,
  name text not null,
  descriptor text not null,
  rarity text not null default 'standard',
  procedural_spec jsonb not null
);

create table if not exists public.quests (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  topic_id uuid not null references public.topics(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  version integer not null default 1,
  title text not null,
  locale text not null default 'en',
  concepts jsonb not null,
  questions jsonb not null,
  theme_tags text[] not null default array['island'],
  primary_theme text not null default 'island',
  keys_required integer not null check (keys_required >= 1 and keys_required <= 10),
  decoration_id uuid references public.decorations(id),
  created_at timestamptz not null default now(),
  unique (topic_id, version)
);

create table if not exists public.quest_progress (
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null references public.student_profiles(user_id) on delete cascade,
  quest_id uuid not null references public.quests(id) on delete cascade,
  quest_version integer not null default 1,
  keys_earned integer not null default 0,
  answered_correctly jsonb not null default '[]'::jsonb,
  attempts jsonb not null default '[]'::jsonb,
  completed_at timestamptz,
  decoration_awarded boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (student_id, quest_id, quest_version)
);

create table if not exists public.awards (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null references public.student_profiles(user_id) on delete cascade,
  decoration_id uuid not null references public.decorations(id) on delete restrict,
  topic_id uuid not null references public.topics(id) on delete cascade,
  earned_at timestamptz not null default now(),
  unique (student_id, decoration_id)
);

create table if not exists public.uploads (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('pdf', 'image')),
  object_path text not null unique,
  sha256_hash text not null,
  status text not null check (status in ('pending_scan', 'quarantined', 'pending_moderation', 'extracted', 'rejected')),
  extracted_text text,
  branch_id uuid references public.branches(id),
  created_at timestamptz not null default now()
);

-- Append-only audit log (no PII beyond opaque user UUIDs)
create table if not exists public.audit_log (
  id bigserial primary key,
  school_id uuid not null references public.schools(id) on delete cascade,
  actor_id uuid,
  actor_role public.user_role,
  event_type text not null,
  target_type text,
  target_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace function public.prevent_audit_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'audit_log is append-only';
end;
$$;

drop trigger if exists trg_audit_no_update on public.audit_log;
create trigger trg_audit_no_update
  before update or delete on public.audit_log
  for each row execute function public.prevent_audit_mutation();

create table if not exists public.support_reports (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  reporter_id uuid references auth.users(id) on delete set null,
  category text not null,
  summary text not null check (char_length(summary) <= 500),
  status text not null default 'open' check (status in ('open', 'reviewed', 'closed')),
  created_at timestamptz not null default now()
);
