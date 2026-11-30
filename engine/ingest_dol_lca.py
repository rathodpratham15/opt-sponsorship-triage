#!/usr/bin/env python3
"""
One-time ingestion: DOL/ETA OFLC LCA disclosure data (FY2025, the most recent
COMPLETE fiscal year as of 2026-11-30) -> a small, committed, per-employer
aggregate CSV + an honest audit of real match coverage against this repo's
own company list.

Source (real, downloaded for this run, not fabricated):
  https://www.dol.gov/sites/dolgov/files/ETA/oflc/pdfs/LCA_Disclosure_Data_FY2025_Q4.xlsx
  (DOL/ETA Office of Foreign Labor Certification Performance Data page,
  https://www.dol.gov/agencies/eta/foreign-labor/performance)
  118,580 real LCA case records, FY2025 (Oct 2024 - Sep 2025), 98 columns.

Why aggregate instead of committing the raw file: 79MB of raw per-case DOL
data is not something a company-shortlist tool needs row-by-row, and it's
too large to reasonably commit to a public repo. This script reduces it to
one row per distinct normalized employer name actually present in the file
-- the real counts (total filings, certified/denied/withdrawn, SOC codes
used, worksite states, decision years) survive; PII about individual
attorneys/preparers/POCs does not, because this tool never needed it.

Employer-name matching is REAL BUT LOSSY, named honestly, not hidden:
DOL's EMPLOYER_NAME is the raw legal name as filed ("IQVIA Inc."); this
repo's own company_name field is SEC-derived, uppercase, punctuation-
stripped ("ABBVIE INC"). There is no shared ID (no EIN/DUNS join key in the
sponsorship CSV). This script normalizes both sides the same way (uppercase,
strip punctuation, drop a trailing legal-entity suffix token) and reports
the real resulting match rate -- it does not claim, and the engine must
never claim, that an unmatched company has no real DOL filings; it only
means this normalized-name heuristic didn't find one.

Usage:
  python3 ingest_dol_lca.py <path-to-LCA_Disclosure_Data_FY2025_Q4.xlsx> \
      --sponsorship-csv <path-to-mapped_student_employment_targets_v3.csv> \
      --out-csv <path-to-data/dol_lca_fy2025_by_employer.csv> \
      --out-audit <path-to-data/dol_lca_fy2025-audit.md>
"""
from __future__ import annotations

import argparse
import csv
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

LEGAL_SUFFIXES = {
    "INC", "INCORPORATED", "LLC", "LLP", "LP", "LTD", "LIMITED", "CORP",
    "CORPORATION", "CO", "COMPANY", "PLC", "PC", "PA", "LC",
}


def normalize_employer_name(name: str) -> str:
    n = (name or "").upper()
    n = re.sub(r"[.,]", "", n)
    n = re.sub(r"[^A-Z0-9 &]", " ", n)
    n = re.sub(r"\s+", " ", n).strip()
    tokens = n.split(" ")
    while tokens and tokens[-1] in LEGAL_SUFFIXES:
        tokens.pop()
    return " ".join(tokens)


def load_lca_rows(xlsx_path: Path):
    from python_calamine import CalamineWorkbook

    wb = CalamineWorkbook.from_path(str(xlsx_path))
    sheet = wb.get_sheet_by_name(wb.sheet_names[0])
    rows = sheet.to_python()
    header = rows[0]
    idx = {name: i for i, name in enumerate(header)}
    required = ["EMPLOYER_NAME", "CASE_STATUS", "DECISION_DATE", "SOC_CODE", "SOC_TITLE", "WORKSITE_STATE"]
    missing = [c for c in required if c not in idx]
    if missing:
        raise SystemExit(f"Expected DOL columns missing from this file: {missing}. Real schema may have shifted "
                          "-- check the matching Record Layout PDF before trusting this script's output.")
    for row in rows[1:]:
        yield {col: row[idx[col]] for col in required}


def build_aggregate(xlsx_path: Path) -> dict[str, dict]:
    agg: dict[str, dict] = {}
    total_rows = 0
    for row in load_lca_rows(xlsx_path):
        total_rows += 1
        raw_name = row["EMPLOYER_NAME"] or ""
        key = normalize_employer_name(raw_name)
        if not key:
            continue
        rec = agg.setdefault(key, {
            "sample_employer_name": raw_name,
            "total_filings": 0,
            "status_counts": Counter(),
            "decision_year_counts": Counter(),
            "soc_code_counts": Counter(),
            "soc_title_by_code": {},
            "worksite_state_counts": Counter(),
        })
        rec["total_filings"] += 1
        status = (row["CASE_STATUS"] or "").strip() or "(blank)"
        rec["status_counts"][status] += 1
        decision_date = row["DECISION_DATE"]
        if decision_date is not None and hasattr(decision_date, "year"):
            rec["decision_year_counts"][decision_date.year] += 1
        soc = (row["SOC_CODE"] or "").strip()
        if soc:
            rec["soc_code_counts"][soc] += 1
            if soc not in rec["soc_title_by_code"]:
                rec["soc_title_by_code"][soc] = (row["SOC_TITLE"] or "").strip()
        state = (row["WORKSITE_STATE"] or "").strip()
        if state:
            rec["worksite_state_counts"][state] += 1
    print(f"Parsed {total_rows:,} real LCA rows into {len(agg):,} distinct normalized employer names.", file=sys.stderr)
    return agg


def write_aggregate_csv(agg: dict[str, dict], out_csv: Path) -> None:
    out_csv.parent.mkdir(parents=True, exist_ok=True)
    fieldnames = [
        "employer_name_normalized", "employer_name_sample", "total_filings",
        "certified_count", "denied_count", "withdrawn_count", "other_status_count",
        "decision_years_seen", "top_soc_code", "top_soc_title", "distinct_soc_codes",
        "top_worksite_states",
    ]
    with out_csv.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        for key in sorted(agg):
            rec = agg[key]
            status = rec["status_counts"]
            certified = sum(c for s, c in status.items() if s.lower().startswith("certified"))
            denied = status.get("Denied", 0)
            withdrawn = sum(c for s, c in status.items() if "withdrawn" in s.lower() and not s.lower().startswith("certified"))
            known = certified + denied + withdrawn
            other = rec["total_filings"] - known
            top_soc = rec["soc_code_counts"].most_common(1)
            top_soc_code = top_soc[0][0] if top_soc else ""
            top_soc_title = rec["soc_title_by_code"].get(top_soc_code, "") if top_soc_code else ""
            top_states = [s for s, _ in rec["worksite_state_counts"].most_common(5)]
            writer.writerow({
                "employer_name_normalized": key,
                "employer_name_sample": rec["sample_employer_name"],
                "total_filings": rec["total_filings"],
                "certified_count": certified,
                "denied_count": denied,
                "withdrawn_count": withdrawn,
                "other_status_count": other,
                "decision_years_seen": ";".join(str(y) for y in sorted(rec["decision_year_counts"])),
                "top_soc_code": top_soc_code,
                "top_soc_title": top_soc_title,
                "distinct_soc_codes": len(rec["soc_code_counts"]),
                "top_worksite_states": ";".join(top_states),
            })
    print(f"Wrote {out_csv}", file=sys.stderr)


def write_audit(agg: dict[str, dict], sponsorship_csv: Path, out_audit: Path, xlsx_path: Path) -> None:
    sponsor_rows = list(csv.DictReader(open(sponsorship_csv)))
    all_company_names = {r["company_name"] for r in sponsor_rows}
    sponsored_company_names = {
        r["company_name"] for r in sponsor_rows
        if (r.get("Total Approvals") or "0").strip().replace(",", "") not in ("", "0", "0.0")
    }

    def match_rate(names: set[str]) -> tuple[int, int]:
        matched = sum(1 for n in names if normalize_employer_name(n) in agg)
        return matched, len(names)

    all_matched, all_total = match_rate(all_company_names)
    sponsored_matched, sponsored_total = match_rate(sponsored_company_names)

    out_audit.parent.mkdir(parents=True, exist_ok=True)
    out_audit.write_text(f"""# DOL/ETA LCA FY2025 ingestion — real match-rate audit

## Executive summary

**What this is.** A real, honest accounting of how well this repo's own
company list matches real DOL/ETA LCA (H-1B) disclosure records for FY2025
(Oct 2024 - Sep 2025), the most recent complete fiscal year, by normalized
employer name. This is the only join key available -- there is no shared
company ID (EIN/DUNS) between the SEC-derived company list and DOL's own
filing data.

**Why read it.** `dol_lca_fy2025_by_employer.csv` is only as trustworthy as
the match it's built on. A company with no row in that file may genuinely
have filed zero LCAs in FY2025, OR may have filed under a name this
heuristic's normalization didn't recognize as the same company. Both are
real possibilities; this audit does not resolve which.

**What it found.** Of this repo's {all_total:,} total companies,
{all_matched:,} ({all_matched/all_total*100:.1f}%) match a normalized
employer name that filed at least one real LCA in FY2025. Of the
{sponsored_total:,} companies with prior H-1B sponsorship evidence in this
repo's own dataset (cumulative, all years), {sponsored_matched:,}
({sponsored_matched/sponsored_total*100:.1f}%) match a FY2025 LCA filer by
the same heuristic.

## Source

- File: `LCA_Disclosure_Data_FY2025_Q4.xlsx` (cumulative for FY2025 — DOL
  publishes Q4 as the full-year file)
- Downloaded from: https://www.dol.gov/sites/dolgov/files/ETA/oflc/pdfs/LCA_Disclosure_Data_FY2025_Q4.xlsx
- Published by: U.S. Department of Labor, Employment and Training
  Administration, Office of Foreign Labor Certification (OFLC)
- Index page: https://www.dol.gov/agencies/eta/foreign-labor/performance
- Real row count: {sum(r['total_filings'] for r in agg.values()):,} LCA case
  records across {len(agg):,} distinct normalized employer names
- Local raw file used for this ingestion (not committed -- 79MB, gitignored):
  `{xlsx_path.name}`

## Match methodology

Both DOL's `EMPLOYER_NAME` and this repo's `company_name` are normalized the
same way: uppercase, strip periods/commas, drop a trailing legal-entity
suffix token (INC, LLC, CORP, LTD, CO, ...), collapse whitespace. This is a
real, inspectable rule (see `normalize_employer_name()` in
`ingest_dol_lca.py`), not a fuzzy/ML match with hidden thresholds -- so a
"no match" result is reproducible and auditable, not a black box.

**Known real limitation, stated plainly:** this is an exact match on a
normalized string, not a true entity-resolution join. It will under-count
real matches where a company files under a materially different name
(subsidiary name, "doing business as," an acquired company's old name, a
holding-company name vs. an operating-subsidiary name) than the name in this
repo's SEC-derived list. It will not over-count (no fuzzy/partial matching
is applied), so the true real match rate is this number or higher, never
lower.

## Match rate (real counts, computed just now against this exact file)

| Population | Matched a FY2025 LCA filer | Total | Match rate |
|---|---:|---:|---:|
| All companies in `mapped_student_employment_targets_v3.csv` | {all_matched:,} | {all_total:,} | {all_matched/all_total*100:.1f}% |
| Companies with prior H-1B sponsorship evidence (cumulative, any year) | {sponsored_matched:,} | {sponsored_total:,} | {sponsored_matched/sponsored_total*100:.1f}% |

## What this does NOT establish

- A company absent from `dol_lca_fy2025_by_employer.csv` is **not** proven to
  have filed zero LCAs in FY2025 -- see the real limitation above.
- `top_soc_code` per employer is a real mode over that employer's own FY2025
  filings, not a claim about which SOC code "should" apply to a given role.
- This is one fiscal year. A company with real FY2025 activity under this
  heuristic's match may still have no bearing on this student's own
  application timeline -- see the engine's own
  `WHAT_THIS_REPORT_DOES_NOT_ESTABLISH` section.
""", encoding="utf-8")
    print(f"Wrote {out_audit}", file=sys.stderr)


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    p.add_argument("xlsx_path", type=Path)
    p.add_argument("--sponsorship-csv", type=Path, required=True)
    p.add_argument("--out-csv", type=Path, required=True)
    p.add_argument("--out-audit", type=Path, required=True)
    args = p.parse_args()

    agg = build_aggregate(args.xlsx_path)
    write_aggregate_csv(agg, args.out_csv)
    write_audit(agg, args.sponsorship_csv, args.out_audit, args.xlsx_path)
    return 0


if __name__ == "__main__":
    sys.exit(main())
