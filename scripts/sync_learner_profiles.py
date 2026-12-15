#!/usr/bin/env python3
"""Bidirectional atomic sync between learner_profiles_v1.json and MakingAstar (Supabase).

Strict write-ownership contract:
  --pull (Teacher grading -> Supabase):
    - Updates global `reserved_test_stems`
    - Updates `profiles.tutor_note`
    - Merges `seen_stem_ids` into `student_seen_stems`
    - Updates teacher-owned `supervised_*`, `target_difficulty`, `weak_subskills`,
      and seeds `unsupervised_*` / `errors` without clobbering newer tutor progress.
    - Skips non-P1/P3 topics (P4/P5 capacity preserved in JSON untouched).

  --push-back (Supabase -> learner_profiles_v1.json, atomic file replace):
    - Touches ONLY the 4 tutor-writable fields:
        1. `topics.<topic>.unsupervised` (0-5 score, evidence_count, last_assessed)
        2. `seen_stem_ids` (append newly attempted canonical stem IDs)
        3. `topics.<topic>.errors` (canonical 6-value enum; aliases justification_gap -> incomplete_proof)
        4. `topics.<topic>.weak_subskills`
    - NEVER modifies teacher-owned fields:
        `supervised`, `predictions`, `prior_official`, `calibration_models`,
        `reserved_test_stem_ids`, `tutor_note`, `track`, `papers`, or P4/P5 topics.

Unified error nomenclature:
  `justification_gap` and `incomplete_proof` are treated as the same canonical error type
  (`incomplete_proof` in Postgres and synced JSON).

Usage:
  # 1. After grading (pull latest Drive JSON into Supabase):
  gdrive readonly download 1Ed_0htp9D0sFL2eq0e3Jm_Ha3erNgIvD --out .private/learner_profiles_v1.json
  python3 scripts/sync_learner_profiles.py --pull .private/learner_profiles_v1.json

  # 2. Before grading / score prediction (merge tutor progress back into local JSON):
  python3 scripts/sync_learner_profiles.py --push-back .private/learner_profiles_v1.json
  # Then upload back to Drive in-place (preserving file ID):
  gdrive mutate update 1Ed_0htp9D0sFL2eq0e3Jm_Ha3erNgIvD .private/learner_profiles_v1.json
"""

from __future__ import annotations

import argparse
import json
import os
import socket
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

# Bidirectional topic-key aliases between learner_profiles_v1.json and public.topics
JSON_TO_DB_TOPIC = {
    "p3_logarithms_exponentials": "p3_logarithmic_and_exponential_functions",
    "p3_numerical_solution": "p3_numerical_solution_of_equations",
}
DB_TO_JSON_TOPIC = {v: k for k, v in JSON_TO_DB_TOPIC.items()}

SUPPORTED_PAPERS = {"P1", "P3"}

VALID_ERROR_TYPES = {
    "concept_gap",
    "method_choice",
    "algebra_slip",
    "missing_condition",
    "incomplete_proof",
    "rounding_or_form",
}

ERROR_ALIASES = {
    "justification_gap": "incomplete_proof",
}


def canonical_error_type(raw: str) -> str | None:
    key = raw.strip().lower()
    key = ERROR_ALIASES.get(key, key)
    return key if key in VALID_ERROR_TYPES else None


def load_dotenv(path: Path) -> None:
    if not path.exists():
        return
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


class SupabaseServiceClient:
    def __init__(self, base_url: str, service_key: str) -> None:
        self.base_url = base_url.rstrip("/")
        self.service_key = service_key

    def _req(
        self,
        method: str,
        path: str,
        body: Any | None = None,
        extra_headers: dict[str, str] | None = None,
        retries: int = 3,
    ) -> Any:
        headers = {
            "apikey": self.service_key,
            "Authorization": f"Bearer {self.service_key}",
            "Content-Type": "application/json",
            "Connection": "close",
        }
        if extra_headers:
            headers.update(extra_headers)
        data = json.dumps(body).encode("utf-8") if body is not None else None
        last_err: Exception | None = None
        for attempt in range(1, retries + 1):
            req = urllib.request.Request(f"{self.base_url}{path}", data=data, headers=headers, method=method)
            try:
                with urllib.request.urlopen(req, timeout=60) as resp:
                    raw = resp.read().decode("utf-8")
                    return json.loads(raw) if raw else None
            except urllib.error.HTTPError as err:
                detail = err.read().decode("utf-8", errors="replace")
                if err.code in (502, 503, 504) and attempt < retries:
                    time.sleep(1.5 * attempt)
                    continue
                raise RuntimeError(f"HTTP {err.code} {method} {path}: {detail}") from err
            except (socket.timeout, TimeoutError, urllib.error.URLError, ConnectionError) as err:
                last_err = err
                if attempt < retries:
                    time.sleep(1.5 * attempt)
                    continue
                raise RuntimeError(f"Network error {method} {path}: {err}") from err
        raise RuntimeError(f"Request failed {method} {path}: {last_err}")

    def select_all(self, table: str, select: str = "*", params: str = "") -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = []
        page_size = 1000
        for offset in range(0, 50000, page_size):
            sep = f"&{params}" if params else ""
            path = f"/rest/v1/{table}?select={urllib.parse.quote(select, safe='*,()')}{sep}"
            rows = self._req(
                "GET",
                path,
                extra_headers={"Range-Unit": "items", "Range": f"{offset}-{offset + page_size - 1}"},
            ) or []
            out.extend(rows)
            if len(rows) < page_size:
                break
        return out

    def upsert_chunks(
        self,
        table: str,
        on_conflict: str,
        rows: list[dict[str, Any]],
        ignore_duplicates: bool = False,
    ) -> None:
        if not rows:
            return
        resolution = "ignore-duplicates" if ignore_duplicates else "merge-duplicates"
        path = f"/rest/v1/{table}?on_conflict={urllib.parse.quote(on_conflict)}"
        headers = {"Prefer": f"resolution={resolution},return=minimal"}
        for i in range(0, len(rows), 200):
            self._req("POST", path, rows[i : i + 200], extra_headers=headers)

    def patch(self, table: str, filter_qs: str, payload: dict[str, Any]) -> None:
        self._req("PATCH", f"/rest/v1/{table}?{filter_qs}", payload, extra_headers={"Prefer": "return=minimal"})

    def delete(self, table: str, filter_qs: str) -> None:
        self._req("DELETE", f"/rest/v1/{table}?{filter_qs}", extra_headers={"Prefer": "return=minimal"})


def clamp_score_0_5(val: Any) -> float | None:
    if val is None:
        return None
    try:
        f = float(val)
    except (TypeError, ValueError):
        return None
    return round(min(5.0, max(0.0, f)), 2)


def clamp_diff(val: Any) -> int | None:
    if val is None:
        return None
    try:
        d = int(round(float(val)))
    except (TypeError, ValueError):
        return None
    return min(5, max(1, d))


def valid_iso_date(val: Any) -> str | None:
    if not val or not isinstance(val, str):
        return None
    s = val.strip()
    return s[:10] if len(s) >= 10 and s[4] == "-" and s[7] == "-" else None


def run_pull(
    sb: SupabaseServiceClient,
    json_path: Path,
    dry_run: bool,
    force_unsupervised: bool,
) -> int:
    doc = json.loads(json_path.read_text(encoding="utf-8"))
    students = doc.get("students") or []
    reserved_ids = sorted({str(x).strip() for x in (doc.get("reserved_test_stem_ids") or []) if str(x).strip()})

    profiles = sb.select_all("profiles", "id,username,role,tutor_note")
    uid_by_username = {p["username"]: p["id"] for p in profiles}
    valid_topics = {t["id"] for t in sb.select_all("topics", "id")}

    existing_mastery_rows = sb.select_all("mastery", "*")
    existing_mastery = {(m["user_id"], m["topic_id"]): m for m in existing_mastery_rows}

    existing_err_rows = sb.select_all("learner_error_stats", "*")
    existing_errs = {(e["user_id"], e["topic_id"], e["error_type"]): int(e["occurrences"]) for e in existing_err_rows}

    existing_reserved = {r["stem_id"] for r in sb.select_all("reserved_test_stems", "stem_id")}

    tutor_note_updates: list[tuple[str, str, dict[str, Any]]] = []
    seen_rows: list[dict[str, Any]] = []
    mastery_rows: list[dict[str, Any]] = []
    error_rows: list[dict[str, Any]] = []
    skipped_students: list[str] = []
    skipped_topics: set[str] = set()

    for s in students:
        username = str(s.get("username") or "").strip()
        uid = uid_by_username.get(username)
        if not uid:
            skipped_students.append(username)
            continue

        note = str(s.get("tutor_note") or "").strip()
        raw_preds = s.get("predictions") if isinstance(s.get("predictions"), dict) else {}
        clean_preds: dict[str, Any] = {}
        for paper_key, p_obj in raw_preds.items():
            if isinstance(p_obj, dict) and isinstance(p_obj.get("latest"), dict):
                clean_preds[str(paper_key).upper()] = {"latest": p_obj["latest"]}
        tutor_note_updates.append((uid, note, clean_preds))

        for stem_id in s.get("seen_stem_ids") or []:
            sid = str(stem_id).strip()
            if sid:
                seen_rows.append({"user_id": uid, "stem_id": sid, "source": "profile_import"})

        for raw_topic_key, t_obj in (s.get("topics") or {}).items():
            paper = str((t_obj or {}).get("paper") or "").upper()
            if paper and paper not in SUPPORTED_PAPERS:
                continue  # Preserve P4/P5 in JSON without importing into P1/P3 tables yet

            db_topic = JSON_TO_DB_TOPIC.get(raw_topic_key, raw_topic_key)
            if db_topic not in valid_topics:
                skipped_topics.add(raw_topic_key)
                continue

            cur = existing_mastery.get((uid, db_topic)) or {}

            sup = (t_obj or {}).get("supervised") or {}
            unsup = (t_obj or {}).get("unsupervised") or {}

            sup_score = clamp_score_0_5(sup.get("score"))
            sup_cnt = max(0, int(sup.get("evidence_count") or 0))
            sup_date = valid_iso_date(sup.get("last_assessed"))

            json_unsup_score = clamp_score_0_5(unsup.get("score"))
            json_unsup_cnt = max(0, int(unsup.get("evidence_count") or 0))
            json_unsup_date = valid_iso_date(unsup.get("last_assessed"))

            db_unsup_cnt = int(cur.get("unsupervised_evidence_count") or 0)
            db_unsup_date = cur.get("unsupervised_last_assessed")

            # Protect newer tutor unsupervised updates unless --force-unsupervised
            keep_db_unsup = (
                not force_unsupervised
                and db_unsup_cnt > json_unsup_cnt
                and cur.get("unsupervised_score") is not None
            )
            if keep_db_unsup:
                final_unsup_score = float(cur["unsupervised_score"])
                final_unsup_cnt = db_unsup_cnt
                final_unsup_date = db_unsup_date
            else:
                final_unsup_score = json_unsup_score
                final_unsup_cnt = json_unsup_cnt
                final_unsup_date = json_unsup_date

            target_diff = clamp_diff((t_obj or {}).get("target_difficulty"))
            weak_subskills = [
                str(w).strip() for w in ((t_obj or {}).get("weak_subskills") or []) if str(w).strip()
            ]

            # Keep 0-10 compatibility score anchored to supervised evidence when available
            if sup_score is not None:
                score_0_10 = round(sup_score * 2.0, 2)
            elif final_unsup_score is not None:
                score_0_10 = round(final_unsup_score * 2.0, 2)
            elif cur.get("score") is not None:
                score_0_10 = float(cur["score"])
            else:
                score_0_10 = 5.0

            mastery_rows.append(
                {
                    "user_id": uid,
                    "topic_id": db_topic,
                    "score": score_0_10,
                    "self_rating": cur.get("self_rating"),
                    "unaided_correct": int(cur.get("unaided_correct") or 0),
                    "total_attempts": int(cur.get("total_attempts") or 0),
                    "total_hints": int(cur.get("total_hints") or 0),
                    "transfer_success": int(cur.get("transfer_success") or 0),
                    "transfer_attempts": int(cur.get("transfer_attempts") or 0),
                    "supervised_score": sup_score,
                    "supervised_evidence_count": sup_cnt,
                    "supervised_last_assessed": sup_date,
                    "unsupervised_score": final_unsup_score,
                    "unsupervised_evidence_count": final_unsup_cnt,
                    "unsupervised_last_assessed": final_unsup_date,
                    "target_difficulty": target_diff,
                    "weak_subskills": weak_subskills,
                }
            )

            # Merge errors (normalizing justification_gap -> incomplete_proof)
            merged_err_counts: dict[str, int] = {}
            for raw_ek, raw_cnt in ((t_obj or {}).get("errors") or {}).items():
                canon = canonical_error_type(str(raw_ek))
                if not canon:
                    continue
                cnt = max(0, int(raw_cnt or 0))
                if cnt > 0:
                    merged_err_counts[canon] = merged_err_counts.get(canon, 0) + cnt
            for canon, cnt in merged_err_counts.items():
                prev = existing_errs.get((uid, db_topic, canon), 0)
                if cnt > prev:
                    error_rows.append(
                        {
                            "user_id": uid,
                            "topic_id": db_topic,
                            "error_type": canon,
                            "occurrences": cnt,
                        }
                    )

    print(f"PULL summary from {json_path.name} (schema v{doc.get('schema_version')}, generated {doc.get('generated_at')}):")
    print(f"  Matched students: {len(tutor_note_updates)} / {len(students)} (skipped: {skipped_students})")
    print(f"  Reserved test stems: {len(reserved_ids)} (existing in DB: {len(existing_reserved)})")
    print(f"  Seen stems to upsert: {len(seen_rows)}")
    print(f"  Mastery topic rows to upsert: {len(mastery_rows)}")
    print(f"  Error stat rows to merge: {len(error_rows)}")
    if skipped_topics:
        print(f"  Skipped unmapped topic keys: {sorted(skipped_topics)}")

    if dry_run:
        print("DRY RUN complete (Supabase untouched).")
        return 0

    # Sync global reserved_test_stems (add new, remove unreserved)
    to_add_reserved = [{"stem_id": sid, "reason": "reserved_test"} for sid in reserved_ids if sid not in existing_reserved]
    to_del_reserved = [sid for sid in existing_reserved if sid not in set(reserved_ids)]
    if to_add_reserved:
        sb.upsert_chunks("reserved_test_stems", "stem_id", to_add_reserved)
    for sid in to_del_reserved:
        sb.delete("reserved_test_stems", f"stem_id=eq.{urllib.parse.quote(sid)}")

    # Update profiles.tutor_note & teacher-owned profiles.predictions
    for uid, note, preds in tutor_note_updates:
        sb.patch("profiles", f"id=eq.{uid}", {"tutor_note": note, "predictions": preds})

    # Upsert student_seen_stems (ignore duplicates so existing 'tutor' source is preserved)
    sb.upsert_chunks("student_seen_stems", "user_id,stem_id", seen_rows, ignore_duplicates=True)

    # Upsert mastery + error stats
    sb.upsert_chunks("mastery", "user_id,topic_id", mastery_rows, ignore_duplicates=False)
    sb.upsert_chunks("learner_error_stats", "user_id,topic_id,error_type", error_rows, ignore_duplicates=False)

    print("LIVE PULL COMPLETE.")
    return 0


def run_push_back(
    sb: SupabaseServiceClient,
    json_path: Path,
    dry_run: bool,
) -> int:
    doc = json.loads(json_path.read_text(encoding="utf-8"))
    students = doc.get("students") or []

    profiles = sb.select_all("profiles", "id,username")
    uid_by_username = {p["username"]: p["id"] for p in profiles}

    mastery_rows = sb.select_all("mastery", "*")
    mastery_by_key = {(m["user_id"], m["topic_id"]): m for m in mastery_rows}

    seen_rows = sb.select_all("student_seen_stems", "user_id,stem_id")
    seen_by_uid: dict[str, set[str]] = {}
    for r in seen_rows:
        seen_by_uid.setdefault(r["user_id"], set()).add(r["stem_id"])

    err_rows = sb.select_all("learner_error_stats", "user_id,topic_id,error_type,occurrences")
    errs_by_key: dict[tuple[str, str], dict[str, int]] = {}
    for e in err_rows:
        occ = int(e.get("occurrences") or 0)
        if occ <= 0:
            continue
        canon = canonical_error_type(str(e["error_type"]))
        if not canon:
            continue
        bucket = errs_by_key.setdefault((e["user_id"], e["topic_id"]), {})
        bucket[canon] = max(bucket.get(canon, 0), occ)

    updated_students = 0
    added_seen_total = 0
    updated_topics = 0
    updated_error_buckets = 0

    for s in students:
        username = str(s.get("username") or "").strip()
        uid = uid_by_username.get(username)
        if not uid:
            continue

        student_changed = False

        # 1. seen_stem_ids (append newly seen stems, keep sorted unique)
        existing_seen = set(str(x).strip() for x in (s.get("seen_stem_ids") or []) if str(x).strip())
        db_seen = seen_by_uid.get(uid, set())
        new_seen = db_seen - existing_seen
        if new_seen:
            s["seen_stem_ids"] = sorted(existing_seen | db_seen)
            added_seen_total += len(new_seen)
            student_changed = True

        # 2. Tutor-writable fields inside P1/P3 topics ONLY
        topics_dict: dict[str, Any] = s.setdefault("topics", {})
        # Build lookup of existing JSON topic keys by DB topic ID
        json_key_by_db: dict[str, str] = {}
        for raw_tk in topics_dict.keys():
            json_key_by_db[JSON_TO_DB_TOPIC.get(raw_tk, raw_tk)] = raw_tk

        # Iterate over all DB mastery rows for this student
        for (m_uid, db_topic), m in mastery_by_key.items():
            if m_uid != uid:
                continue
            paper = "P1" if db_topic.startswith("p1_") else ("P3" if db_topic.startswith("p3_") else "")
            if paper not in SUPPORTED_PAPERS:
                continue

            json_key = json_key_by_db.get(db_topic) or DB_TO_JSON_TOPIC.get(db_topic, db_topic)
            if json_key not in topics_dict:
                # Only materialize a new topic block if the tutor actually recorded unsupervised evidence
                if int(m.get("unsupervised_evidence_count") or 0) == 0 and not errs_by_key.get((uid, db_topic)):
                    continue
                topics_dict[json_key] = {
                    "paper": paper,
                    "supervised": {"score": None, "evidence_count": 0, "last_assessed": None},
                    "unsupervised": {"score": None, "evidence_count": 0, "last_assessed": None},
                    "target_difficulty": m.get("target_difficulty") or 3,
                    "weak_subskills": [],
                    "errors": {},
                }

            t_obj = topics_dict[json_key]
            # Strictly NEVER touch t_obj["supervised"]!

            # 2a. unsupervised
            db_u_cnt = int(m.get("unsupervised_evidence_count") or 0)
            db_u_score = clamp_score_0_5(m.get("unsupervised_score"))
            db_u_date = valid_iso_date(m.get("unsupervised_last_assessed"))
            cur_u = t_obj.get("unsupervised") or {}
            cur_u_cnt = int(cur_u.get("evidence_count") or 0)

            if db_u_cnt > cur_u_cnt or (
                db_u_cnt == cur_u_cnt
                and db_u_score is not None
                and cur_u.get("score") != db_u_score
            ):
                t_obj["unsupervised"] = {
                    "score": db_u_score,
                    "evidence_count": db_u_cnt,
                    "last_assessed": db_u_date,
                }
                updated_topics += 1
                student_changed = True

            # 2b. weak_subskills
            db_ws = [str(w).strip() for w in (m.get("weak_subskills") or []) if str(w).strip()]
            if db_ws != (t_obj.get("weak_subskills") or []):
                t_obj["weak_subskills"] = db_ws
                student_changed = True

            # 2c. errors (canonical 6-value taxonomy, folding any justification_gap -> incomplete_proof)
            merged_errs: dict[str, int] = {}
            for raw_ek, raw_val in (t_obj.get("errors") or {}).items():
                canon = canonical_error_type(str(raw_ek))
                if canon:
                    v = max(0, int(raw_val or 0))
                    if v > 0:
                        merged_errs[canon] = merged_errs.get(canon, 0) + v
            for canon, db_val in (errs_by_key.get((uid, db_topic)) or {}).items():
                merged_errs[canon] = max(merged_errs.get(canon, 0), db_val)

            if merged_errs != (t_obj.get("errors") or {}):
                t_obj["errors"] = dict(sorted(merged_errs.items()))
                updated_error_buckets += 1
                student_changed = True

        if student_changed:
            updated_students += 1

    print(f"PUSH-BACK summary into {json_path.name}:")
    print(f"  Students with tutor deltas: {updated_students}")
    print(f"  Newly appended seen_stem_ids: {added_seen_total}")
    print(f"  Updated topic unsupervised blocks: {updated_topics}")
    print(f"  Updated topic error buckets: {updated_error_buckets}")
    print("  Teacher-owned fields untouched: supervised, predictions, prior_official, calibration_models, reserved_test_stem_ids, P4/P5.")

    if dry_run:
        print("DRY RUN complete (local JSON untouched).")
        return 0

    tmp_path = json_path.with_suffix(".json.tmp")
    tmp_path.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    os.replace(tmp_path, json_path)
    print(f"ATOMIC PUSH-BACK COMPLETE: {json_path}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Sync MakingAstar Supabase learner state with learner_profiles_v1.json (strict write ownership)."
    )
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--pull", metavar="JSON_PATH", help="Pull teacher-owned profile data from JSON into Supabase")
    mode.add_argument("--push-back", metavar="JSON_PATH", help="Merge ONLY tutor-writable fields from Supabase back into JSON")
    parser.add_argument("--dry-run", action="store_true", help="Preview changes without modifying Supabase or JSON")
    parser.add_argument(
        "--force-unsupervised",
        action="store_true",
        help="With --pull: overwrite Supabase unsupervised_* even if DB has higher evidence_count",
    )
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parent.parent
    load_dotenv(repo_root / ".env")

    supabase_url = os.environ.get("SUPABASE_URL", "").strip()
    service_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not supabase_url or not service_key:
        print("ERROR: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env.", file=sys.stderr)
        return 1

    sb = SupabaseServiceClient(supabase_url, service_key)

    if args.pull:
        path = Path(args.pull).expanduser().resolve()
        if not path.exists():
            print(f"ERROR: JSON not found: {path}", file=sys.stderr)
            return 1
        return run_pull(sb, path, dry_run=args.dry_run, force_unsupervised=args.force_unsupervised)

    path = Path(args.push_back).expanduser().resolve()
    if not path.exists():
        print(f"ERROR: JSON not found: {path}", file=sys.stderr)
        return 1
    return run_push_back(sb, path, dry_run=args.dry_run)


if __name__ == "__main__":
    raise SystemExit(main())
