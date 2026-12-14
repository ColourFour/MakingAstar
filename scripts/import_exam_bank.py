#!/usr/bin/env python3
"""Import CAIE 9709 (P1 & P3) questions from exam-bank-pipeline v3 JSON into MakingAstar.

Native support for exam_bank.question_bank_v3 (schema_version 3):
  - /Users/sbrooker/repos/exam-bank-pipeline/output/json/question_bank_v3.json
  - or per-course files: output/json/courses/p1.json, output/json/courses/p3.json

Populates all 3 split tables idempotently:
  1. public.question_stems        (shared prompt, paper, provenance, PNG image URLs)
  2. public.question_parts        (per-part topic, difficulty 1-5, marks, depends_on_part_id)
  3. public.question_part_secrets (admin/service_role only: mark_scheme JSON, final_answer,
                                   worked_solution, forbidden_tokens, mark_scheme_image_url)

Also exports a compact provenance manifest (`sources.csv`) beside the import.
Zero external dependencies (Python 3.9+ stdlib only).

Usage:
  # Dry-run inspection (default: QA pass+clean P1 & P3 questions, touches nothing in Supabase):
  python3 scripts/import_exam_bank.py --dry-run

  # Import a balanced starter set (e.g., 10 questions per topic = ~170 stems) with public PNG base URL:
  python3 scripts/import_exam_bank.py \
    --image-base-url https://colourfour.github.io/YOUR-PAGES-REPO/ \
    --limit-per-topic 10

  # Import all QA-clean P1 & P3 questions (2016+):
  python3 scripts/import_exam_bank.py --min-year 2016 --image-base-url https://...
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import re
import shutil
import sys
import urllib.error
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

DEFAULT_V3_JSON = Path("/Users/sbrooker/repos/exam-bank-pipeline/output/json/question_bank_v3.json")
DEFAULT_ASSET_ROOT = Path("/Users/sbrooker/repos/exam-bank-pipeline/output")

VALID_TOPICS = {
    "p1_quadratics",
    "p1_functions",
    "p1_coordinate_geometry",
    "p1_circular_measure",
    "p1_trigonometry",
    "p1_series",
    "p1_differentiation",
    "p1_integration",
    "p3_algebra",
    "p3_logarithmic_and_exponential_functions",
    "p3_trigonometry",
    "p3_differentiation",
    "p3_integration",
    "p3_numerical_solution_of_equations",
    "p3_vectors",
    "p3_differential_equations",
    "p3_complex_numbers",
}

SESSION_DISPLAY = {
    "m": "F/M",
    "s": "M/J",
    "w": "O/N",
}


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


def format_source_ref(paper_meta: dict[str, Any]) -> str:
    syllabus = str(paper_meta.get("syllabus") or "9709")
    comp = str(paper_meta.get("component") or "??")
    sess = SESSION_DISPLAY.get(str(paper_meta.get("session") or "").lower(), str(paper_meta.get("session") or "?").upper())
    year = paper_meta.get("year")
    year_2d = f"{int(year) % 100:02d}" if isinstance(year, int) else "??"
    qnum = paper_meta.get("question_number", "?")
    return f"{syllabus}/{comp}/{sess}/{year_2d} Q{qnum}"


def clean_part_label(raw_key: str) -> str:
    key = raw_key.strip()
    if key.lower() == "whole":
        return "main"
    if key.startswith("(") and key.endswith(")"):
        return key
    return f"({key})"


def extract_part_prompt(full_text: str, raw_key: str, all_keys: list[str]) -> str:
    """Extract the specific subpart snippet from question.full_text when clearly delimited."""
    if not full_text or raw_key.lower() == "whole" or len(all_keys) <= 1:
        return full_text.strip()

    label = clean_part_label(raw_key)
    idx = full_text.find(label)
    if idx == -1:
        return full_text.strip()

    # Find start of the next subpart marker after idx
    end_idx = len(full_text)
    for other in all_keys:
        if other == raw_key:
            continue
        other_label = clean_part_label(other)
        pos = full_text.find(other_label, idx + len(label))
        if pos != -1 and pos < end_idx:
            end_idx = pos

    snippet = full_text[idx:end_idx].strip()
    return snippet if len(snippet) >= 12 else full_text.strip()


def convert_ms_steps(raw_steps: list[dict[str, Any]]) -> list[dict[str, str]]:
    """Convert v3 mark_scheme.parts[k] entries into canonical [{code, criterion}] array."""
    out: list[dict[str, str]] = []
    for entry in raw_steps or []:
        marks = entry.get("marks") or []
        step = (entry.get("step") or "").strip()
        notes = (entry.get("notes") or "").strip()
        method = (entry.get("method") or "").strip() if entry.get("method") else ""

        criterion_parts = []
        if method:
            criterion_parts.append(f"[{method}]")
        if step:
            criterion_parts.append(step)
        if notes:
            criterion_parts.append(f"({notes})")
        criterion = " ".join(criterion_parts).strip() or "Mark scheme step."

        if not marks:
            out.append({"code": "M1", "criterion": criterion})
        else:
            for code in marks:
                code_clean = str(code).strip()[:16] or "M1"
                out.append({"code": code_clean, "criterion": criterion})
    return out


def extract_final_answer_and_tokens(raw_steps: list[dict[str, Any]], ms_fallback: str) -> tuple[str, list[str]]:
    """Derive a concise final_answer string and safe forbidden_tokens list from v3 MS steps."""
    answer_candidates: list[str] = []
    for entry in raw_steps or []:
        marks = [str(m).upper() for m in (entry.get("marks") or [])]
        step = (entry.get("step") or "").strip()
        if not step:
            continue
        if any(m.startswith("A") or m.startswith("B") for m in marks):
            answer_candidates.append(step)

    if answer_candidates:
        final_ans = answer_candidates[-1]
    elif raw_steps:
        final_ans = (raw_steps[-1].get("step") or "").strip()
    else:
        final_ans = ms_fallback.strip().splitlines()[-1] if ms_fallback.strip() else "See official mark scheme"

    # Trim overly verbose final answer strings cleanly
    final_ans = re.sub(r"\s+", " ", final_ans).strip()[:280]
    if not final_ans:
        final_ans = "See official mark scheme"

    tokens: set[str] = set()
    # Add short exact final answer if compact
    if 3 <= len(final_ans) <= 80 and re.search(r"[0-9=/:^+\-]", final_ans):
        tokens.add(final_ans)

    # Extract concrete equation/numeric/fraction/ratio fragments from the final answer line
    for match in re.findall(
        r"[a-zA-Z]\s*[:=]\s*[-+]?\d+(?:\.\d+)?(?:/\d+)?(?:\s*:\s*\d+)?|[-+]?\d+/\d+|[-+]?\d+\.\d{2,4}",
        final_ans,
    ):
        cleaned = re.sub(r"\s+", "", match)
        if len(cleaned) >= 3 and re.search(r"[0-9]", cleaned):
            tokens.add(cleaned)

    return final_ans, sorted(tokens)[:12]


def synthesize_worked_solution(raw_steps: list[dict[str, Any]], ms_fallback: str) -> str:
    """Format official mark-scheme method steps cleanly as a concise worked-solution outline."""
    lines: list[str] = []
    for idx, entry in enumerate(raw_steps or [], start=1):
        step = re.sub(r"\s+", " ", (entry.get("step") or "")).strip()
        notes = re.sub(r"\s+", " ", (entry.get("notes") or "")).strip()
        codes = "/".join(str(m) for m in (entry.get("marks") or []))
        if not step:
            continue
        prefix = f"{idx}. " + (f"[{codes}] " if codes else "")
        line = f"{prefix}{step}"
        if notes and len(notes) <= 140:
            line += f" — {notes}"
        lines.append(line)

    if lines:
        return "\n".join(lines)
    return ms_fallback.strip()[:1500] or "Refer to the official mark scheme for this part."


def join_url(base_url: str | None, rel_path: str | None) -> str | None:
    if not base_url or not rel_path:
        return None
    return f"{base_url.rstrip('/')}/{rel_path.lstrip('/')}"


def postgrest_upsert(
    base_url: str,
    service_key: str,
    table: str,
    on_conflict: str,
    rows: list[dict[str, Any]],
    ignore_duplicates: bool = False,
) -> None:
    if not rows:
        return
    url = f"{base_url.rstrip('/')}/rest/v1/{table}?on_conflict={on_conflict}"
    resolution = "ignore-duplicates" if ignore_duplicates else "merge-duplicates"
    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Content-Type": "application/json",
        "Prefer": f"resolution={resolution},return=minimal",
    }
    for i in range(0, len(rows), 150):
        chunk = rows[i : i + 150]
        req = urllib.request.Request(
            url,
            data=json.dumps(chunk).encode("utf-8"),
            headers=headers,
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                resp.read()
        except urllib.error.HTTPError as err:
            detail = err.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"HTTP {err.code} upserting {table}: {detail}") from err


def main() -> int:
    parser = argparse.ArgumentParser(description="Import CAIE 9709 P1/P3 questions from exam_bank question_bank_v3.json.")
    parser.add_argument("--input", default=str(DEFAULT_V3_JSON), help="Path to question_bank_v3.json or courses/p1.json")
    parser.add_argument("--asset-root", default=str(DEFAULT_ASSET_ROOT), help="Local exam-bank output root for PNG existence checks")
    parser.add_argument("--paper", choices=("P1", "P3", "BOTH"), default="BOTH", help="Filter paper (default: BOTH)")
    parser.add_argument("--min-year", type=int, default=2016, help="Minimum exam year to include (default: 2016; 0 for all)")
    parser.add_argument("--include-review", action="store_true", help="Also include qa.validation='review' or qa.scope='review'")
    parser.add_argument("--limit-per-topic", type=int, default=0, help="Optional max stems per topic (0 = unlimited)")
    parser.add_argument("--image-base-url", default="", help="Public GitHub Pages base URL hosting student-facing question PNG crops")
    parser.add_argument("--ms-image-base-url", default="", help="Optional separate base URL for private/local mark-scheme PNG crops (default: empty/null)")
    parser.add_argument("--copy-question-images", default="", help="Optional destination directory to copy ONLY student-facing question PNGs (never mark schemes)")
    parser.add_argument("--sources-csv", default="sources.csv", help="Path to write provenance manifest CSV (relative to repo root)")
    parser.add_argument("--overwrite-existing", action="store_true", help="Overwrite existing stems/parts/secrets instead of preserving curated rows")
    parser.add_argument("--dry-run", action="store_true", help="Parse, validate, and report counts without writing to Supabase")
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parent.parent
    load_dotenv(repo_root / ".env")

    input_path = Path(args.input).expanduser().resolve()
    asset_root = Path(args.asset_root).expanduser().resolve()
    if not input_path.exists():
        print(f"ERROR: Input JSON not found: {input_path}", file=sys.stderr)
        return 1

    payload = json.loads(input_path.read_text(encoding="utf-8"))
    schema_name = payload.get("schema_name", "unknown") if isinstance(payload, dict) else "list"
    schema_version = payload.get("schema_version", "?") if isinstance(payload, dict) else "?"
    questions = payload.get("questions", payload) if isinstance(payload, dict) else payload

    print(f"Loaded {len(questions)} raw records from {input_path.name} ({schema_name} v{schema_version}).")

    # Sort newest first, then prefer clean multi-part and diverse difficulties when --limit-per-topic is used
    def sort_key(q: dict[str, Any]) -> tuple[int, int, str]:
        p = q.get("paper") or {}
        yr = int(p.get("year") or 0)
        sub_cnt = len((q.get("marks") or {}).get("subparts") or [])
        return (-yr, -sub_cnt, str(q.get("id") or ""))

    filtered: list[dict[str, Any]] = []
    skipped_reasons: Counter[str] = Counter()

    for q in sorted(questions, key=sort_key):
        p = q.get("paper") or {}
        course = str(p.get("course") or "").lower()
        if course not in ("p1", "p3"):
            skipped_reasons["non_p1_p3"] += 1
            continue
        paper_code = course.upper()
        if args.paper != "BOTH" and paper_code != args.paper:
            skipped_reasons["paper_filter"] += 1
            continue

        year = p.get("year")
        if args.min_year and (not isinstance(year, int) or year < args.min_year):
            skipped_reasons["min_year"] += 1
            continue

        qa = q.get("qa") or {}
        if qa.get("mapping") != "pass":
            skipped_reasons["qa_mapping_fail"] += 1
            continue
        if not args.include_review:
            if qa.get("validation") != "pass":
                skipped_reasons["qa_validation_not_pass"] += 1
                continue
            if qa.get("scope") != "clean":
                skipped_reasons["qa_scope_not_clean"] += 1
                continue

        primary_topic = str((q.get("taxonomy") or {}).get("primary_topic") or "").strip().lower()
        topic_id = f"{course}_{primary_topic}"
        if topic_id not in VALID_TOPICS:
            skipped_reasons[f"unknown_topic:{topic_id}"] += 1
            continue

        ms_parts = (q.get("mark_scheme") or {}).get("parts") or {}
        if not ms_parts:
            skipped_reasons["no_mark_scheme_parts"] += 1
            continue

        filtered.append(q)

    # Optional per-topic cap with balanced difficulty bands (1..5)
    selected: list[dict[str, Any]] = []
    if args.limit_per_topic and args.limit_per_topic > 0:
        by_topic: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for q in filtered:
            c = str((q.get("paper") or {}).get("course") or "").lower()
            t = str((q.get("taxonomy") or {}).get("primary_topic") or "").lower()
            by_topic[f"{c}_{t}"].append(q)
        for tid, items in sorted(by_topic.items()):
            # Round-robin across difficulty bands 1..5 so every topic has a balanced difficulty ladder
            buckets: dict[int, list[dict[str, Any]]] = defaultdict(list)
            for item in items:
                band = int((item.get("difficulty") or {}).get("band") or 3)
                buckets[band].append(item)
            picked: list[dict[str, Any]] = []
            while len(picked) < args.limit_per_topic:
                progressed = False
                for band in (2, 3, 4, 1, 5):
                    if buckets[band] and len(picked) < args.limit_per_topic:
                        picked.append(buckets[band].pop(0))
                        progressed = True
                if not progressed:
                    break
            selected.extend(picked)
    else:
        selected = filtered

    stems_rows: list[dict[str, Any]] = []
    parts_rows: list[dict[str, Any]] = []
    secrets_rows: list[dict[str, Any]] = []
    sources_rows: list[dict[str, Any]] = []
    missing_local_pngs = 0

    for q in selected:
        stem_id = str(q["id"]).strip()
        p = q.get("paper") or {}
        course = str(p.get("course") or "").lower()
        paper_code = course.upper()
        source_ref = format_source_ref(p)
        primary_topic = str((q.get("taxonomy") or {}).get("primary_topic") or "").lower()
        topic_id = f"{course}_{primary_topic}"
        diff_band = max(1, min(5, int((q.get("difficulty") or {}).get("band") or 3)))

        assets = q.get("assets") or {}
        q_img_rel = assets.get("question_image")
        ms_img_rel = assets.get("mark_scheme_image")
        if q_img_rel and asset_root.exists() and not (asset_root / q_img_rel).exists():
            missing_local_pngs += 1

        q_img_url = join_url(args.image_base_url, q_img_rel)
        ms_img_url = join_url(args.ms_image_base_url, ms_img_rel)

        full_text = ((q.get("question") or {}).get("full_text") or "").strip()
        ms_full_text = ((q.get("mark_scheme") or {}).get("full_text") or "").strip()
        ms_parts: dict[str, list[dict[str, Any]]] = (q.get("mark_scheme") or {}).get("parts") or {}
        marks_meta = q.get("marks") or {}
        subparts = marks_meta.get("subparts") or []
        by_subpart = marks_meta.get("by_subpart") or {}
        total_marks = int(marks_meta.get("total") or 0)

        # Determine ordered part keys cleanly
        if subparts:
            ordered_keys = [k for k in subparts if k in ms_parts]
            if not ordered_keys:
                ordered_keys = list(ms_parts.keys())
        else:
            ordered_keys = list(ms_parts.keys())

        if not ordered_keys:
            continue

        # Fallback per-part mark split if total_marks or by_subpart is missing
        fallback_part_marks = max(1, round(total_marks / len(ordered_keys))) if total_marks > 0 else 3

        stem_parts_local: list[dict[str, Any]] = []
        stem_secrets_local: list[dict[str, Any]] = []
        prev_part_id: str | None = None
        computed_total = 0

        for idx, raw_key in enumerate(ordered_keys, start=1):
            safe_suffix = re.sub(r"[^a-zA-Z0-9]+", "_", raw_key.lower()).strip("_") or f"p{idx}"
            part_id = f"{stem_id}_{safe_suffix}"
            part_label = clean_part_label(raw_key)
            part_prompt = extract_part_prompt(full_text, raw_key, ordered_keys)
            raw_ms_steps = ms_parts.get(raw_key) or []
            ms_json = convert_ms_steps(raw_ms_steps)
            part_marks = int(by_subpart.get(raw_key) or 0)
            if part_marks < 1 and len(ordered_keys) == 1 and total_marks > 0:
                part_marks = total_marks
            if part_marks < 1:
                part_marks = max(1, fallback_part_marks)
            computed_total += part_marks

            depends_on = None
            if prev_part_id and (
                re.search(r"\b(hence|part\s*\([a-z0-9]+\)|your\s+answer|previous|from\s*\([a-z0-9]+\))\b", part_prompt, re.I)
                or len(ordered_keys) >= 2
            ):
                depends_on = prev_part_id

            final_answer, forbidden_tokens = extract_final_answer_and_tokens(raw_ms_steps, ms_full_text)
            worked_solution = synthesize_worked_solution(raw_ms_steps, ms_full_text)

            stem_parts_local.append(
                {
                    "id": part_id,
                    "stem_id": stem_id,
                    "part_label": part_label,
                    "part_order": idx,
                    "topic_id": topic_id,
                    "prompt_text": part_prompt,
                    "part_image_url": None,
                    "difficulty": diff_band,
                    "marks": part_marks,
                    "depends_on_part_id": depends_on,
                }
            )
            stem_secrets_local.append(
                {
                    "part_id": part_id,
                    "mark_scheme": ms_json,
                    "final_answer": final_answer,
                    "worked_solution": worked_solution,
                    "forbidden_tokens": forbidden_tokens,
                    "mark_scheme_image_url": ms_img_url,
                }
            )
            prev_part_id = part_id

        stems_rows.append(
            {
                "id": stem_id,
                "paper": paper_code,
                "source_ref": source_ref,
                "exam_year": p.get("year"),
                "session_code": p.get("session"),
                "paper_variant": str(p.get("component") or ""),
                "question_number": str(p.get("question_number") or ""),
                "prompt_text": full_text,
                "question_image_url": q_img_url,
                "diagram_url": None,
                "total_marks": total_marks if total_marks > 0 else computed_total,
                "active": True,
            }
        )
        parts_rows.extend(stem_parts_local)
        secrets_rows.extend(stem_secrets_local)
        sources_rows.append(
            {
                "stem_id": stem_id,
                "canonical_id": q.get("canonical_id", ""),
                "paper": paper_code,
                "source_ref": source_ref,
                "topic_id": topic_id,
                "difficulty_band": diff_band,
                "part_count": len(stem_parts_local),
                "total_marks": total_marks if total_marks > 0 else computed_total,
                "question_image_rel": q_img_rel or "",
                "mark_scheme_image_rel": ms_img_rel or "",
                "export_schema": f"{schema_name}:v{schema_version}",
            }
        )

    paper_counts = Counter(r["paper"] for r in stems_rows)
    topic_counts = Counter(r["topic_id"] for r in sources_rows)
    diff_counts = Counter(r["difficulty_band"] for r in sources_rows)

    print(f"\nPrepared import summary:")
    print(f"  Stems: {len(stems_rows)} (P1={paper_counts['P1']}, P3={paper_counts['P3']})")
    print(f"  Parts: {len(parts_rows)} | Secrets: {len(secrets_rows)}")
    print(f"  Difficulty bands (1-5): {dict(sorted(diff_counts.items()))}")
    print(f"  Topics covered: {len(topic_counts)} / 17")
    print(f"  Missing local PNGs: {missing_local_pngs}")
    if skipped_reasons:
        print(f"  Skipped breakdown: {dict(skipped_reasons)}")

    # Always write provenance sources.csv
    sources_path = (repo_root / args.sources_csv).resolve()
    with sources_path.open("w", newline="", encoding="utf-8") as handle:
        fieldnames = [
            "stem_id",
            "canonical_id",
            "paper",
            "source_ref",
            "topic_id",
            "difficulty_band",
            "part_count",
            "total_marks",
            "question_image_rel",
            "mark_scheme_image_rel",
            "export_schema",
        ]
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(sources_rows)
    print(f"  Provenance manifest written: {sources_path}")

    # Optionally copy ONLY student-facing question PNG crops (never mark schemes)
    copied_images = 0
    if args.copy_question_images:
        dest_root = (repo_root / args.copy_question_images).resolve()
        for row in sources_rows:
            rel = row["question_image_rel"]
            if not rel:
                continue
            src_img = asset_root / rel
            if not src_img.exists():
                continue
            dst_img = dest_root / rel
            dst_img.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src_img, dst_img)
            copied_images += 1
        print(f"  Copied {copied_images} student-facing question PNG crops to {dest_root}")

    if args.dry_run:
        if stems_rows:
            print("\nSample stem:", json.dumps(stems_rows[0], indent=2)[:500])
            print("Sample part:", json.dumps(parts_rows[0], indent=2)[:500])
            print("Sample secret:", json.dumps(secrets_rows[0], indent=2)[:600])
        print("\nDRY RUN complete (Supabase untouched).")
        return 0

    supabase_url = os.environ.get("SUPABASE_URL", "").strip()
    service_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not supabase_url or not service_key:
        print("ERROR: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env.", file=sys.stderr)
        return 1

    ignore_dups = not args.overwrite_existing
    postgrest_upsert(supabase_url, service_key, "question_stems", "id", stems_rows, ignore_duplicates=ignore_dups)
    postgrest_upsert(supabase_url, service_key, "question_parts", "id", parts_rows, ignore_duplicates=ignore_dups)
    postgrest_upsert(supabase_url, service_key, "question_part_secrets", "part_id", secrets_rows, ignore_duplicates=ignore_dups)

    print(
        f"\nLIVE IMPORT COMPLETE: {len(stems_rows)} stems, {len(parts_rows)} parts, {len(secrets_rows)} secrets "
        f"({'overwrote existing' if args.overwrite_existing else 'preserved existing curated rows'})."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
