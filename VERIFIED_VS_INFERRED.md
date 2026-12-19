# Verified vs. inferred — every field the API emits

Every field `POST /api/triage` and `POST /api/liveness` can return, traced to
its real source and labeled honestly. Built by reading the actual functions
that construct each response (`table1_row_for_api`, `table2_row_for_api`,
`funding_flag_row_for_api`, `dol_lca_row_for_api`, `check_company_liveness`,
`build_report_json` — all in `engine/opt_sponsorship_triage.py`), not by
guessing from the type definitions.

**Labels:**
- **Verified** — copied, unaltered, from a named real source file or a real
  live API response, at the time of the run.
- **Verified (lossy join)** — the underlying record is real, but which row
  it got joined to is a string-match heuristic, not a guaranteed-correct
  match.
- **Inferred** — a value this engine computes/classifies, not a fact it
  looked up; can be wrong by design, not just by bug.
- **Deterministic (computed)** — not looked up anywhere, but produced by a
  fixed, auditable formula from the student's own input, not a guess.
- **Known limitation, not fixed** — the field is real data, but the logic
  that selects *which* real data to attach is broken/hardcoded; see
  `FRICTIONAL.md`.

## Top-level report fields

| Field | Label | Source / why |
|---|---|---|
| `run_id`, `generated_at` | Deterministic | Built from the real system clock and input dates at request time. |
| `student_timeline` (`program_end`, `opt_start`, `stem_opt_elected`) | Verified | Echoed back exactly as the student submitted it. Never defaulted (Gate 1). |
| `niche_keywords` | Verified | Echoed back exactly as submitted. |
| `total_rows_scanned` | Verified | `len()` of the real sponsorship CSV (`data/mapped_student_employment_targets_v3.csv`) at request time. |
| `sponsor_evidence_count` | Deterministic | Count of CSV rows with a non-zero approval count (Gate 2's own filter). |
| `sponsor_match_count`, `no_sponsor_history_count` | Deterministic | Count of Gate-2-passed/failed rows whose `top_job_titles_sponsored` matches this run's own keywords (Gate 3). |
| `funding_stage_implausibility_flag_count` | Deterministic | Count of rows where a heuristic flag fires (see Table "funding_flagged" below). |
| `gates[].status` | Deterministic | Always `"passed"` if execution reached that point — **there is currently no gate that can report `"failed"` mid-pipeline** other than Gate 1 (which halts the whole run before this object is built). This is itself a known limitation worth naming: a gate with no visible failure path in its own output is closer to a log line than a gate. |
| `gates[].codes` (Gate 4 / SOC) | **Known limitation, not fixed** | `SOC_CODES` is a hardcoded two-item constant (`engine/opt_sponsorship_triage.py`), not selected from this run's own keywords. The wage/pivot-score data attached to those two codes is real BLS/O*NET data — but *which* two codes get shown is not a function of what the student actually typed. See `FRICTIONAL.md` item 5. |
| `timeline_risk_tier`, `timeline_detail.*` | Deterministic | Pure date arithmetic (`opt_stem_timeline.py`) over the student's own three inputs — never looks at any company data. |
| `dol_lca_fy2025_cross_reference.checked` | Verified | `True` iff the DOL LCA CSV file is present on disk at request time. |
| `dol_lca_fy2025_cross_reference.table1_matched_count` | Verified (lossy join) | Real count of Table 1 rows that matched a real DOL LCA employer row — see per-row note below; overall match rate against DOL LCA is audited at 35.4% in `data/dol_lca_fy2025-audit.md`, not assumed. |

## Table 1 rows (`table1_row_for_api`)

| Field | Label | Source / why |
|---|---|---|
| `company_name`, `industry`, `website`, `city`, `state` | Verified | Literal columns from the sponsorship CSV, itself third-party data (80 Days to Stay / SEC Form D + DOL/USCIS cross-reference — see `data/SOURCES.md`). This engine does not independently re-verify the source file's own accuracy. |
| `latest_funding_stage`, `latest_funding_date` | Verified | Same CSV, same caveat. |
| `total_approvals`, `total_denials`, `approval_rate` | Verified | Same CSV. Explicitly **cumulative, not per-year** — `data/SOURCES.md` and the engine's own `WHAT_THIS_REPORT_DOES_NOT_ESTABLISH` text both say so; this report never implies a recency it doesn't have. |
| `median_salary_offered` | Verified | Same CSV. |
| `matched_title` | Inferred | Computed by matching this run's own keywords against `top_job_titles_sponsored` (Gate 3). Confirms historical sponsorship evidence for *a* title, never evidence this specific employer will sponsor *this* candidate. |
| `engineering_keyword_match` | Inferred | A heuristic judging the matched title only (not the company's whole title list) against an engineering-keyword list. |
| `dol_lca_fy2025.*` (all sub-fields) | Verified (lossy join) | Real DOL LCA FY2025 aggregate fields once joined — but the join itself is `normalize_employer_name()`, an exact-match-after-normalization string heuristic with no shared ID (EIN/DUNS) between the two datasets. A `null` here is **not** proof the company filed zero LCAs in FY2025 — it may simply not have matched by name (documented in `data/dol_lca_fy2025-audit.md`). |

## Table 2 rows (`table2_row_for_api`) and funding-flag rows (`funding_flag_row_for_api`)

| Field | Label | Source / why |
|---|---|---|
| `company_name`, `industry`, `latest_funding_stage`, `latest_funding_date`, `median_salary_offered` (Table 2) | Verified | Same sponsorship CSV, same caveats as Table 1 — these are companies niche-keyword-matched but with **zero** recorded approvals. |
| `funding_flagged[].total_approvals` + presence in this list at all | Inferred | `funding_stage_flag()` is a heuristic "does this funding stage plausibly support this many approvals" check — a data-quality flag, not a verified fact about the company. |

## Gate 6 liveness fields (`check_company_liveness`, `/api/liveness`)

| Field | Label | Source / why |
|---|---|---|
| `ats_platform`, `detection_status` | Inferred | `detect_ats()` guesses a platform + URL slug from the company name (a second, independent string-normalization heuristic from the one used for the DOL LCA join — see `FRICTIONAL.md`'s audit discussion). `not_found` means "not found on one of the 3 supported platforms by this guess," never "not hiring." |
| `open_job_count` | Verified (as of check time) | A real count from a real HTTP response to the detected board, at the moment the check ran. Can go stale immediately. |
| `ats_url` | Verified (as of check time) | The real, human-facing board URL each scraper's own `public_url()` computes — not fabricated, not guessed beyond the same platform-detection step above. |
| `niche_matches[].title`, `.job_id`, `.source_url`, `.department`, `.date_posted` | Verified (as of check time) | Pulled verbatim from the live ATS response; never fabricated when absent (empty string, not a guess). |
| `niche_matches[].location` | Verified (as of check time) | Verbatim raw string from the live posting. |
| `niche_matches[].location_class` (`us`/`ambiguous`/`non_us`/`unknown`) | Inferred | `classify_location()` — a marker-list heuristic over the raw string. Previously had real, confirmed gaps (ordinary strings like `"Austin, TX"` misclassified as `unknown`); fixed and regression-tested 2026-12-18, but still a heuristic, not a geocoding lookup — `unknown` means "this engine couldn't tell," not "not US." |
| `confirmed_us` | Inferred | `any(location_class == "us")` over the heuristic above — inherits its uncertainty. |

## What's explicitly absent (never invented to fill a gap)

Per-year approval breakdowns, any per-matched-title approval/SOC split, any
wage figure on the DOL LCA side (that dataset's real aggregate has no wage
column — see `data/dol_lca_fy2025-audit.md`), and any claim about a specific
employer's *current* internal sponsorship policy for *this* candidate. None
of these are computed from a proxy and labeled as if real; they are simply
not present in the API's output at all.
