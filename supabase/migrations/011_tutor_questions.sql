-- 011_tutor_questions.sql
-- Persists every "Ask Tutor" side-drawer exchange so students can ask conceptual
-- questions & see parallel examples without marks/strikes, while the teacher can
-- analyze whole-class question patterns in the local Admin Console.

CREATE TABLE IF NOT EXISTS public.tutor_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  session_id uuid REFERENCES public.sessions(id) ON DELETE CASCADE,
  stem_id text REFERENCES public.question_stems(id) ON DELETE SET NULL,
  paper text CHECK (paper IN ('P1', 'P3')),
  topic_id text REFERENCES public.topics(id) ON DELETE SET NULL,
  quick_prompt_kind text NOT NULL DEFAULT 'custom'
    CHECK (quick_prompt_kind IN ('custom', 'explain_concept', 'similar_example', 'how_to_start')),
  student_question text NOT NULL,
  tutor_reply text NOT NULL DEFAULT '',
  verdict text NOT NULL DEFAULT 'answered'
    CHECK (verdict IN ('answered', 'off_topic', 'manipulation', 'low_effort')),
  is_flagged boolean NOT NULL DEFAULT false,
  leak_detected boolean NOT NULL DEFAULT false,
  prompt_tokens integer NOT NULL DEFAULT 0,
  completion_tokens integer NOT NULL DEFAULT 0,
  cost_micro_rmb integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tutor_questions_session_stem_created
  ON public.tutor_questions (session_id, stem_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_tutor_questions_topic_created
  ON public.tutor_questions (topic_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tutor_questions_user_created
  ON public.tutor_questions (user_id, created_at DESC);

ALTER TABLE public.tutor_questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tutor_questions_select_own_or_admin ON public.tutor_questions;
CREATE POLICY tutor_questions_select_own_or_admin
  ON public.tutor_questions
  FOR SELECT
  USING ((SELECT auth.uid()) = user_id OR public.is_admin());

DROP POLICY IF EXISTS tutor_questions_admin_all ON public.tutor_questions;
CREATE POLICY tutor_questions_admin_all
  ON public.tutor_questions
  FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());
