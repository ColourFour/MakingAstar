#!/usr/bin/env python3
"""Seed initial MakingAstar mastery & recurring-error priors from Drive's AS-A2-roster-and-marks.csv.

Matches student names locally via .private/roster_map.csv to their anonymized Supabase user_id
(zero student PII is sent to Supabase). Leaves profiles.onboarding_completed = false and
mastery.self_rating = null so Session 1 still collects student self-ratings and blends them
70% historical evidence / 30% self-rating.

Usage:
  # Dry-run preview (prints topic coverage & aggregate stats, never modifies Supabase):
  python3 scripts/seed_prior_profiles.py --csv /path/to/AS-A2-roster-and-marks.csv --dry-run

  # Live upsert into Supabase (reads SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY from .env):
  python3 scripts/seed_prior_profiles.py --csv /path/to/AS-A2-roster-and-marks.csv
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import re
import sys
import urllib.error
import urllib.request
from collections import defaultdict
from pathlib import Path
from typing import Any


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


def map_csv_topic_to_syllabus_id(paper: str, topic: str, skill: str = "") -> str | None:
    """Map granular gradebook topic/skill text to one of the 17 canonical public.topics IDs."""
    text = f"{topic} {skill}".lower()

    if paper == "P1":
        if any(k in text for k in ("sector", "arc", "radian", "segment", "annular", "chord", "circular measure", "central angle")):
            return "p1_circular_measure"
        if any(k in text for k in ("integrat", "antiderivative", "area under", "area between", "area with", "curve from gradient", "curve reconstruction", "initial condition", "volume of revolution", "reverse chain")):
            return "p1_integration"
        if any(k in text for k in ("differentiat", "derivative", "gradient of a normal", "tangent equation", "tangent line", "stationary", "increasing interval", "decreasing", "monotonic", "related rates", "chain-rule", "chain rule", "local maximum", "minimum gradient")):
            return "p1_differentiation"
        if any(k in text for k in ("binomial", "progression", "series", "ap / gp", "coefficient extraction", "percentage modelling")):
            return "p1_series"
        if any(k in text for k in ("sine", "cosine", "tangent as a quotient", "complementary tangent", "trig")):
            return "p1_trigonometry"
        if any(k in text for k in ("circle equation", "circle tangency", "coordinate geometry", "parallelogram", "curve-line", "curve and axis", "intersections | tangency")):
            return "p1_coordinate_geometry"
        if any(k in text for k in ("function", "inverse", "domain", "range", "transformation", "composite")):
            return "p1_functions"
        if any(k in text for k in ("completing the square", "quadratic", "discriminant", "inequalit", "algebra", "fractional and negative powers")):
            return "p1_quadratics"
        if any(k in text for k in ("triangle", "shaded area", "plate perimeter", "radius from area", "angle between tangents", "tangent perimeter")):
            return "p1_circular_measure"
        return None

    if paper == "P3":
        if any(k in text for k in ("complex", "argand", "conjugate", "modulus and principal argument", "exponential form and argument", "argument condition", "circular locus", "shaded circular region", "locus and minimum modulus", "powers and positive real", "geometric transformation")):
            return "p3_complex_numbers"
        if any(k in text for k in ("vector", "angle between lines", "intersection of vector", "intersection of two lines", "point on line")):
            return "p3_vectors"
        if any(k in text for k in ("differential equation", "separable", "separate variables", "limiting population", "long-term behaviour", "model derivation")):
            return "p3_differential_equations"
        if any(k in text for k in ("iteration", "fixed-point", "fixed point", "sign-change", "root lies in an interval", "numerical solution")):
            return "p3_numerical_solution_of_equations"
        if any(k in text for k in ("integrat", "volume of revolution")):
            return "p3_integration"
        if any(k in text for k in ("differentiat", "parametric", "implicit", "quotient rule", "stationary")):
            return "p3_differentiation"
        if any(k in text for k in ("trig", "sine", "cosine")):
            return "p3_trigonometry"
        if any(k in text for k in ("logarithm", "exponential", "ln")):
            return "p3_logarithmic_and_exponential_functions"
        if any(k in text for k in ("partial fraction", "binomial", "modulus equation", "modulus inequalit", "algebra", "polynomial", "factor theorem", "coordinate geometry", "functions and domain")):
            return "p3_algebra"
        return None

    return None


def infer_error_type(mark_detail: str, topic: str, skill: str) -> str | None:
    """Conservatively map historical lost-mark notes onto the strict 6-value error enum."""
    combined = f"{mark_detail} {topic} {skill}".lower()
    if any(k in combined for k in ("proof", "show that", "justif", "sign-change")):
        return "incomplete_proof"
    if any(k in combined for k in ("round", "3 sf", "exact", "form", "accuracy")):
        return "rounding_or_form"
    if any(k in combined for k in ("domain", "validity", "condition", "positive", "range", "branch")):
        return "missing_condition"
    # Check mark-type notation like "M0" vs "A0"
    if re.search(r"\bm0\b", combined):
        return "method_choice"
    if re.search(r"\ba0\b", combined):
        return "algebra_slip"
    if re.search(r"\bb0\b", combined):
        return "concept_gap"
    return None


def safe_float(val: str | None) -> float | None:
    if val is None:
        return None
    s = val.strip()
    if not s:
        return None
    try:
        return float(s)
    except ValueError:
        return None


def postgrest_upsert(base_url: str, service_key: str, table: str, on_conflict: str, rows: list[dict[str, Any]]) -> None:
    if not rows:
        return
    url = f"{base_url.rstrip('/')}/rest/v1/{table}?on_conflict={on_conflict}"
    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates,return=minimal",
    }
    # Batch in chunks of 200
    for i in range(0, len(rows), 200):
        chunk = rows[i : i + 200]
        req = urllib.request.Request(
            url,
            data=json.dumps(chunk).encode("utf-8"),
            headers=headers,
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=25) as resp:
                resp.read()
        except urllib.error.HTTPError as err:
            detail = err.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"HTTP {err.code} upserting {table}: {detail}") from err


def main() -> int:
    parser = argparse.ArgumentParser(description="Seed initial MakingAstar learner priors from Drive CSV.")
    parser.add_argument("--csv", required=True, help="Path to local AS-A2-roster-and-marks.csv")
    parser.add_argument("--roster-map", default=".private/roster_map.csv", help="Path to private roster_map.csv")
    parser.add_argument("--dry-run", action="store_true", help="Compute priors and print aggregate summary only")
    parser.add_argument("--skip-errors", action="store_true", help="Seed mastery scores only without learner_error_stats")
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parent.parent
    load_dotenv(repo_root / ".env")

    csv_path = Path(args.csv).expanduser().resolve()
    roster_map_path = (repo_root / args.roster_map).resolve()
    if not csv_path.exists():
        print(f"ERROR: CSV not found: {csv_path}", file=sys.stderr)
        return 1
    if not roster_map_path.exists():
        print(f"ERROR: roster_map.csv not found: {roster_map_path}. Run create_accounts.py first.", file=sys.stderr)
        return 1

    # Load local name -> (user_id, course) map (never written to Git or Supabase with names)
    student_lookup: dict[tuple[str, str], dict[str, str]] = {}
    with roster_map_path.open(newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            if row.get("role") != "student":
                continue
            key = (row["class_name"].strip().upper(), row["student_name"].strip().casefold())
            student_lookup[key] = row

    # Aggregate historical marks per (user_id, syllabus_topic_id)
    topic_scores: dict[tuple[str, str], list[float]] = defaultdict(lambda: [0.0, 0.0])  # [earned, max]
    error_counts: dict[tuple[str, str, str], int] = defaultdict(int)
    unmapped_topics: set[tuple[str, str]] = set()
    matched_rows = 0

    with csv_path.open(newline="", encoding="utf-8-sig") as handle:
        for row in csv.DictReader(handle):
            if (row.get("Record type") or "").strip() not in ("Question", "Part"):
                continue
            cls = (row.get("Class") or "").strip().upper()
            student = (row.get("Student") or "").strip().casefold()
            paper = (row.get("Paper") or "").strip().upper()
            if (cls, student) not in student_lookup:
                continue

            # Ignore teacher-directed non-submission zeros for math mastery inference
            status = (row.get("Status") or "").strip().lower()
            if "non-submission" in status or "missing" in status or "absent" in status:
                continue

            score = safe_float(row.get("Score"))
            maximum = safe_float(row.get("Maximum"))
            if score is None or maximum is None or maximum <= 0:
                continue

            topic = (row.get("Topic") or "").strip()
            skill = (row.get("Skill") or "").strip()
            syllabus_id = map_csv_topic_to_syllabus_id(paper, topic, skill)
            if not syllabus_id:
                if topic:
                    unmapped_topics.add((paper, topic))
                continue

            uid = student_lookup[(cls, student)]["user_id"]
            topic_scores[(uid, syllabus_id)][0] += max(0.0, min(score, maximum))
            topic_scores[(uid, syllabus_id)][1] += maximum
            matched_rows += 1

            # Track recurring lost-mark error types conservatively
            if not args.skip_errors and score < maximum:
                err_type = infer_error_type(row.get("Mark type detail") or "", topic, skill)
                if err_type:
                    error_counts[(uid, syllabus_id, err_type)] += 1

    mastery_rows: list[dict[str, Any]] = []
    for (uid, topic_id), (earned, maximum) in sorted(topic_scores.items()):
        if maximum <= 0:
            continue
        pct = earned / maximum
        # Scale to [1.0, 9.2] so prior reflects real evidence while leaving headroom
        prior_score = round(min(9.2, max(1.0, pct * 10.0)), 2)
        mastery_rows.append(
            {
                "user_id": uid,
                "topic_id": topic_id,
                "score": prior_score,
                "self_rating": None,
                "unaided_correct": 0,
                "total_attempts": 0,
                "total_hints": 0,
                "transfer_success": 0,
                "transfer_attempts": 0,
            }
        )

    error_rows: list[dict[str, Any]] = []
    for (uid, topic_id, err_type), cnt in sorted(error_counts.items()):
        # Cap historical error seeds at 3 so fresh tutor evidence quickly adapts
        error_rows.append(
            {
                "user_id": uid,
                "topic_id": topic_id,
                "error_type": err_type,
                "occurrences": min(3, cnt),
            }
        )

    distinct_students = len({r["user_id"] for r in mastery_rows})
    distinct_topics = sorted({r["topic_id"] for r in mastery_rows})
    print(f"Parsed {matched_rows} graded question/part rows across {distinct_students} active students.")
    print(f"Prepared {len(mastery_rows)} mastery prior rows across {len(distinct_topics)} topics: {distinct_topics}")
    print(f"Prepared {len(error_rows)} conservative learner_error_stats prior rows.")
    if unmapped_topics:
        print(f"Unmapped/generic CSV topics skipped ({len(unmapped_topics)}): {sorted(unmapped_topics)[:10]}")

    if args.dry_run:
        print("DRY RUN complete (Supabase untouched).")
        return 0

    if any(r["user_id"] == "DRY_RUN" for r in mastery_rows):
        print("ERROR: roster_map.csv still has DRY_RUN user_ids. Re-run create_accounts.py live first.", file=sys.stderr)
        return 1

    supabase_url = os.environ.get("SUPABASE_URL", "").strip()
    service_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not supabase_url or not service_key:
        print("ERROR: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env.", file=sys.stderr)
        return 1

    postgrest_upsert(supabase_url, service_key, "mastery", "user_id,topic_id", mastery_rows)
    if error_rows:
        postgrest_upsert(supabase_url, service_key, "learner_error_stats", "user_id,topic_id,error_type", error_rows)

    print(f"LIVE SEED COMPLETE: upserted {len(mastery_rows)} mastery rows and {len(error_rows)} error stat rows.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
