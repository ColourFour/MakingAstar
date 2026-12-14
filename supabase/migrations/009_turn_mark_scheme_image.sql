-- 009_turn_mark_scheme_image.sql
-- Store unlocked official mark-scheme PNG storage path on turns (only populated
-- server-side by service_role after a student solves, reveals, or finishes Hint 3)
-- and provision the private Supabase Storage bucket for official mark-scheme crops.

ALTER TABLE public.turns
  ADD COLUMN IF NOT EXISTS mark_scheme_image_path text;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'makingastar-mark-schemes',
  'makingastar-mark-schemes',
  false,
  5242880,
  ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;
