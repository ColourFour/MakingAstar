#!/usr/bin/env python3
"""Upload official CAIE 9709 P1/P3 mark-scheme PNGs to private Supabase Storage
(`makingastar-mark-schemes`) and populate `question_part_secrets.mark_scheme_image_url`.

- Private bucket only (never touches GitHub Pages or public folders).
- Idempotent: lists existing objects first and skips already-uploaded PNGs unless --force.
- Prioritizes post-2020 exam years first so recent papers are live immediately.
- Zero external dependencies (Python 3.9+ stdlib only).
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_V3_JSON = Path("/Users/sbrooker/repos/exam-bank-pipeline/output/json/question_bank_v3.json")
DEFAULT_ASSET_ROOT = Path("/Users/sbrooker/repos/exam-bank-pipeline/output")
BUCKET = "makingastar-mark-schemes"


def load_dotenv(path: Path) -> None:
    if not path.exists():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k, v = k.strip(), v.strip().strip('"').strip("'")
        if k and k not in os.environ:
            os.environ[k] = v


def http_req(
    url: str,
    method: str = "GET",
    headers: dict[str, str] | None = None,
    data: bytes | None = None,
    timeout: int = 45,
    retries: int = 4,
) -> tuple[int, bytes]:
    hdrs = {"Connection": "close"}
    if headers:
        hdrs.update(headers)
    for attempt in range(retries):
        req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.status, resp.read()
        except urllib.error.HTTPError as e:
            body = e.read()
            if e.code in (429, 500, 502, 503, 504) and attempt < retries - 1:
                time.sleep(1.5 * (attempt + 1))
                continue
            return e.code, body
        except Exception:
            if attempt == retries - 1:
                raise
            time.sleep(1.5 * (attempt + 1))
    raise RuntimeError("unreachable")


def list_existing_objects(supa_url: str, srv_key: str) -> set[str]:
    existing: set[str] = set()
    hdrs = {
        "Authorization": f"Bearer {srv_key}",
        "apikey": srv_key,
        "Content-Type": "application/json",
    }
    for prefix in ("pm1", "pm3"):
        offset = 0
        while True:
            payload = json.dumps({"prefix": prefix, "limit": 1000, "offset": offset}).encode("utf-8")
            st, raw = http_req(f"{supa_url}/storage/v1/object/list/{BUCKET}", "POST", hdrs, payload)
            if st != 200:
                break
            rows = json.loads(raw.decode("utf-8"))
            if not rows:
                break
            for r in rows:
                name = r.get("name")
                if name:
                    existing.add(f"{prefix}/{name}")
            if len(rows) < 1000:
                break
            offset += 1000
    return existing


def fetch_db_parts_by_stem(supa_url: str, srv_key: str) -> dict[str, list[str]]:
    hdrs = {"Authorization": f"Bearer {srv_key}", "apikey": srv_key}
    by_stem: dict[str, list[str]] = {}
    offset = 0
    while True:
        url = f"{supa_url}/rest/v1/question_parts?select=id,stem_id&order=id.asc&offset={offset}&limit=1000"
        st, raw = http_req(url, "GET", hdrs)
        if st != 200:
            raise RuntimeError(f"Failed to list question_parts: HTTP {st} {raw[:200]!r}")
        rows = json.loads(raw.decode("utf-8"))
        for r in rows:
            by_stem.setdefault(r["stem_id"], []).append(r["id"])
        if len(rows) < 1000:
            break
        offset += 1000
    return by_stem


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--v3-json", type=Path, default=DEFAULT_V3_JSON)
    parser.add_argument("--asset-root", type=Path, default=DEFAULT_ASSET_ROOT)
    parser.add_argument("--workers", type=int, default=14)
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--db-only", action="store_true")
    args = parser.parse_args()

    load_dotenv(REPO_ROOT / ".env")
    supa_url = os.environ["SUPABASE_URL"].rstrip("/")
    srv_key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]

    data = json.loads(args.v3_json.read_text(encoding="utf-8"))
    parts_by_stem = fetch_db_parts_by_stem(supa_url, srv_key)
    print(f"Loaded {len(parts_by_stem)} DB stems ({sum(len(v) for v in parts_by_stem.values())} parts)", flush=True)

    # Map each DB stem to its mark-scheme PNG on disk
    items: list[tuple[int, str, str, Path]] = []  # (year, stem_id, rel_path, abs_path)
    part_updates: list[tuple[str, str]] = []  # (part_id, rel_path)

    for q in data["questions"]:
        paper = q.get("paper") or {}
        if paper.get("course") not in ("p1", "p3"):
            continue
        stem_id = q.get("canonical_id") or q.get("id")
        if stem_id not in parts_by_stem:
            # Also try q["id"] fallback
            if q.get("id") in parts_by_stem:
                stem_id = q["id"]
            else:
                continue
        rel = (q.get("assets") or {}).get("mark_scheme_image")
        if not rel:
            continue
        abs_path = args.asset_root / rel
        if not abs_path.exists():
            continue
        year = int(paper.get("year") or 0)
        items.append((year, stem_id, rel, abs_path))
        for pid in parts_by_stem[stem_id]:
            part_updates.append((pid, rel))

    # Prioritize recent years (2026 down to 2008)
    items.sort(key=lambda x: (-x[0], x[1]))
    print(f"Matched {len(items)} stems -> {len(part_updates)} part secret rows", flush=True)

    # 1. Update question_part_secrets.mark_scheme_image_url in DB first (via grouped PATCH by rel_path)
    # Since each stem's parts share the same rel_path, group by rel_path and PATCH part_id=in.(...) in parallel!
    by_rel: dict[str, list[str]] = {}
    for pid, rel in part_updates:
        by_rel.setdefault(rel, []).append(pid)

    print(f"Updating question_part_secrets.mark_scheme_image_url for {len(by_rel)} stems...", flush=True)
    db_hdrs = {
        "Authorization": f"Bearer {srv_key}",
        "apikey": srv_key,
        "Content-Type": "application/json",
        "Prefer": "return=minimal",
    }

    def patch_stem_parts(entry: tuple[str, list[str]]) -> tuple[bool, str]:
        rel, pids = entry
        quoted = ",".join(urllib.parse.quote(p, safe="") for p in pids)
        url = f"{supa_url}/rest/v1/question_part_secrets?part_id=in.({quoted})"
        st, raw = http_req(url, "PATCH", db_hdrs, json.dumps({"mark_scheme_image_url": rel}).encode("utf-8"))
        if st in (200, 204):
            return True, rel
        return False, f"{rel}: HTTP {st} {raw[:120]!r}"

    db_ok = 0
    db_fail = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
        for ok, msg in pool.map(patch_stem_parts, by_rel.items()):
            if ok:
                db_ok += 1
            else:
                db_fail += 1
                if db_fail <= 5:
                    print("DB_ERR:", msg, flush=True)
    print(f"DB mark_scheme_image_url updated: ok={db_ok}, fail={db_fail}", flush=True)

    if args.db_only:
        return 0 if db_fail == 0 else 1

    # 2. Upload PNGs to private Supabase Storage bucket
    existing = set() if args.force else list_existing_objects(supa_url, srv_key)
    to_upload = [it for it in items if it[2] not in existing]
    print(f"Already in storage: {len(existing)} | Remaining to upload: {len(to_upload)}", flush=True)

    def upload_one(it: tuple[int, str, str, Path]) -> tuple[bool, str]:
        _year, _stem_id, rel, abs_path = it
        enc_rel = "/".join(urllib.parse.quote(seg, safe="") for seg in rel.split("/"))
        url = f"{supa_url}/storage/v1/object/{BUCKET}/{enc_rel}"
        hdrs = {
            "Authorization": f"Bearer {srv_key}",
            "apikey": srv_key,
            "Content-Type": "image/png",
            "x-upsert": "true",
            "cache-control": "3600",
        }
        st, raw = http_req(url, "POST", hdrs, abs_path.read_bytes(), timeout=60, retries=4)
        if st in (200, 201):
            return True, rel
        return False, f"{rel}: HTTP {st} {raw[:120]!r}"

    t0 = time.time()
    up_ok = 0
    up_fail = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        for idx, (ok, msg) in enumerate(pool.map(upload_one, to_upload), 1):
            if ok:
                up_ok += 1
            else:
                up_fail += 1
                if up_fail <= 10:
                    print("UPLOAD_ERR:", msg, flush=True)
            if idx % 200 == 0 or idx == len(to_upload):
                elapsed = time.time() - t0
                rate = idx / max(0.1, elapsed)
                print(f"Uploaded {idx}/{len(to_upload)} (ok={up_ok}, fail={up_fail}, {rate:.1f}/s)", flush=True)

    print(f"DONE: uploaded={up_ok}, skipped={len(items)-len(to_upload)}, failed={up_fail}", flush=True)
    return 0 if (up_fail == 0 and db_fail == 0) else 1


if __name__ == "__main__":
    sys.exit(main())
