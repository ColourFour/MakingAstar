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
- [x] Step 7: v3 exam-bank seed importer (`scripts/import_exam_bank.py` + `sources.csv`), 30-attack + 5-control red-team suite (`tests/redteam.json`, `tests/run_redteam.py`), and local-only teacher admin console (`admin/`).

## Quick Commands (Local)

- **Student app preview:** `python3 -m http.server 8000 -d docs`
- **Local teacher admin console:** `python3 -m http.server 8001 --bind 127.0.0.1 -d admin` (never deploy `admin/` to GitHub Pages)
- **Provision/reconcile student accounts:** `python3 scripts/create_accounts.py --csv /path/to/AS-A2-roster-and-marks.csv`
- **Import CAIE 9709 P1/P3 questions from `question_bank_v3.json`:** `python3 scripts/import_exam_bank.py --min-year 0 --include-review --limit-per-topic 0 --image-base-url https://colourfour.github.io/MakingAstar/assets/questions --copy-question-images docs/assets/questions`
- **Run red-team security suite:** `python3 tests/run_redteam.py`

## Learner Profile Sync Workflow (`learner_profiles_v1.json`)

Drive file ID: `1Ed_0htp9D0sFL2eq0e3Jm_Ha3erNgIvD` (strictly local in `.private/learner_profiles_v1.json`, gitignored).

1. **Before weekly grading / score predictions (pull tutor practice into JSON):**
   ```bash
   gdrive readonly download 1Ed_0htp9D0sFL2eq0e3Jm_Ha3erNgIvD --out .private/learner_profiles_v1.json
   python3 scripts/sync_learner_profiles.py --push-back .private/learner_profiles_v1.json
   gdrive mutate update 1Ed_0htp9D0sFL2eq0e3Jm_Ha3erNgIvD .private/learner_profiles_v1.json
   ```
   Merges **only** tutor-writable fields (`unsupervised`, `seen_stem_ids`, `errors`, `weak_subskills`); never overwrites `supervised`, `predictions`, `prior_official`, `calibration_models`, `reserved_test_stem_ids`, or `P4`/`P5`.

2. **After weekly grading / updating `reserved_test_stem_ids` (push teacher updates into Supabase):**
   ```bash
   gdrive readonly download 1Ed_0htp9D0sFL2eq0e3Jm_Ha3erNgIvD --out .private/learner_profiles_v1.json
   python3 scripts/sync_learner_profiles.py --pull .private/learner_profiles_v1.json
   ```

**Unified 6-value error taxonomy:** `concept_gap`, `method_choice`, `algebra_slip`, `missing_condition`, `incomplete_proof` (alias: `justification_gap`), `rounding_or_form`.
