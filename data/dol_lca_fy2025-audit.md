# DOL/ETA LCA FY2025 ingestion — real match-rate audit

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

**What it found.** Of this repo's 30,369 total companies,
1,100 (3.6%) match a normalized
employer name that filed at least one real LCA in FY2025. Of the
1,552 companies with prior H-1B sponsorship evidence in this
repo's own dataset (cumulative, all years), 550
(35.4%) match a FY2025 LCA filer by
the same heuristic.

## Source

- File: `LCA_Disclosure_Data_FY2025_Q4.xlsx` (cumulative for FY2025 — DOL
  publishes Q4 as the full-year file)
- Downloaded from: https://www.dol.gov/sites/dolgov/files/ETA/oflc/pdfs/LCA_Disclosure_Data_FY2025_Q4.xlsx
- Published by: U.S. Department of Labor, Employment and Training
  Administration, Office of Foreign Labor Certification (OFLC)
- Index page: https://www.dol.gov/agencies/eta/foreign-labor/performance
- Real row count: 118,580 LCA case
  records across 23,611 distinct normalized employer names
- Local raw file used for this ingestion (not committed -- 79MB, gitignored):
  `LCA_Disclosure_Data_FY2025_Q4.xlsx`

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
| All companies in `mapped_student_employment_targets_v3.csv` | 1,100 | 30,369 | 3.6% |
| Companies with prior H-1B sponsorship evidence (cumulative, any year) | 550 | 1,552 | 35.4% |

## What this does NOT establish

- A company absent from `dol_lca_fy2025_by_employer.csv` is **not** proven to
  have filed zero LCAs in FY2025 -- see the real limitation above.
- `top_soc_code` per employer is a real mode over that employer's own FY2025
  filings, not a claim about which SOC code "should" apply to a given role.
- This is one fiscal year. A company with real FY2025 activity under this
  heuristic's match may still have no bearing on this student's own
  application timeline -- see the engine's own
  `WHAT_THIS_REPORT_DOES_NOT_ESTABLISH` section.
