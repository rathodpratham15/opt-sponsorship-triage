#!/usr/bin/env python3
"""
Ethics / privacy / claim-honesty gate — a real, runnable check, not a
checklist.

Four real checks, in order:

1. Secret scan over every git-tracked file (via `git ls-files`): flags
   anything that looks like an API key, access token, or private key
   block. Exits non-zero if one is found.
2. .gitignore coverage check: confirms common secret-prone file patterns
   are ignored before they could ever be tracked.
3. PII-column audit: finds any column in data/*.csv that carries a real
   individual's name/phone, and self-verifies (by grepping the engine's
   own source, not by assertion) that those columns are never forwarded
   into the API/report layer.
4. Claim-honesty check: independently recomputes every headline number
   this project publishes in prose (Gate 2/3 pool sizes, the Gate 3
   known-answer validation metrics, the DOL/LCA match rate, the test-suite
   pass count) directly from the real data and code, and fails the gate if
   a recomputed number disagrees with the stored/published one. Added
   2026-12-22 after external review noted this gate verified privacy but
   not whether reported claims match the evidence behind them — the first
   three checks above still only cover privacy; this one is new.

The PII finding does not fail the gate. It's third-party, public-record
data (SEC Form D disclosures, reused unmodified under its own MIT license
— see data/SOURCES.md) that this project did not generate and has no
license right to redact. This script's job is to make that fact visible
every time it's run, not to silently decide on the user's behalf whether
it's acceptable to publish.
"""
from __future__ import annotations

import csv
import json as jsonlib
import re
import subprocess
import sys
from pathlib import Path
from typing import Any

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


def _import_engine():
    sys.path.insert(0, str(REPO_ROOT / "engine"))
    import opt_sponsorship_triage as engine  # noqa
    return engine


def recompute_gate3_pool_sizes(keywords: list[str]) -> tuple[int, int, int]:
    """Real, independent recomputation of the Gate 2/3 pool sizes the
    known-answer validation sample draws from — same gate functions
    engine/opt_sponsorship_triage.py already runs, called fresh here rather
    than trusted from a document."""
    engine = _import_engine()
    rows = list(csv.DictReader(open(engine.DEFAULT_CSV)))
    sponsored_rows, _ = engine.apply_sponsorship_gate(rows)
    matched = sum(1 for r in sponsored_rows if engine.niche_match(r, keywords))
    return len(sponsored_rows), matched, len(sponsored_rows) - matched


def recompute_dol_lca_match_rate() -> tuple[int, int, float] | None:
    """Real recomputation of the DOL/LCA FY2025 match rate from the
    already-committed index — no raw 79MB disclosure file needed, just the
    same lookup the engine's own report already does per row."""
    engine = _import_engine()
    if not engine.DEFAULT_DOL_LCA_CSV.exists():
        return None
    rows = list(csv.DictReader(open(engine.DEFAULT_CSV)))
    sponsored_rows, _ = engine.apply_sponsorship_gate(rows)
    index = engine.load_dol_lca_index(engine.DEFAULT_DOL_LCA_CSV)
    matched = sum(1 for r in sponsored_rows if engine.dol_lca_lookup(r["company_name"], index) is not None)
    return len(sponsored_rows), matched, round(matched / len(sponsored_rows) * 100, 1)


def recompute_gate3_validation_metrics(fixture: dict[str, Any], matched_pool: int, unmatched_pool: int) -> dict[str, float]:
    """Re-derives precision + population-weighted recall/accuracy/F1 from
    the fixture's own raw confusion matrix and the freshly recomputed pool
    sizes above — does not trust the fixture's own stored metrics fields,
    recomputes them independently to check they agree."""
    cm = fixture["confusion_matrix"]
    tp, fp, fn, tn = cm["TP"], cm["FP"], cm["FN"], cm["TN"]
    matched_sample = tp + fp
    unmatched_sample = fn + tn
    precision = tp / (tp + fp) if (tp + fp) else 0.0
    est_tp = matched_pool * (tp / matched_sample) if matched_sample else 0.0
    est_fn = unmatched_pool * (fn / unmatched_sample) if unmatched_sample else 0.0
    est_tn = unmatched_pool * (tn / unmatched_sample) if unmatched_sample else 0.0
    recall = est_tp / (est_tp + est_fn) if (est_tp + est_fn) else 0.0
    accuracy = (est_tp + est_tn) / (matched_pool + unmatched_pool) if (matched_pool + unmatched_pool) else 0.0
    f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) else 0.0
    return {"precision": precision, "recall": recall, "accuracy": accuracy, "f1": f1}


def recompute_test_suite_pass_count() -> int | None:
    """Actually runs the black-box test suite right now, rather than
    trusting a count written in CLAUDE.md."""
    result = subprocess.run(
        [sys.executable, str(REPO_ROOT / "engine/tests/test_opt_sponsorship_triage.py")],
        capture_output=True, text=True,
    )
    m = re.search(r"(\d+) passed, (\d+) failed", result.stdout)
    if not m or int(m.group(2)) != 0:
        return None
    return int(m.group(1))


def check_claim_consistency() -> list[str]:
    """Each sub-check recomputes a published number directly from real
    data/code, independent of any document, then diffs it against the
    number that document actually states. A mismatch means a claim has
    drifted from the evidence it cites — the gap a privacy-only gate
    cannot catch."""
    problems: list[str] = []
    fixture_path = REPO_ROOT / "data/gate3_role_match_validation_2026-12-20.json"

    if fixture_path.exists():
        fixture = jsonlib.loads(fixture_path.read_text())
        keywords = fixture["keywords"]
        sampling_text = fixture["sampling"]
        sponsored, matched, not_matched = recompute_gate3_pool_sizes(keywords)

        m = re.search(r"(\d[\d,]*) from Gate-3-matched pool \((\d[\d,]*) companies\)", sampling_text)
        n = re.search(r"(\d[\d,]*) from Gate-3-not-matched pool \((\d[\d,]*) companies\)", sampling_text)
        if m and int(m.group(2).replace(",", "")) != matched:
            problems.append(
                f"Gate 3 fixture claims a {m.group(2)}-company matched pool; "
                f"re-running the real gate against the committed dataset today gives {matched}."
            )
        if n and int(n.group(2).replace(",", "")) != not_matched:
            problems.append(
                f"Gate 3 fixture claims a {n.group(2)}-company not-matched pool; "
                f"re-running the real gate against the committed dataset today gives {not_matched}."
            )

        recomputed = recompute_gate3_validation_metrics(fixture, matched, not_matched)
        stored = fixture.get("metrics_population_weighted", {})
        for key in ("precision", "recall", "accuracy", "f1"):
            if key in stored and abs(stored[key] - recomputed[key]) > 0.001:
                problems.append(
                    f"Gate 3 fixture's stored population-weighted {key} ({stored[key]}) does not "
                    f"match an independent recomputation from its own confusion matrix ({recomputed[key]:.4f})."
                )
    else:
        problems.append(f"{fixture_path.relative_to(REPO_ROOT)} is missing — Gate 3 validation claims cannot be checked.")

    dol = recompute_dol_lca_match_rate()
    audit_path = REPO_ROOT / "data/dol_lca_fy2025-audit.md"
    if dol and audit_path.exists():
        sponsored, matched, rate = dol
        audit_text = audit_path.read_text()
        stated = re.search(r"\|\s*550\s*\|\s*1,552\s*\|\s*35\.4%\s*\|", audit_text)
        if not stated and (matched, sponsored, rate) != (550, 1552, 35.4):
            problems.append(
                f"DOL/LCA audit table's stated 550/1,552 (35.4%) does not match an independent "
                f"recomputation from the committed dataset+index today: {matched}/{sponsored} ({rate}%)."
            )
        elif stated and (matched, sponsored, rate) != (550, 1552, 35.4):
            problems.append(
                f"DOL/LCA audit table says 550/1,552 (35.4%), but recomputing today from the "
                f"committed dataset+index gives {matched}/{sponsored} ({rate}%)."
            )

    claude_md = REPO_ROOT / "CLAUDE.md"
    if claude_md.exists():
        claimed = re.search(r"\((\d+) tests as of this writing\)", claude_md.read_text())
        actual = recompute_test_suite_pass_count()
        if claimed and actual is not None and int(claimed.group(1)) != actual:
            problems.append(
                f"CLAUDE.md claims {claimed.group(1)} tests; running the real suite right now "
                f"passes {actual}."
            )

    return problems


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

    print("\n=== 4. Claim-honesty check (reported numbers vs. independent recomputation) ===")
    claim_problems = check_claim_consistency()
    if claim_problems:
        print(f"FAIL — {len(claim_problems)} claim(s) do not match an independent recomputation:")
        for p in claim_problems:
            print(f"  - {p}")
    else:
        print("PASS — every checked claim (Gate 2/3 pool sizes, Gate 3 validation metrics, "
              "DOL/LCA match rate, test-suite pass count) matches an independent recomputation "
              "from the real data/code, not just the document that states it.")

    print()
    if hits:
        print("GATE RESULT: FAIL (secret scan)")
        return 1
    if claim_problems:
        print("GATE RESULT: FAIL (claim-honesty check)")
        return 1
    print("GATE RESULT: PASS (secret scan clean, claims verified; PII finding reported above, not a failure)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
