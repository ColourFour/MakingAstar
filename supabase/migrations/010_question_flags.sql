-- 010_question_flags.sql
-- Allow students to flag out-of-curriculum / misclassified past-paper questions
-- without penalty, recording the stem for teacher review and advancing immediately.

CREATE TABLE IF NOT EXISTS public.question_flags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  stem_id text NOT NULL REFERENCES public.question_stems(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  session_id uuid REFERENCES public.sessions(id) ON DELETE SET NULL,
  reason text NOT NULL DEFAULT 'not_in_curriculum',
  student_note text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'deactivated', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_question_flags_status_created
  ON public.question_flags (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_question_flags_stem
  ON public.question_flags (stem_id);

ALTER TABLE public.question_flags ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS question_flags_select_own_or_admin ON public.question_flags;
CREATE POLICY question_flags_select_own_or_admin
  ON public.question_flags
  FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS question_flags_admin_all ON public.question_flags;
CREATE POLICY question_flags_admin_all
  ON public.question_flags
  FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());
