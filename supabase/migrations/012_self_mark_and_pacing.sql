-- 012_self_mark_and_pacing.sql
-- 1. Preserve both AI-awarded marks and student-edited master marks on public.turns,
--    plus elapsed_seconds per stem for 1-mark-per-minute pacing checks.
-- 2. Add public.mark_adjustments audit log & rapid-high-score teacher flags.

ALTER TABLE public.turns
  ADD COLUMN IF NOT EXISTS ai_awarded_marks smallint,
  ADD COLUMN IF NOT EXISTS ai_marks_breakdown jsonb,
  ADD COLUMN IF NOT EXISTS student_awarded_marks smallint,
  ADD COLUMN IF NOT EXISTS student_marks_breakdown jsonb,
  ADD COLUMN IF NOT EXISTS student_mark_note text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS student_edited_at timestamptz,
  ADD COLUMN IF NOT EXISTS elapsed_seconds integer;

CREATE TABLE IF NOT EXISTS public.mark_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  turn_id uuid NOT NULL REFERENCES public.turns(id) ON DELETE CASCADE,
  stem_id text NOT NULL REFERENCES public.question_stems(id) ON DELETE CASCADE,
  topic_id text REFERENCES public.topics(id) ON DELETE SET NULL,
  paper text CHECK (paper IN ('P1', 'P3')),
  ai_marks smallint NOT NULL DEFAULT 0 CHECK (ai_marks >= 0),
  student_marks smallint NOT NULL DEFAULT 0 CHECK (student_marks >= 0),
  max_marks smallint NOT NULL DEFAULT 1 CHECK (max_marks >= 1),
  delta_marks smallint NOT NULL DEFAULT 0,
  elapsed_seconds integer,
  expected_seconds integer NOT NULL DEFAULT 60 CHECK (expected_seconds >= 1),
  is_rapid_high_score boolean NOT NULL DEFAULT false,
  rapid_streak_flagged boolean NOT NULL DEFAULT false,
  student_note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mark_adjustments_user_created
  ON public.mark_adjustments (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_mark_adjustments_flagged_created
  ON public.mark_adjustments (rapid_streak_flagged, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_mark_adjustments_turn
  ON public.mark_adjustments (turn_id);

ALTER TABLE public.mark_adjustments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS mark_adjustments_select_own_or_admin ON public.mark_adjustments;
CREATE POLICY mark_adjustments_select_own_or_admin
  ON public.mark_adjustments
  FOR SELECT
  USING ((SELECT auth.uid()) = user_id OR public.is_admin());

DROP POLICY IF EXISTS mark_adjustments_admin_all ON public.mark_adjustments;
CREATE POLICY mark_adjustments_admin_all
  ON public.mark_adjustments
  FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());
