# MakingAstar — CAIE 9709 (P1 & P3) AI Tutor

Static HTML/JS tutoring app backed by Supabase (Auth, Postgres + RLS, Deno Edge Functions) and DeepSeek (`deepseek-chat`).

## Layout

- `docs/` — Public static student frontend (GitHub Pages: Supabase Auth, KaTeX, MathLive).
- `admin/` — Local-only teacher dashboard (never deployed to GitHub Pages).
- `supabase/migrations/` — Postgres schema & strict RLS migrations (hosted on project `fozygymcsxrqtrudtgjw`).
- `supabase/functions/` — Deno/TypeScript Edge Functions (state machine, grading, leak detection, cooldowns, budget cap).
- `scripts/` — Teacher scripts (student account provisioning, exam-bank seeding).
- `tests/` — Verification and red-team suites (`tests/redteam.json`).

## Build Progress

- [x] Step 1: `001_initial_schema.sql` applied and verified in Supabase (RLS, student JWT isolation, advisors).
- [x] Step 2: Student account-creation script (`scripts/create_accounts.py`) + 17 P1/P3 topics seeded + static dark chat UI (`docs/`).
- [x] Step 3: Edge Function (`makingastar-turn`) deployed with mock LLM, deterministic state machine, misuse flags, and escalating cooldown + 1-strike/day decay enforcement.
- [x] Step 4: DeepSeek (`deepseek-chat`) grading with static prefix-cached prompt, strict JSON/Zod validation, answer-leak detection + regeneration, and atomic 25 RMB cap (`makingastar-turn` v2; active as soon as `DEEPSEEK_API_KEY` secret is added).
- [x] Step 5: Hint ladder (1→2→3→teach), partial→Hint 2 branch, `marks_breakdown` leak scrubbing, straight-to-part-(b) multi-part progression, adaptive `next_question`, and `end_session` summary (`makingastar-turn` v4 + `docs/` UI).
- [x] Step 6: Prefix-cached multi-turn DeepSeek layout, live `mastery` + `learner_error_stats` updates, DeepSeek mastery/error-driven `next_question` routing, enriched session summaries, and Drive prior-profile seeding script (`scripts/seed_prior_profiles.py`).
- [ ] Step 7: Seed import script (`exam-bank-pipeline` JSON + PNG URLs), `tests/redteam.json`, and local admin view.
