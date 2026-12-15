-- 013_profile_predictions.sql
-- Store teacher-owned calibrated exam predictions (predicted_raw, max, band, confidence)
-- on public.profiles so students can view their predicted score and confidence on their
-- Learner Profile page. Strictly teacher-owned (updated via --pull sync only).

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS predictions jsonb NOT NULL DEFAULT '{}'::jsonb;
