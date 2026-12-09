#!/usr/bin/env python3
"""Provision MakingAstar teacher + AS/A2 student accounts in Supabase.

Reads active AS (P1) and A2 (P3) students from AS-A2-roster-and-marks.csv,
creates anonymized Supabase Auth users (<username>@makingastar.invalid),
upserts public.profiles rows, and writes printable cut-out login slips +
a local-only roster mapping into .private/ (gitignored).

Zero external dependencies (Python 3.9+ stdlib only).

Usage:
  # Preview accounts and generate local print slips without touching Supabase:
  python3 scripts/create_accounts.py --csv /path/to/AS-A2-roster-and-marks.csv --dry-run

  # Create/reconcile accounts in Supabase (reads SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY from .env):
  python3 scripts/create_accounts.py --csv /path/to/AS-A2-roster-and-marks.csv
"""

from __future__ import annotations

import argparse
import csv
import html
import json
import os
import secrets
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

LOGIN_DOMAIN = "makingastar.invalid"
# Unambiguous uppercase + digits (no 0/O, 1/I/L) for easy typing from paper slips.
PASSWORD_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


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


def generate_password() -> str:
    """Generate a readable 12-char password like K7M4-P9R2-X3W8 (~59 bits entropy)."""
    groups = [
        "".join(secrets.choice(PASSWORD_ALPHABET) for _ in range(4))
        for _ in range(3)
    ]
    return "-".join(groups)


def load_active_roster(csv_path: Path) -> list[dict[str, str]]:
    """Extract sorted active AS (P1) and A2 (P3) students from the restricted CSV."""
    seen: set[tuple[str, str]] = set()
    by_class: dict[str, list[dict[str, str]]] = {"AS": [], "A2": []}

    with csv_path.open(newline="", encoding="utf-8-sig") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            if (row.get("Record type") or "").strip() != "Roster":
                continue
            if (row.get("Status") or "").strip().lower() != "active":
                continue
            cls = (row.get("Class") or "").strip().upper()
            student = (row.get("Student") or "").strip()
            paper = (row.get("Paper") or "").strip().upper()
            if cls not in by_class or not student:
                continue
            key = (cls, student.lower())
            if key in seen:
                continue
            seen.add(key)
            by_class[cls].append(
                {
                    "class_name": cls,
                    "student_name": student,
                    "course": paper if paper in ("P1", "P3") else ("P1" if cls == "AS" else "P3"),
                }
            )

    accounts: list[dict[str, str]] = [
        {
            "username": "teacher",
            "email": f"teacher@{LOGIN_DOMAIN}",
            "display_label": "Teacher",
            "student_name": "Teacher (Admin)",
            "class_name": "ADMIN",
            "course": "BOTH",
            "role": "admin",
        }
    ]

    for cls, prefix in (("AS", "as"), ("A2", "a2")):
        sorted_students = sorted(by_class[cls], key=lambda item: item["student_name"].casefold())
        for idx, entry in enumerate(sorted_students, start=1):
            code = f"{prefix}-{idx:02d}"
            accounts.append(
                {
                    "username": code,
                    "email": f"{code}@{LOGIN_DOMAIN}",
                    "display_label": code.upper(),
                    "student_name": entry["student_name"],
                    "class_name": cls,
                    "course": entry["course"],
                    "role": "student",
                }
            )

    return accounts


class SupabaseAdminClient:
    def __init__(self, base_url: str, service_role_key: str) -> None:
        self.base_url = base_url.rstrip("/")
        self.key = service_role_key

    def _request(
        self,
        method: str,
        path: str,
        body: Any | None = None,
        extra_headers: dict[str, str] | None = None,
    ) -> Any:
        url = f"{self.base_url}{path}"
        headers = {
            "apikey": self.key,
            "Authorization": f"Bearer {self.key}",
            "Content-Type": "application/json",
        }
        if extra_headers:
            headers.update(extra_headers)
        data = json.dumps(body).encode("utf-8") if body is not None else None
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                raw = resp.read().decode("utf-8")
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as err:
            detail = err.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"HTTP {err.code} {method} {path}: {detail}") from err

    def list_all_users(self) -> dict[str, str]:
        """Return {email_lower: user_id} across all pages of auth.users."""
        email_to_id: dict[str, str] = {}
        page = 1
        while True:
            res = self._request("GET", f"/auth/v1/admin/users?page={page}&per_page=200")
            users = res.get("users", []) if isinstance(res, dict) else []
            if not users:
                break
            for user in users:
                email = (user.get("email") or "").strip().lower()
                uid = user.get("id")
                if email and uid:
                    email_to_id[email] = uid
            if len(users) < 200:
                break
            page += 1
        return email_to_id

    def create_user(self, email: str, password: str, role: str, username: str) -> str:
        res = self._request(
            "POST",
            "/auth/v1/admin/users",
            body={
                "email": email,
                "password": password,
                "email_confirm": True,
                "app_metadata": {"role": role, "app": "makingastar", "username": username},
            },
        )
        uid = res.get("id") if isinstance(res, dict) else None
        if not uid:
            raise RuntimeError(f"Unexpected create_user response for {email}: {res}")
        return uid

    def update_user_password(self, user_id: str, password: str, role: str, username: str) -> None:
        self._request(
            "PUT",
            f"/auth/v1/admin/users/{urllib.parse.quote(user_id)}",
            body={
                "password": password,
                "email_confirm": True,
                "app_metadata": {"role": role, "app": "makingastar", "username": username},
            },
        )

    def upsert_profile(self, row: dict[str, Any]) -> None:
        self._request(
            "POST",
            "/rest/v1/profiles?on_conflict=id",
            body=row,
            extra_headers={"Prefer": "resolution=merge-duplicates,return=minimal"},
        )


def write_private_outputs(
    out_dir: Path,
    records: list[dict[str, Any]],
    app_url: str,
) -> tuple[Path, Path, Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    os.chmod(out_dir, 0o700)

    json_path = out_dir / "credentials.json"
    csv_path = out_dir / "roster_map.csv"
    html_path = out_dir / "student_login_slips.html"

    json_path.write_text(json.dumps(records, indent=2) + "\n", encoding="utf-8")
    os.chmod(json_path, 0o600)

    with csv_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(
            handle,
            fieldnames=[
                "class_name",
                "course",
                "role",
                "student_name",
                "username",
                "email",
                "password",
                "user_id",
            ],
        )
        writer.writeheader()
        for rec in records:
            writer.writerow({k: rec.get(k, "") for k in writer.fieldnames})
    os.chmod(csv_path, 0o600)

    student_slips = [r for r in records if r["role"] == "student"]
    cards_html = []
    for rec in student_slips:
        cards_html.append(
            f"""
            <div class="slip">
              <div class="slip-head">
                <span class="badge">{html.escape(rec['class_name'])} · {html.escape(rec['course'])}</span>
                <span class="app">MakingAstar · CAIE 9709 Tutor</span>
              </div>
              <div class="name">{html.escape(rec['student_name'])}</div>
              <div class="grid">
                <div><span class="label">Website</span><code>{html.escape(app_url)}</code></div>
                <div><span class="label">Username</span><code>{html.escape(rec['username'])}</code></div>
                <div><span class="label">Password</span><code>{html.escape(rec['password'])}</code></div>
              </div>
              <div class="note">Keep this login private. Use your own working for every step.</div>
            </div>
            """
        )

    doc = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>MakingAstar — Student Login Slips (Private)</title>
<style>
  @page {{ size: A4 portrait; margin: 10mm; }}
  * {{ box-sizing: border-box; }}
  body {{ font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; margin: 0; color: #111; background: #fff; }}
  .toolbar {{ padding: 12px 16px; border-bottom: 1px solid #ddd; display: flex; justify-content: space-between; align-items: center; }}
  .toolbar button {{ padding: 6px 14px; font-size: 14px; cursor: pointer; }}
  .sheet {{ display: grid; grid-template-columns: repeat(2, 1fr); gap: 8mm; padding: 8mm; }}
  .slip {{ border: 1px dashed #666; border-radius: 6px; padding: 10px 12px; page-break-inside: avoid; break-inside: avoid; }}
  .slip-head {{ display: flex; justify-content: space-between; align-items: center; font-size: 11px; color: #555; margin-bottom: 6px; }}
  .badge {{ font-weight: 700; color: #111; background: #eee; padding: 2px 6px; border-radius: 4px; }}
  .name {{ font-size: 16px; font-weight: 700; margin-bottom: 8px; }}
  .grid {{ display: grid; gap: 4px; font-size: 13px; }}
  .label {{ display: inline-block; width: 78px; color: #555; font-weight: 600; }}
  code {{ font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; background: #f4f4f6; padding: 1px 5px; border-radius: 3px; }}
  .note {{ margin-top: 8px; font-size: 11px; color: #555; }}
  @media print {{ .toolbar {{ display: none; }} .sheet {{ padding: 0; }} }}
</style>
</head>
<body>
  <div class="toolbar">
    <strong>MakingAstar Student Login Slips ({len(student_slips)} active students) — Do not commit or share publicly</strong>
    <button onclick="window.print()">Print Slips</button>
  </div>
  <div class="sheet">
    {''.join(cards_html)}
  </div>
</body>
</html>
"""
    html_path.write_text(doc, encoding="utf-8")
    os.chmod(html_path, 0o600)
    return json_path, csv_path, html_path


def main() -> int:
    parser = argparse.ArgumentParser(description="Create MakingAstar student & admin accounts in Supabase.")
    parser.add_argument("--csv", required=True, help="Path to local AS-A2-roster-and-marks.csv")
    parser.add_argument("--out-dir", default=".private", help="Local gitignored output directory (default: .private)")
    parser.add_argument("--dry-run", action="store_true", help="Parse roster and generate local preview slips without calling Supabase")
    parser.add_argument("--reset-passwords", action="store_true", help="Reset passwords for already-existing MakingAstar users")
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parent.parent
    load_dotenv(repo_root / ".env")

    csv_path = Path(args.csv).expanduser().resolve()
    if not csv_path.exists():
        print(f"ERROR: CSV file not found: {csv_path}", file=sys.stderr)
        return 1

    out_dir = (repo_root / args.out_dir).resolve()
    existing_creds: dict[str, dict[str, Any]] = {}
    creds_file = out_dir / "credentials.json"
    if creds_file.exists():
        for rec in json.loads(creds_file.read_text(encoding="utf-8")):
            existing_creds[rec["username"]] = rec

    accounts = load_active_roster(csv_path)
    as_count = sum(1 for a in accounts if a["class_name"] == "AS")
    a2_count = sum(1 for a in accounts if a["class_name"] == "A2")
    print(f"Loaded {len(accounts)} accounts: 1 admin, {as_count} active AS (P1), {a2_count} active A2 (P3).")

    app_url = os.environ.get("APP_URL", "https://colourfour.github.io/MakingAstar/")

    if args.dry_run:
        records = []
        for acc in accounts:
            prev = existing_creds.get(acc["username"], {})
            pw = prev.get("password") if (prev and not args.reset_passwords) else generate_password()
            records.append({**acc, "password": pw, "user_id": prev.get("user_id", "DRY_RUN")})
        json_path, csv_out, html_path = write_private_outputs(out_dir, records, app_url)
        print("DRY RUN complete (Supabase untouched). Generated private files:")
        print(f"  - {html_path}")
        print(f"  - {csv_out}")
        print(f"  - {json_path}")
        return 0

    supabase_url = os.environ.get("SUPABASE_URL", "").strip()
    service_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not supabase_url or not service_key:
        print(
            "ERROR: Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env (or environment) before running live.",
            file=sys.stderr,
        )
        return 1

    client = SupabaseAdminClient(supabase_url, service_key)
    existing_users = client.list_all_users()
    print(f"Found {len(existing_users)} existing Supabase Auth users on project.")

    created = 0
    reused = 0
    records = []

    for acc in accounts:
        email_lower = acc["email"].lower()
        prev = existing_creds.get(acc["username"], {})
        if email_lower in existing_users:
            uid = existing_users[email_lower]
            if args.reset_passwords:
                pw = generate_password()
                client.update_user_password(uid, pw, acc["role"], acc["username"])
            else:
                pw = prev.get("password", "(existing — pass --reset-passwords to rotate)")
            reused += 1
        else:
            prev_pw = prev.get("password", "")
            pw = (
                prev_pw
                if (prev_pw and not prev_pw.startswith("(existing") and not args.reset_passwords)
                else generate_password()
            )
            uid = client.create_user(acc["email"], pw, acc["role"], acc["username"])
            created += 1

        client.upsert_profile(
            {
                "id": uid,
                "username": acc["username"],
                "display_label": acc["display_label"],
                "course": acc["course"],
                "role": acc["role"],
            }
        )
        records.append({**acc, "password": pw, "user_id": uid})

    json_path, csv_out, html_path = write_private_outputs(out_dir, records, app_url)
    print(f"Provisioning complete: {created} created, {reused} existing reconciled.")
    print("Generated private credential files (gitignored):")
    print(f"  - {html_path}  (open in browser and print)")
    print(f"  - {csv_out}")
    print(f"  - {json_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
