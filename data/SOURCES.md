# Data sources

## `mapped_student_employment_targets_v3.csv`

Produced by **80 Days to Stay**, a volunteer initiative led by **Nik Bear Brown**
(Humanitarians AI, a 501(c)(3)) that cross-references SEC Form D funding
filings against DOL/H-1B sponsorship records and USCIS approval/denial data to
identify funded companies with a history of sponsoring international talent.
Project page: https://github.com/nikbearbrown/80-Days-to-Stay

Licensed MIT (Copyright (c) 2025 Nik Bear Brown) — the license file as
published alongside this dataset is reproduced verbatim at
[`80-DAYS-TO-STAY-LICENSE`](./80-DAYS-TO-STAY-LICENSE).

This file is reused here unmodified except for being copied into this repo's
flat `data/` layout. It is third-party data, not this project's own research,
and its per-company "Total Approvals" / "Total Denials" figures are
**cumulative, not per-year** — see the engine's own `WHAT_THIS_REPORT_DOES_NOT_ESTABLISH`
section for what that does and doesn't let this tool claim.

## `soc_occupation_compact.csv`

A compact extract built from the U.S. Bureau of Labor Statistics' Occupational
Employment and Wage Statistics (OEWS, 2024 national estimates) and O*NET
occupational data — both U.S. federal government works, which are not subject
to copyright in the United States (17 U.S.C. § 105). No additional license
applies. Columns used here: O*NET-SOC code, title, O*NET job zone, OEWS
employment/wage figures, and a derived `cognitive_pivot_score` (an average of
selected O*NET reasoning/judgment/systems ability and skill level scores).

## `dol_lca_fy2025_by_employer.csv`

A real per-employer aggregate built from the U.S. Department of Labor's own
primary-source LCA (Labor Condition Application / H-1B, H-1B1, E-3)
disclosure data for FY2025 (Oct 2024 - Sep 2025, the most recent complete
fiscal year as of this writing) — a U.S. federal government work, not
subject to copyright. Published by DOL/ETA's Office of Foreign Labor
Certification at https://www.dol.gov/agencies/eta/foreign-labor/performance;
the exact file ingested was
`LCA_Disclosure_Data_FY2025_Q4.xlsx` (118,580 real LCA case records).

Built by `engine/ingest_dol_lca.py`, which reduces the raw per-case file
(79MB, not committed here) to one row per distinct normalized employer name:
real filing counts, case-status breakdown, top SOC code, decision years, and
worksite states. Attorney/preparer/point-of-contact PII in the raw file is
dropped — this tool never needed it.

**Read `dol_lca_fy2025-audit.md` before trusting a match (or its absence).**
The join between this file and `mapped_student_employment_targets_v3.csv` is
real but lossy — exact normalized-employer-name matching, no shared ID
(EIN/DUNS) between the two datasets — and that audit reports the real match
rate (35.4% of this repo's sponsored companies, as of this ingestion) rather
than asserting full coverage. A company absent from this file is *not*
proven to have filed zero LCAs in FY2025; it may simply not have matched by
name.
