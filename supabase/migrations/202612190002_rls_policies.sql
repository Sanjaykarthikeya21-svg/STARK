-- STARK 2K89 — Versioned Migration 0002: Strict Multi-Tenant Row-Level Security (Forward)
-- Every policy is scoped by school_id and enforces least privilege.

create or replace function public.current_school_id()
returns uuid language sql stable security definer set search_path = public as $$
  select coalesce(
    (select school_id from public.staff_profiles where user_id = auth.uid()),
    (select school_id from public.student_profiles where user_id = auth.uid())
  );
$$;

create or replace function public.current_user_role()
returns public.user_role language sql stable security definer set search_path = public as $$
  select coalesce(
    (select role from public.staff_profiles where user_id = auth.uid()),
    (select 'student'::public.user_role from public.student_profiles where user_id = auth.uid())
  );
$$;

create or replace function public.teacher_can_access_class(p_class text, p_section text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.staff_profiles s
    where s.user_id = auth.uid()
      and s.school_id = public.current_school_id()
      and (
        s.role = 'super_admin'
        or (s.role = 'teacher' and upper(p_class || '-' || p_section) = any(s.assigned_classes))
      )
  );
$$;

-- Enable RLS on every table
alter table public.schools enable row level security;
alter table public.staff_profiles enable row level security;
alter table public.student_profiles enable row level security;
alter table public.consent_records enable row level security;
alter table public.branches enable row level security;
alter table public.topics enable row level security;
alter table public.decorations enable row level security;
alter table public.quests enable row level security;
alter table public.quest_progress enable row level security;
alter table public.awards enable row level security;
alter table public.uploads enable row level security;
alter table public.audit_log enable row level security;
alter table public.support_reports enable row level security;

-- Schools: users see only their own school; only super_admin can update settings
create policy schools_select on public.schools
  for select using (id = public.current_school_id());
create policy schools_update_super_admin on public.schools
  for update using (id = public.current_school_id() and public.current_user_role() = 'super_admin');

-- Staff profiles: school-scoped; role/school changes super_admin only
create policy staff_select on public.staff_profiles
  for select using (school_id = public.current_school_id());
create policy staff_manage_super_admin on public.staff_profiles
  for all using (school_id = public.current_school_id() and public.current_user_role() = 'super_admin');

-- Student profiles: self OR same-school super_admin OR assigned teacher
create policy student_profiles_select on public.student_profiles
  for select using (
    school_id = public.current_school_id()
    and (
      user_id = auth.uid()
      or public.teacher_can_access_class(class_name, section)
    )
  );

-- Consent records: super_admin & assigned teachers only (read); super_admin mutates
create policy consent_select on public.consent_records
  for select using (
    school_id = public.current_school_id()
    and (
      public.current_user_role() = 'super_admin'
      or exists (
        select 1 from public.student_profiles sp
        where sp.user_id = consent_records.student_id
          and public.teacher_can_access_class(sp.class_name, sp.section)
      )
    )
  );
create policy consent_manage_super_admin on public.consent_records
  for all using (
    school_id = public.current_school_id()
    and public.current_user_role() = 'super_admin'
  );

-- Branches: readable inside school; managed by staff
create policy branches_select on public.branches
  for select using (school_id = public.current_school_id());
create policy branches_manage_staff on public.branches
  for all using (
    school_id = public.current_school_id()
    and public.current_user_role() in ('super_admin', 'teacher')
  );

-- Topics & Quests: staff see school topics; students see own OR published class topics matching class
create policy topics_select on public.topics
  for select using (
    school_id = public.current_school_id()
    and (
      public.current_user_role() in ('super_admin', 'teacher')
      or owner_id = auth.uid()
      or (
        status = 'published'
        and visibility = 'class'
        and exists (
          select 1 from public.student_profiles sp
          where sp.user_id = auth.uid()
            and sp.active = true
            and sp.consent_status = 'granted'
            and ('ALL' = any(target_classes) or sp.class_name = any(target_classes))
        )
      )
    )
  );

create policy quests_select on public.quests
  for select using (
    school_id = public.current_school_id()
    and exists (
      select 1 from public.topics t where t.id = topic_id
    )
  );

-- Quest Progress: student owns own rows; staff see assigned classes; admins never write progress
create policy progress_select on public.quest_progress
  for select using (
    school_id = public.current_school_id()
    and (
      student_id = auth.uid()
      or exists (
        select 1 from public.student_profiles sp
        where sp.user_id = quest_progress.student_id
          and public.teacher_can_access_class(sp.class_name, sp.section)
      )
    )
  );
create policy progress_write_student on public.quest_progress
  for insert with check (
    school_id = public.current_school_id()
    and student_id = auth.uid()
    and public.current_user_role() = 'student'
  );
create policy progress_update_student on public.quest_progress
  for update using (
    school_id = public.current_school_id()
    and student_id = auth.uid()
    and public.current_user_role() = 'student'
  );

-- Awards: student owns own; staff can read assigned classes
create policy awards_select on public.awards
  for select using (
    school_id = public.current_school_id()
    and (
      student_id = auth.uid()
      or exists (
        select 1 from public.student_profiles sp
        where sp.user_id = awards.student_id
          and public.teacher_can_access_class(sp.class_name, sp.section)
      )
    )
  );

-- Uploads: owner or same-school staff (moderation queue)
create policy uploads_select on public.uploads
  for select using (
    school_id = public.current_school_id()
    and (
      owner_id = auth.uid()
      or public.current_user_role() = 'super_admin'
      or exists (
        select 1 from public.student_profiles sp
        where sp.user_id = uploads.owner_id
          and public.teacher_can_access_class(sp.class_name, sp.section)
      )
    )
  );
create policy uploads_insert_owner on public.uploads
  for insert with check (
    school_id = public.current_school_id()
    and owner_id = auth.uid()
  );

-- Audit log: super_admin read only; inserts performed by edge functions (service role)
create policy audit_select_super_admin on public.audit_log
  for select using (
    school_id = public.current_school_id()
    and public.current_user_role() = 'super_admin'
  );

-- Support reports: creator can read own; staff can review school reports
create policy support_select on public.support_reports
  for select using (
    school_id = public.current_school_id()
    and (reporter_id = auth.uid() or public.current_user_role() in ('super_admin', 'teacher'))
  );
create policy support_insert on public.support_reports
  for insert with check (school_id = public.current_school_id() and reporter_id = auth.uid());
