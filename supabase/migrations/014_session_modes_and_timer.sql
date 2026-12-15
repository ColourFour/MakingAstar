-- 014_session_modes_and_timer.sql
-- Adds study mode metadata (adaptive, topic_drill, retry_missed) and resumable
-- session stopwatch fields (green live dot vs red stopped dot) to public.sessions.

ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS study_mode text NOT NULL DEFAULT 'adaptive'
    CHECK (study_mode IN ('adaptive', 'topic_drill', 'retry_missed')),
  ADD COLUMN IF NOT EXISTS focus_topic_id text REFERENCES public.topics(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS timer_running boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS timer_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS elapsed_active_seconds integer NOT NULL DEFAULT 0
    CHECK (elapsed_active_seconds >= 0);
