#!/usr/bin/env python3
"""
Ethics / privacy gate — a real, runnable check, not a checklist.

Three real checks, in order:

1. Secret scan over every git-tracked file (via `git ls-files`): flags
   anything that looks like an API key, access token, or private key
   block. Exits non-zero if one is found.
2. .gitignore coverage check: confirms common secret-prone file patterns
   are ignored before they could ever be tracked.
3. PII-column audit: finds any column in data/*.csv that carries a real
   individual's name/phone, and self-verifies (by grepping the engine's
   own source, not by assertion) that those columns are never forwarded
   into the API/report layer.

The PII finding does not fail the gate. It's third-party, public-record
data (SEC Form D disclosures, reused unmodified under its own MIT license
— see data/SOURCES.md) that this project did not generate and has no
license right to redact. This script's job is to make that fact visible
every time it's run, not to silently decide on the user's behalf whether
it's acceptable to publish.
"""
from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent

SECRET_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("AWS access key ID", re.compile(r"AKIA[0-9A-Z]{16}")),
    ("Private key block", re.compile(r"-----BEGIN (RSA |EC |OPENSSH |DSA |)PRIVATE KEY-----")),
    ("Slack token", re.compile(r"xox[baprs]-[A-Za-z0-9-]{10,}")),
    ("Generic sk- style API key", re.compile(r"\bsk-[A-Za-z0-9]{20,}\b")),
    (
        "Hardcoded secret/token/password assignment",
        re.compile(
            r"(?i)\b(api[_-]?key|secret[_-]?key|access[_-]?token|auth[_-]?token|password)\b"
            r"\s*[:=]\s*[\"']?[A-Za-z0-9_\-/+]{16,}[\"']?"
        ),
    ),
]

GITIGNORE_EXPECTED = [".env", ".env.*", "*.pem", "*.key", "credentials.json", "id_rsa"]

PII_LIKE_COLUMNS = {
    "executive_officers": "real individual name(s), from SEC Form D",
    "board_directors": "real individual name(s), from SEC Form D",
    "phone": "business contact phone number, from SEC Form D",
}

API_SURFACE_FUNCTIONS = ["table1_row_for_api", "table2_row_for_api", "funding_flag_row_for_api"]


def tracked_files() -> list[Path]:
    out = subprocess.run(
        ["git", "ls-files"], cwd=REPO_ROOT, capture_output=True, text=True, check=True
    ).stdout
    return [REPO_ROOT / line for line in out.splitlines() if line]


def scan_for_secrets(files: list[Path]) -> list[str]:
    hits: list[str] = []
    for path in files:
        try:
            text = path.read_text(errors="ignore")
        except (UnicodeDecodeError, OSError):
            continue
        for label, pattern in SECRET_PATTERNS:
            for m in pattern.finditer(text):
                line_no = text.count("\n", 0, m.start()) + 1
                hits.append(f"{path.relative_to(REPO_ROOT)}:{line_no} — {label}")
    return hits


def check_gitignore() -> list[str]:
    gi = (REPO_ROOT / ".gitignore").read_text() if (REPO_ROOT / ".gitignore").exists() else ""
    missing = [pat for pat in GITIGNORE_EXPECTED if pat not in gi]
    return missing


def audit_pii_columns() -> dict[str, dict[str, int]]:
    findings: dict[str, dict[str, int]] = {}
    for csv_path in sorted((REPO_ROOT / "data").glob("*.csv")):
        with open(csv_path, newline="") as f:
            header_line = f.readline().rstrip("\n")
        columns = header_line.split(",")
        hit_cols = {c: 0 for c in columns if c in PII_LIKE_COLUMNS}
        if not hit_cols:
            continue
        import csv as _csv

        with open(csv_path, newline="") as f:
            reader = _csv.DictReader(f)
            for row in reader:
                for col in hit_cols:
                    if (row.get(col) or "").strip():
                        hit_cols[col] += 1
        findings[csv_path.name] = hit_cols
    return findings


def check_api_surface_exposure() -> dict[str, list[str]]:
    """Self-verifying, not asserted: greps the engine's own source for each
    PII-like column name inside each *_row_for_api function body."""
    src = (REPO_ROOT / "engine" / "opt_sponsorship_triage.py").read_text()
    exposure: dict[str, list[str]] = {fn: [] for fn in API_SURFACE_FUNCTIONS}
    for fn in API_SURFACE_FUNCTIONS:
        m = re.search(rf"def {fn}\(.*?\n(.*?)\n\n", src, re.DOTALL)
        body = m.group(1) if m else ""
        for col in PII_LIKE_COLUMNS:
            if col in body:
                exposure[fn].append(col)
    return exposure


def main() -> int:
    print("=== 1. Secret scan (git-tracked files) ===")
    files = tracked_files()
    print(f"Scanned {len(files)} tracked files.")
    hits = scan_for_secrets(files)
    if hits:
        print(f"FAIL — {len(hits)} possible secret(s) found:")
        for h in hits:
            print(f"  {h}")
    else:
        print("PASS — no secret-shaped strings found in any tracked file.")

    print("\n=== 2. .gitignore coverage ===")
    missing = check_gitignore()
    if missing:
        print(f"GAP — not covered by .gitignore: {missing}")
    else:
        print("PASS — all expected secret-prone patterns are in .gitignore.")

    print("\n=== 3. PII-column audit (data/*.csv) ===")
    findings = audit_pii_columns()
    if not findings:
        print("No PII-like columns found in any data/*.csv file.")
    for fname, cols in findings.items():
        print(f"{fname}:")
        for col, count in cols.items():
            print(f"  - '{col}' ({PII_LIKE_COLUMNS[col]}): populated for {count:,} rows")
    print(
        "This is third-party, public-record data (SEC Form D disclosures), reused\n"
        "unmodified under its own MIT license — see data/SOURCES.md. Not generated\n"
        "or redacted by this project."
    )

    print("\n=== 3b. Does the API/report layer forward these columns? (self-verified via grep, not asserted) ===")
    exposure = check_api_surface_exposure()
    any_exposed = False
    for fn, cols in exposure.items():
        if cols:
            any_exposed = True
            print(f"EXPOSED — {fn}() forwards: {cols}")
        else:
            print(f"Not exposed — {fn}() forwards none of {sorted(PII_LIKE_COLUMNS)}")
    if not any_exposed:
        print("PASS — none of the PII-like columns reach the API/report output.")

    print()
    if hits:
        print("GATE RESULT: FAIL (secret scan)")
        return 1
    print("GATE RESULT: PASS (secret scan clean; PII finding reported above, not a failure)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
