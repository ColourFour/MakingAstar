-- MakingAstar: Migration 007 — Learner Profile v1 Sync, Gap-Aware Routing & Test Exclusions
-- Adds:
--   1. profiles.tutor_note (anonymized diagnostic summary, zero PII)
--   2. mastery supervised (teacher-owned, 0-5) & unsupervised (tutor-writable, 0-5), target_difficulty, weak_subskills
--   3. reserved_test_stems (global hard block for upcoming tests — admin/service_role ONLY so students cannot peek)
--   4. student_seen_stems (per-student completed stems from classwork/HW/tutor)

-- 1. Diagnostic tutor note on profiles
alter table public.profiles
  add column if not exists tutor_note text not null default '';

-- 2. Dual supervised / unsupervised (0-5) + difficulty target + weak subskills on mastery
alter table public.mastery
  add column if not exists supervised_score numeric(4,2)
    check (supervised_score is null or (supervised_score >= 0 and supervised_score <= 5)),
  add column if not exists supervised_evidence_count integer not null default 0
    check (supervised_evidence_count >= 0),
  add column if not exists supervised_last_assessed date,
  add column if not exists unsupervised_score numeric(4,2)
    check (unsupervised_score is null or (unsupervised_score >= 0 and unsupervised_score <= 5)),
  add column if not exists unsupervised_evidence_count integer not null default 0
    check (unsupervised_evidence_count >= 0),
  add column if not exists unsupervised_last_assessed date,
  add column if not exists target_difficulty smallint
    check (target_difficulty is null or target_difficulty between 1 and 5),
  add column if not exists weak_subskills text[] not null default '{}';

-- 3. Global reserved test stems (hard block — admin/service_role only, 0 rows for students)
create table if not exists public.reserved_test_stems (
  stem_id text primary key check (length(stem_id) between 2 and 140),
  reason text not null default 'reserved_test',
  added_at timestamptz not null default now()
);

alter table public.reserved_test_stems enable row level security;
revoke all on public.reserved_test_stems from anon;
grant select, insert, update, delete on public.reserved_test_stems to authenticated;

drop policy if exists reserved_test_stems_admin_select on public.reserved_test_stems;
drop policy if exists reserved_test_stems_admin_insert on public.reserved_test_stems;
drop policy if exists reserved_test_stems_admin_update on public.reserved_test_stems;
drop policy if exists reserved_test_stems_admin_delete on public.reserved_test_stems;

create policy reserved_test_stems_admin_select on public.reserved_test_stems
  for select to authenticated
  using ((select public.is_admin()));

create policy reserved_test_stems_admin_insert on public.reserved_test_stems
  for insert to authenticated
  with check ((select public.is_admin()));

create policy reserved_test_stems_admin_update on public.reserved_test_stems
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy reserved_test_stems_admin_delete on public.reserved_test_stems
  for delete to authenticated
  using ((select public.is_admin()));

-- 4. Per-student seen stems (students SELECT own rows only; admin full access; Edge Function writes via service_role)
create table if not exists public.student_seen_stems (
  user_id uuid not null references public.profiles(id) on delete cascade,
  stem_id text not null check (length(stem_id) between 2 and 140),
  source text not null default 'profile_import' check (source in ('profile_import', 'tutor')),
  seen_at timestamptz not null default now(),
  primary key (user_id, stem_id)
);

create index if not exists student_seen_stems_user_seen_idx
  on public.student_seen_stems (user_id, seen_at desc);

alter table public.student_seen_stems enable row level security;
revoke all on public.student_seen_stems from anon;
grant select, insert, update, delete on public.student_seen_stems to authenticated;

drop policy if exists student_seen_stems_select on public.student_seen_stems;
drop policy if exists student_seen_stems_admin_insert on public.student_seen_stems;
drop policy if exists student_seen_stems_admin_update on public.student_seen_stems;
drop policy if exists student_seen_stems_admin_delete on public.student_seen_stems;

create policy student_seen_stems_select on public.student_seen_stems
  for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));

create policy student_seen_stems_admin_insert on public.student_seen_stems
  for insert to authenticated
  with check ((select public.is_admin()));

create policy student_seen_stems_admin_update on public.student_seen_stems
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy student_seen_stems_admin_delete on public.student_seen_stems
  for delete to authenticated
  using ((select public.is_admin()));
