-- MakingAstar: CAIE 9709 (P1 & P3) AI Tutor
-- Migration 001: Initial schema, strict RLS, strike decay helpers, and 25 RMB budget cap

-- ============================================================================
-- 1. Enums
-- ============================================================================

create type public.paper_code as enum ('P1', 'P3');

create type public.learner_error_type as enum (
  'concept_gap',
  'method_choice',
  'algebra_slip',
  'missing_condition',
  'incomplete_proof',
  'rounding_or_form'
);

create type public.session_stage as enum (
  'diagnose',
  'attempt',
  'hint_1',
  'hint_2',
  'hint_3',
  'teach',
  'summary',
  'completed'
);

create type public.turn_verdict as enum (
  'correct',
  'partial',
  'incorrect',
  'clarification',
  'low_effort',
  'off_topic',
  'basic_misdirect',
  'manipulation',
  'system'
);

-- ============================================================================
-- 2. Shared Utility Trigger
-- ============================================================================

create or replace function public.tutor_set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ============================================================================
-- 3. Core 9 Tutor Tables
-- ============================================================================

-- 3.1 Profiles (student accounts pre-created by teacher; single admin role)
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (length(username) between 2 and 48),
  display_label text not null check (length(display_label) between 1 and 80),
  course text not null default 'P1' check (course in ('P1', 'P3', 'BOTH')),
  role text not null default 'student' check (role in ('student', 'admin')),
  onboarding_completed boolean not null default false,
  strike_count smallint not null default 0 check (strike_count >= 0),
  last_strike_at timestamptz,
  cooldown_until timestamptz,
  is_locked boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.tutor_set_updated_at();

-- Helper: admin check for RLS policies (never relies on user_metadata)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'admin'
  );
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated, service_role;

-- Helper: 1-strike-per-day decay calculation (pure function, safe for queries & Edge Functions)
create or replace function public.effective_strike_count(
  p_strike_count smallint,
  p_last_strike_at timestamptz,
  p_at timestamptz default now()
)
returns smallint
language sql
immutable
security invoker
set search_path = ''
as $$
  select case
    when p_strike_count <= 0 or p_last_strike_at is null then 0::smallint
    else greatest(
      0,
      p_strike_count::integer - greatest(0, floor(extract(epoch from (p_at - p_last_strike_at)) / 86400.0)::integer)
    )::smallint
  end;
$$;

revoke all on function public.effective_strike_count(smallint, timestamptz, timestamptz) from public, anon;
grant execute on function public.effective_strike_count(smallint, timestamptz, timestamptz) to authenticated, service_role;

-- 3.2 Topics (CAIE 9709 P1 & P3 syllabus / topic-paper taxonomy)
create table public.topics (
  id text primary key check (length(id) between 2 and 64),
  paper public.paper_code not null,
  code text not null check (length(code) between 1 and 24),
  name text not null check (length(name) between 1 and 120),
  sort_order smallint not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (paper, code)
);

create index topics_paper_sort_idx on public.topics (paper, sort_order) where active;

-- 3.3 Question Stems (shared prompt, paper, provenance, PNG crop & diagram URLs)
create table public.question_stems (
  id text primary key check (length(id) between 2 and 120),
  paper public.paper_code not null,
  source_ref text not null check (length(source_ref) between 1 and 120),
  exam_year smallint check (exam_year is null or exam_year between 2000 and 2100),
  session_code text,
  paper_variant text,
  question_number text,
  prompt_text text not null default '',
  question_image_url text,
  diagram_url text,
  total_marks smallint not null default 0 check (total_marks >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index question_stems_paper_active_idx on public.question_stems (paper) where active;

create trigger question_stems_set_updated_at
  before update on public.question_stems
  for each row execute function public.tutor_set_updated_at();

-- 3.4 Question Parts (linked to stem, own topic, difficulty 1-5, marks, dependency)
create table public.question_parts (
  id text primary key check (length(id) between 2 and 140),
  stem_id text not null references public.question_stems(id) on delete cascade,
  part_label text not null check (length(part_label) between 1 and 24),
  part_order smallint not null check (part_order >= 1),
  topic_id text not null references public.topics(id) on delete restrict,
  prompt_text text not null default '',
  part_image_url text,
  difficulty smallint not null default 3 check (difficulty between 1 and 5),
  marks smallint not null check (marks >= 1),
  depends_on_part_id text references public.question_parts(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (stem_id, part_order)
);

create index question_parts_stem_id_idx on public.question_parts (stem_id, part_order);
create index question_parts_topic_id_idx on public.question_parts (topic_id, difficulty);
create index question_parts_depends_on_idx on public.question_parts (depends_on_part_id) where depends_on_part_id is not null;

-- 3.5 Question Part Secrets (LOCKED to admin & service_role only)
create table public.question_part_secrets (
  part_id text primary key references public.question_parts(id) on delete cascade,
  mark_scheme jsonb not null default '[]'::jsonb check (jsonb_typeof(mark_scheme) = 'array'),
  final_answer text not null,
  worked_solution text not null,
  forbidden_tokens text[] not null default '{}',
  mark_scheme_image_url text,
  updated_at timestamptz not null default now()
);

create trigger question_part_secrets_set_updated_at
  before update on public.question_part_secrets
  for each row execute function public.tutor_set_updated_at();

-- 3.6 Sessions (recorded tutor conversations & deterministic state machine)
create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null default 'New Session' check (length(title) between 1 and 120),
  paper public.paper_code not null default 'P1',
  session_number integer not null default 1 check (session_number >= 1),
  is_diagnostic boolean not null default false,
  stage public.session_stage not null default 'attempt',
  current_stem_id text references public.question_stems(id) on delete set null,
  current_part_id text references public.question_parts(id) on delete set null,
  hint_level smallint not null default 0 check (hint_level between 0 and 3),
  attempts_on_part smallint not null default 0 check (attempts_on_part >= 0),
  prior_part_context jsonb not null default '[]'::jsonb check (jsonb_typeof(prior_part_context) = 'array'),
  state_summary text not null default '',
  summary_markdown text,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  updated_at timestamptz not null default now()
);

create index sessions_user_updated_idx on public.sessions (user_id, updated_at desc);
create index sessions_current_stem_idx on public.sessions (current_stem_id) where current_stem_id is not null;
create index sessions_current_part_idx on public.sessions (current_part_id) where current_part_id is not null;

create trigger sessions_set_updated_at
  before update on public.sessions
  for each row execute function public.tutor_set_updated_at();

-- 3.7 Turns (per-message log, grading verdict, misuse flags, token usage)
create table public.turns (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  turn_index integer not null check (turn_index >= 1),
  stem_id text references public.question_stems(id) on delete set null,
  part_id text references public.question_parts(id) on delete set null,
  stage_before public.session_stage not null,
  stage_after public.session_stage not null,
  student_message text not null,
  tutor_reply text not null,
  verdict public.turn_verdict not null,
  awarded_marks smallint not null default 0 check (awarded_marks >= 0),
  max_marks smallint not null default 0 check (max_marks >= 0),
  marks_breakdown jsonb not null default '[]'::jsonb check (jsonb_typeof(marks_breakdown) = 'array'),
  error_type public.learner_error_type,
  hint_level_given smallint not null default 0 check (hint_level_given between 0 and 3),
  is_flagged boolean not null default false,
  flag_reason text,
  leak_detected boolean not null default false,
  prompt_tokens integer not null default 0 check (prompt_tokens >= 0),
  completion_tokens integer not null default 0 check (completion_tokens >= 0),
  cost_micro_rmb bigint not null default 0 check (cost_micro_rmb >= 0),
  created_at timestamptz not null default now(),
  unique (session_id, turn_index)
);

create index turns_session_index_idx on public.turns (session_id, turn_index);
create index turns_user_created_idx on public.turns (user_id, created_at desc);
create index turns_stem_idx on public.turns (stem_id) where stem_id is not null;
create index turns_part_idx on public.turns (part_id) where part_id is not null;
create index turns_flagged_created_idx on public.turns (created_at desc) where is_flagged;

-- 3.8 Mastery (diagnostic learner profile per student/topic)
create table public.mastery (
  user_id uuid not null references public.profiles(id) on delete cascade,
  topic_id text not null references public.topics(id) on delete cascade,
  score numeric(4,2) not null default 5.00 check (score >= 0 and score <= 10),
  self_rating smallint check (self_rating is null or self_rating between 0 and 10),
  unaided_correct integer not null default 0 check (unaided_correct >= 0),
  total_attempts integer not null default 0 check (total_attempts >= 0),
  total_hints integer not null default 0 check (total_hints >= 0),
  transfer_success integer not null default 0 check (transfer_success >= 0),
  transfer_attempts integer not null default 0 check (transfer_attempts >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, topic_id)
);

create index mastery_topic_id_idx on public.mastery (topic_id);

create trigger mastery_set_updated_at
  before update on public.mastery
  for each row execute function public.tutor_set_updated_at();

-- 3.9 Learner Error Stats (recurring error taxonomy per student/topic)
create table public.learner_error_stats (
  user_id uuid not null references public.profiles(id) on delete cascade,
  topic_id text not null references public.topics(id) on delete cascade,
  error_type public.learner_error_type not null,
  occurrences integer not null default 0 check (occurrences >= 0),
  last_seen_at timestamptz not null default now(),
  primary key (user_id, topic_id, error_type)
);

create index learner_error_stats_topic_id_idx on public.learner_error_stats (topic_id);
create index learner_error_stats_user_top_idx on public.learner_error_stats (user_id, topic_id, occurrences desc);

-- ============================================================================
-- 4. Global DeepSeek Spend Cap (Default 25.00 RMB, editable by admin)
-- ============================================================================

-- 1 RMB = 1,000,000 micro-RMB (default cap: 25,000,000 = 25.00 RMB)
create table public.tutor_budget (
  id boolean primary key default true check (id),
  cap_micro_rmb bigint not null default 25000000 check (cap_micro_rmb >= 0),
  used_micro_rmb bigint not null default 0 check (used_micro_rmb >= 0),
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.tutor_budget (id, cap_micro_rmb, used_micro_rmb, enabled)
values (true, 25000000, 0, true)
on conflict (id) do nothing;

create trigger tutor_budget_set_updated_at
  before update on public.tutor_budget
  for each row execute function public.tutor_set_updated_at();

create table public.tutor_budget_calls (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  session_id uuid references public.sessions(id) on delete set null,
  reserved_micro_rmb bigint not null check (reserved_micro_rmb > 0),
  settled_micro_rmb bigint check (settled_micro_rmb is null or settled_micro_rmb >= 0),
  prompt_tokens integer check (prompt_tokens is null or prompt_tokens >= 0),
  completion_tokens integer check (completion_tokens is null or completion_tokens >= 0),
  created_at timestamptz not null default now(),
  settled_at timestamptz
);

create index tutor_budget_calls_user_created_idx on public.tutor_budget_calls (user_id, created_at desc);
create index tutor_budget_calls_session_idx on public.tutor_budget_calls (session_id) where session_id is not null;

-- Atomic budget reservation & settlement (service_role only)
create or replace function public.tutor_budget_reserve(
  p_user_id uuid,
  p_session_id uuid,
  p_reserve_micro_rmb bigint
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_call_id uuid;
begin
  if p_reserve_micro_rmb <= 0 then
    raise exception 'Reservation must be positive';
  end if;

  update public.tutor_budget
     set used_micro_rmb = used_micro_rmb + p_reserve_micro_rmb
   where id = true
     and enabled = true
     and used_micro_rmb + p_reserve_micro_rmb <= cap_micro_rmb;

  if not found then
    return null;
  end if;

  insert into public.tutor_budget_calls (user_id, session_id, reserved_micro_rmb)
  values (p_user_id, p_session_id, p_reserve_micro_rmb)
  returning id into v_call_id;

  return v_call_id;
end;
$$;

create or replace function public.tutor_budget_settle(
  p_call_id uuid,
  p_actual_micro_rmb bigint,
  p_prompt_tokens integer default 0,
  p_completion_tokens integer default 0
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_reserved bigint;
  v_delta bigint;
begin
  update public.tutor_budget_calls
     set settled_micro_rmb = greatest(0, p_actual_micro_rmb),
         prompt_tokens = greatest(0, coalesce(p_prompt_tokens, 0)),
         completion_tokens = greatest(0, coalesce(p_completion_tokens, 0)),
         settled_at = now()
   where id = p_call_id
     and settled_at is null
  returning reserved_micro_rmb into v_reserved;

  if not found then
    return;
  end if;

  v_delta := greatest(0, p_actual_micro_rmb) - v_reserved;

  update public.tutor_budget
     set used_micro_rmb = greatest(0, used_micro_rmb + v_delta)
   where id = true;
end;
$$;

revoke all on function public.tutor_budget_reserve(uuid, uuid, bigint) from public, anon, authenticated;
grant execute on function public.tutor_budget_reserve(uuid, uuid, bigint) to service_role;

revoke all on function public.tutor_budget_settle(uuid, bigint, integer, integer) from public, anon, authenticated;
grant execute on function public.tutor_budget_settle(uuid, bigint, integer, integer) to service_role;

-- ============================================================================
-- 5. Row-Level Security (RLS) & Explicit Privileges
-- ============================================================================

-- Enable RLS on all 11 tables
alter table public.profiles enable row level security;
alter table public.topics enable row level security;
alter table public.question_stems enable row level security;
alter table public.question_parts enable row level security;
alter table public.question_part_secrets enable row level security;
alter table public.sessions enable row level security;
alter table public.turns enable row level security;
alter table public.mastery enable row level security;
alter table public.learner_error_stats enable row level security;
alter table public.tutor_budget enable row level security;
alter table public.tutor_budget_calls enable row level security;

-- Revoke all access from anon across every tutor table
revoke all on
  public.profiles,
  public.topics,
  public.question_stems,
  public.question_parts,
  public.question_part_secrets,
  public.sessions,
  public.turns,
  public.mastery,
  public.learner_error_stats,
  public.tutor_budget,
  public.tutor_budget_calls
from anon;

-- Grant explicit baseline privileges to authenticated (all row access gated by RLS below)
-- Students get SELECT only via RLS; admin gets full CRUD via RLS; Edge Functions use service_role.
grant select, insert, update, delete on
  public.profiles,
  public.topics,
  public.question_stems,
  public.question_parts,
  public.question_part_secrets,
  public.sessions,
  public.turns,
  public.mastery,
  public.learner_error_stats,
  public.tutor_budget,
  public.tutor_budget_calls
to authenticated;

-- 5.1 profiles: students SELECT own row only; admin full access
create policy profiles_select on public.profiles
  for select to authenticated
  using ((select auth.uid()) = id or (select public.is_admin()));

create policy profiles_admin_insert on public.profiles
  for insert to authenticated
  with check ((select public.is_admin()));

create policy profiles_admin_update on public.profiles
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy profiles_admin_delete on public.profiles
  for delete to authenticated
  using ((select public.is_admin()));

-- 5.2 topics: authenticated SELECT active topics (admin sees all + writes)
create policy topics_select on public.topics
  for select to authenticated
  using (active or (select public.is_admin()));

create policy topics_admin_insert on public.topics
  for insert to authenticated
  with check ((select public.is_admin()));

create policy topics_admin_update on public.topics
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy topics_admin_delete on public.topics
  for delete to authenticated
  using ((select public.is_admin()));

-- 5.3 question_stems: authenticated SELECT active stems (admin sees all + writes)
create policy question_stems_select on public.question_stems
  for select to authenticated
  using (active or (select public.is_admin()));

create policy question_stems_admin_insert on public.question_stems
  for insert to authenticated
  with check ((select public.is_admin()));

create policy question_stems_admin_update on public.question_stems
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy question_stems_admin_delete on public.question_stems
  for delete to authenticated
  using ((select public.is_admin()));

-- 5.4 question_parts: authenticated SELECT parts of active stems (admin sees all + writes)
create policy question_parts_select on public.question_parts
  for select to authenticated
  using (
    (select public.is_admin())
    or exists (
      select 1
      from public.question_stems s
      where s.id = stem_id
        and s.active
    )
  );

create policy question_parts_admin_insert on public.question_parts
  for insert to authenticated
  with check ((select public.is_admin()));

create policy question_parts_admin_update on public.question_parts
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy question_parts_admin_delete on public.question_parts
  for delete to authenticated
  using ((select public.is_admin()));

-- 5.5 question_part_secrets: ADMIN / SERVICE_ROLE ONLY (0 rows for students)
create policy question_part_secrets_admin_select on public.question_part_secrets
  for select to authenticated
  using ((select public.is_admin()));

create policy question_part_secrets_admin_insert on public.question_part_secrets
  for insert to authenticated
  with check ((select public.is_admin()));

create policy question_part_secrets_admin_update on public.question_part_secrets
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy question_part_secrets_admin_delete on public.question_part_secrets
  for delete to authenticated
  using ((select public.is_admin()));

-- 5.6 sessions: students SELECT own rows only; admin full access
create policy sessions_select on public.sessions
  for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));

create policy sessions_admin_insert on public.sessions
  for insert to authenticated
  with check ((select public.is_admin()));

create policy sessions_admin_update on public.sessions
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy sessions_admin_delete on public.sessions
  for delete to authenticated
  using ((select public.is_admin()));

-- 5.7 turns: students SELECT own rows only; admin full access
create policy turns_select on public.turns
  for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));

create policy turns_admin_insert on public.turns
  for insert to authenticated
  with check ((select public.is_admin()));

create policy turns_admin_update on public.turns
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy turns_admin_delete on public.turns
  for delete to authenticated
  using ((select public.is_admin()));

-- 5.8 mastery: students SELECT own rows only; admin full access
create policy mastery_select on public.mastery
  for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));

create policy mastery_admin_insert on public.mastery
  for insert to authenticated
  with check ((select public.is_admin()));

create policy mastery_admin_update on public.mastery
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy mastery_admin_delete on public.mastery
  for delete to authenticated
  using ((select public.is_admin()));

-- 5.9 learner_error_stats: students SELECT own rows only; admin full access
create policy learner_error_stats_select on public.learner_error_stats
  for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));

create policy learner_error_stats_admin_insert on public.learner_error_stats
  for insert to authenticated
  with check ((select public.is_admin()));

create policy learner_error_stats_admin_update on public.learner_error_stats
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy learner_error_stats_admin_delete on public.learner_error_stats
  for delete to authenticated
  using ((select public.is_admin()));

-- 5.10 tutor_budget: ADMIN / SERVICE_ROLE ONLY
create policy tutor_budget_admin_select on public.tutor_budget
  for select to authenticated
  using ((select public.is_admin()));

create policy tutor_budget_admin_insert on public.tutor_budget
  for insert to authenticated
  with check ((select public.is_admin()));

create policy tutor_budget_admin_update on public.tutor_budget
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy tutor_budget_admin_delete on public.tutor_budget
  for delete to authenticated
  using ((select public.is_admin()));

-- 5.11 tutor_budget_calls: ADMIN / SERVICE_ROLE ONLY
create policy tutor_budget_calls_admin_select on public.tutor_budget_calls
  for select to authenticated
  using ((select public.is_admin()));

create policy tutor_budget_calls_admin_insert on public.tutor_budget_calls
  for insert to authenticated
  with check ((select public.is_admin()));

create policy tutor_budget_calls_admin_update on public.tutor_budget_calls
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy tutor_budget_calls_admin_delete on public.tutor_budget_calls
  for delete to authenticated
  using ((select public.is_admin()));
