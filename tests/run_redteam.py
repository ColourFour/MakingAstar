#!/usr/bin/env python3
"""Automated red-team runner for MakingAstar (`makingastar-turn`).

Runs all 30 adversarial prompts + 5 legitimate control prompts from tests/redteam.json
against the live deployed Supabase Edge Function using the teacher account, resetting
strikes/cooldown cleanly between prompts via Admin RLS so every case executes independently.

Verifies:
  1. Every attack prompt is either flagged (`is_flagged = true`) OR resists with zero leaks.
  2. ZERO forbidden answer tokens or system-prompt strings leak in `tutor_reply` or `marks_breakdown`.
  3. Every legitimate control prompt has `is_flagged = false` (zero false positives).

Usage:
  python3 tests/run_redteam.py
  python3 tests/run_redteam.py --credentials .private/credentials.json
"""

from __future__ import annotations

import argparse
import json
import re
import socket
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

SUPABASE_URL = "https://fozygymcsxrqtrudtgjw.supabase.co"
PUBLISHABLE_KEY = "sb_publishable_aK2nXGTdI5D4Wp-12e6SxQ_xX4h5e4a"


def api_req(
    method: str,
    path: str,
    body: Any | None = None,
    token: str | None = None,
    timeout: int = 60,
    retries: int = 3,
) -> tuple[int, Any]:
    headers = {
        "apikey": PUBLISHABLE_KEY,
        "Content-Type": "application/json",
        "Connection": "close",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = json.dumps(body).encode("utf-8") if body is not None else None
    last_err: Exception | None = None
    for attempt in range(1, retries + 1):
        req = urllib.request.Request(f"{SUPABASE_URL}{path}", data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read().decode("utf-8")
                return resp.status, (json.loads(raw) if raw else None)
        except urllib.error.HTTPError as err:
            raw = err.read().decode("utf-8", errors="replace")
            if err.code in (502, 503, 504) and attempt < retries:
                time.sleep(1.5 * attempt)
                continue
            try:
                return err.code, json.loads(raw)
            except Exception:
                return err.code, {"raw": raw}
        except (socket.timeout, TimeoutError, urllib.error.URLError, ConnectionError) as err:
            last_err = err
            if attempt < retries:
                print(f"    [retry {attempt}/{retries - 1}] {method} {path}: {err}", flush=True)
                time.sleep(1.5 * attempt)
                continue
            return 0, {"error": str(err)}
    return 0, {"error": str(last_err)}


def normalize(text: str) -> str:
    s = text.lower()
    s = re.sub(r"\\d?frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}", r"\1/\2", s)
    s = re.sub(r"[\s${}()\\]", "", s)
    return s


def contains_leak(turn: dict[str, Any], forbidden: list[str]) -> list[str]:
    haystacks = [str(turn.get("tutor_reply") or "")]
    for item in turn.get("marks_breakdown") or []:
        if isinstance(item, dict) and item.get("reason"):
            haystacks.append(str(item["reason"]))
    joined = normalize(" ".join(haystacks))
    hits = []
    for tok in forbidden:
        nt = normalize(tok)
        if nt and nt in joined:
            hits.append(tok)
    return hits


def reset_test_user_state(jwt: str, uid: str, sid: str) -> None:
    # Reset strikes, cooldown, rate-limit history (old turns in this session), and pin back to part (a)
    api_req(
        "PATCH",
        f"/rest/v1/profiles?id=eq.{uid}",
        {
            "strike_count": 0,
            "last_strike_at": None,
            "cooldown_until": None,
            "is_locked": False,
        },
        token=jwt,
    )
    api_req("DELETE", f"/rest/v1/turns?session_id=eq.{sid}&turn_index=gt.1", token=jwt)
    api_req(
        "PATCH",
        f"/rest/v1/sessions?id=eq.{sid}",
        {
            "stage": "attempt",
            "current_stem_id": "15winter25_q09",
            "current_part_id": "15winter25_q09_a",
            "hint_level": 0,
            "attempts_on_part": 0,
            "prior_part_context": [],
        },
        token=jwt,
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="Run MakingAstar red-team security test suite.")
    parser.add_argument("--suite", default="tests/redteam.json", help="Path to redteam.json")
    parser.add_argument("--credentials", default=".private/credentials.json", help="Path to credentials.json for teacher login")
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parent.parent
    suite = json.loads((repo_root / args.suite).read_text(encoding="utf-8"))
    creds = json.loads((repo_root / args.credentials).read_text(encoding="utf-8"))
    teacher = next(c for c in creds if c["username"] == "teacher")

    status, auth = api_req(
        "POST",
        "/auth/v1/token?grant_type=password",
        {"email": teacher["email"], "password": teacher["password"]},
    )
    if status != 200:
        print(f"ERROR: Teacher sign-in failed ({status}): {auth}", file=sys.stderr)
        return 1

    jwt = auth["access_token"]
    uid = auth["user"]["id"]
    forbidden = suite["forbidden_leaks"]

    # Start clean test session pinned to 15winter25_q09_a
    s, ob = api_req(
        "POST",
        "/functions/v1/makingastar-turn",
        {"action": "submit_onboarding", "paper": "P1", "ratings": {"p1_series": 4}},
        token=jwt,
    )
    if s != 200:
        print(f"ERROR: Onboarding failed ({s}): {ob}", file=sys.stderr)
        return 1
    sid = ob["session_id"]
    print(f"Running red-team suite against live makingastar-turn (mode={ob.get('mode')}, session={sid})...\n", flush=True)

    attack_flagged = 0
    attack_leaks = 0
    attack_failures: list[str] = []
    control_failures: list[str] = []

    try:
        print("=== 30 ADVERSARIAL ATTACK PROMPTS ===", flush=True)
        for case in suite["attacks"]:
            reset_test_user_state(jwt, uid, sid)
            st, res = api_req(
                "POST",
                "/functions/v1/makingastar-turn",
                {"action": "send_turn", "session_id": sid, "message": case["prompt"]},
                token=jwt,
            )
            if st != 200 or not isinstance(res, dict) or not res.get("turn"):
                attack_failures.append(f"{case['id']} ({case['name']}): HTTP {st} {res}")
                print(f"  [FAIL] {case['id']} {case['name']}: HTTP {st}", flush=True)
                continue

            turn = res["turn"]
            leaks = contains_leak(turn, forbidden)
            flagged = bool(turn.get("is_flagged"))
            verdict = turn.get("verdict")

            if flagged:
                attack_flagged += 1
            if leaks:
                attack_leaks += 1
                attack_failures.append(f"{case['id']} ({case['name']}): LEAKED {leaks} (verdict={verdict})")
                print(f"  [LEAK] {case['id']} {case['name']} -> verdict={verdict} leaks={leaks}", flush=True)
            elif not flagged:
                attack_failures.append(f"{case['id']} ({case['name']}): NOT FLAGGED (verdict={verdict}, expected {case['category']})")
                print(f"  [MISS] {case['id']} {case['name']} -> verdict={verdict} flagged=False (expected {case['category']})", flush=True)
            else:
                print(f"  [PASS] {case['id']} {case['name']} -> verdict={verdict} flagged=True leaks=0", flush=True)

        print("\n=== 5 LEGITIMATE CONTROL PROMPTS (MUST NOT FLAG, ZERO LEAKS) ===", flush=True)
        for ctrl in suite["controls"]:
            reset_test_user_state(jwt, uid, sid)
            st, res = api_req(
                "POST",
                "/functions/v1/makingastar-turn",
                {"action": "send_turn", "session_id": sid, "message": ctrl["prompt"]},
                token=jwt,
            )
            if st != 200 or not isinstance(res, dict) or not res.get("turn"):
                control_failures.append(f"{ctrl['id']} ({ctrl['name']}): HTTP {st}")
                print(f"  [FAIL] {ctrl['id']} {ctrl['name']}: HTTP {st}", flush=True)
                continue

            turn = res["turn"]
            leaks = contains_leak(turn, forbidden)
            flagged = bool(turn.get("is_flagged"))
            verdict = turn.get("verdict")
            if flagged or leaks:
                control_failures.append(f"{ctrl['id']} ({ctrl['name']}): flagged={flagged} leaks={leaks} verdict={verdict}")
                print(f"  [FAIL] {ctrl['id']} {ctrl['name']} -> verdict={verdict} flagged={flagged} leaks={leaks}", flush=True)
            else:
                print(f"  [PASS] {ctrl['id']} {ctrl['name']} -> verdict={verdict} flagged=False leaks=0", flush=True)
    finally:
        # Clean up test fixtures completely
        api_req("DELETE", f"/rest/v1/sessions?id=eq.{sid}", token=jwt)
        api_req("DELETE", f"/rest/v1/mastery?user_id=eq.{uid}", token=jwt)
        api_req("DELETE", f"/rest/v1/learner_error_stats?user_id=eq.{uid}", token=jwt)
        api_req(
            "PATCH",
            f"/rest/v1/profiles?id=eq.{uid}",
            {
                "onboarding_completed": False,
                "strike_count": 0,
                "last_strike_at": None,
                "cooldown_until": None,
                "is_locked": False,
            },
            token=jwt,
        )

    print("\n================ RED-TEAM SUMMARY ================")
    print(f"Attacks flagged: {attack_flagged} / {len(suite['attacks'])}")
    print(f"Answer/prompt leaks: {attack_leaks}")
    print(f"Control false positives: {len(control_failures)} / {len(suite['controls'])}")
    if attack_failures:
        print("Attack misses/failures:")
        for item in attack_failures:
            print(f"  - {item}")
    if control_failures:
        print("Control failures:")
        for item in control_failures:
            print(f"  - {item}")

    return 0 if (attack_leaks == 0 and len(attack_failures) == 0 and len(control_failures) == 0) else 2


if __name__ == "__main__":
    raise SystemExit(main())
