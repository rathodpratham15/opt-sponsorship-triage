# Verified vs. inferred — every field the API emits

Every field `POST /api/triage` and `POST /api/liveness` can return, traced to
its real source and labeled with this project's "Give to AI / Keep for
yourself" boundary. Built by reading the actual functions that construct
each response (`table1_row_for_api`, `table2_row_for_api`,
`funding_flag_row_for_api`, `dol_lca_row_for_api`, `check_company_liveness`,
`build_report_json` — all in `engine/opt_sponsorship_triage.py`), not by
guessing from the type definitions.

**Labels (exactly seven, no others):**
- **record** — a literal value from a stored dataset row this project did
  not alter (the sponsorship CSV, DOL LCA CSV, SOC CSV).
- **script-output** — a value this project's own code computed
  deterministically. Includes both plain counts/date-math *and*
  string-matching heuristics (joins, classifications) that can be wrong by
  design, not just by bug — each such case says so explicitly.
- **external-source** — fetched live, at request time, from a third party
  outside this project's own stored data (a live ATS HTTP response).
- **model-inference** — a judgment made by an AI/ML model. **Not used
  anywhere in this engine.** Gates 1-6 are pure deterministic Python; no
  step in this pipeline calls an LLM or ML model. Stated explicitly rather
  than silently skipped, since the taxonomy expects every label to be
  considered.
- **local-evidence** — gathered by inspecting this project's own repo or
  environment rather than by running the engine itself (e.g. the ethics
  gate's own PII-column audit, or a web search used only to independently
  verify a "missed case" for documentation — never returned by the API).
- **your-input** — supplied directly by the person calling the API; never
  defaulted or guessed (Gate 1 hard-stops rather than default).
- **missing** — explicitly absent from this engine's output; never
  computed from a proxy and relabeled as if present.

## Top-level report fields

| Field | Label | Source / why |
|---|---|---|
| `run_id`, `generated_at` | script-output | Built from the real system clock and input dates at request time. |
| `student_timeline` (`program_end`, `opt_start`, `stem_opt_elected`) | your-input | Echoed back exactly as submitted. Never defaulted (Gate 1). |
| `niche_keywords` | your-input | Echoed back exactly as submitted. |
| `total_rows_scanned` | script-output | `len()` of the real sponsorship CSV (`data/mapped_student_employment_targets_v3.csv`) at request time — the file itself is `record`, this count is `script-output` over it. |
| `sponsor_evidence_count` | script-output | Count of CSV rows with a non-zero approval count (Gate 2's own filter). |
| `sponsor_match_count`, `no_sponsor_history_count` | script-output | Count of Gate-2-passed/failed rows whose `top_job_titles_sponsored` matches this run's own keywords (Gate 3). |
| `funding_stage_implausibility_flag_count` | script-output | Count of rows where a heuristic flag fires (see "funding_flagged" below). |
| `gates[].status` | script-output | Always `"passed"` if execution reached that point — **there is currently no gate that can report `"failed"` mid-pipeline** other than Gate 1 (which halts the whole run before this object is built). Named here as a real weakness: a gate with no visible failure path in its own output is closer to a log line than a gate. |
| `gates[].codes` (Gate 4 / SOC) | script-output — **known limitation, not fixed** | `SOC_CODES` is a hardcoded two-item constant (`engine/opt_sponsorship_triage.py`), not selected from this run's own keywords. The BLS/O*NET data attached to those two codes is `record`, but *which* two codes get shown is not a function of what the student typed. See `FRICTIONAL.md` item 5. |
| `timeline_risk_tier`, `timeline_detail.*` | script-output | Pure date arithmetic (`opt_stem_timeline.py`) over `your-input` alone — never looks at any company data. |
| `dol_lca_fy2025_cross_reference.checked` | script-output | `True` iff the DOL LCA CSV file is present on disk at request time. |
| `dol_lca_fy2025_cross_reference.table1_matched_count` | script-output | Real count of Table 1 rows that matched a real DOL LCA employer row via a lossy string-normalization join — overall match rate against DOL LCA is audited at 35.4% in `data/dol_lca_fy2025-audit.md`, not assumed. |

## Table 1 rows (`table1_row_for_api`)

| Field | Label | Source / why |
|---|---|---|
| `company_name`, `industry`, `website`, `city`, `state` | record | Literal columns from the sponsorship CSV, itself third-party data (80 Days to Stay / SEC Form D + DOL/USCIS cross-reference — see `data/SOURCES.md`). This engine does not independently re-verify the source file's own accuracy. |
| `latest_funding_stage`, `latest_funding_date` | record | Same CSV, same caveat. |
| `total_approvals`, `total_denials`, `approval_rate` | record | Same CSV. Explicitly **cumulative, not per-year** — `data/SOURCES.md` and the engine's own `WHAT_THIS_REPORT_DOES_NOT_ESTABLISH` text both say so. |
| `median_salary_offered` | record | Same CSV. |
| `matched_title` | script-output | Computed by matching this run's own keywords against `top_job_titles_sponsored` (Gate 3). Confirms historical sponsorship evidence for *a* title, never evidence this specific employer will sponsor *this* candidate. |
| `engineering_keyword_match` | script-output | A heuristic judging the matched title only (not the company's whole title list) against an engineering-keyword list. |
| `dol_lca_fy2025.*` (once joined) | record, reached via a script-output join | The joined row's fields are real DOL LCA FY2025 data — but *which* row it got joined to is `normalize_employer_name()`, an exact-match-after-normalization string heuristic with no shared ID (EIN/DUNS) between the two datasets. A `null` here is **not** proof the company filed zero LCAs in FY2025 — it may simply not have matched by name (`data/dol_lca_fy2025-audit.md`). |

## Table 2 rows (`table2_row_for_api`) and funding-flag rows (`funding_flag_row_for_api`)

| Field | Label | Source / why |
|---|---|---|
| `company_name`, `industry`, `latest_funding_stage`, `latest_funding_date`, `median_salary_offered` (Table 2) | record | Same sponsorship CSV, same caveats as Table 1 — companies niche-keyword-matched but with **zero** recorded approvals. |
| Presence in `funding_flagged` at all, plus `total_approvals` shown there | script-output | `funding_stage_flag()` is a heuristic "does this funding stage plausibly support this many approvals" check — a data-quality flag, not a verified fact about the company. |

## Gate 6 liveness fields (`check_company_liveness`, `/api/liveness`)

| Field | Label | Source / why |
|---|---|---|
| `ats_platform`, `detection_status` | script-output | `detect_ats()` guesses a platform + URL slug from the company name — a second, independent string-normalization heuristic from the one used for the DOL LCA join (see `FRICTIONAL.md`). `not_found` means "not found on one of the 3 supported platforms by this guess," never "not hiring." |
| `open_job_count`, `ats_url`, `niche_matches[].title/.location/.job_id/.source_url/.department/.date_posted` | external-source | Real values from a real HTTP response to the detected board, at the moment the check ran — never fabricated when absent (empty string, not a guess). Can go stale immediately after the check. |
| `niche_matches[].location_class` (`us`/`ambiguous`/`non_us`/`unknown`) | script-output | `classify_location()` — a marker-list heuristic over the raw `external-source` location string. Had real, confirmed gaps (ordinary strings like `"Austin, TX"` misclassified as `unknown`); fixed and regression-tested 2026-12-18, still a heuristic, not a geocoding lookup — `unknown` means "this engine couldn't tell," not "not US." |
| `confirmed_us` | script-output | `any(location_class == "us")` over the heuristic above — inherits its uncertainty. |

## Evidence that exists only in this project's documentation, never in the API

| Item | Label | Source / why |
|---|---|---|
| The HashiCorp "missed case" (`FRICTIONAL.md`, `RUN_LOG.md` §4) | local-evidence | A live web search against HashiCorp's own careers site, run manually to independently verify a Gate 6 `not_found` result — not part of the engine's own pipeline or API output. |
| The ethics gate's PII-column audit (`ethics_privacy_gate.py`) | local-evidence | Inspects this repo's own tracked files and `data/*.csv` headers; not something the triage engine itself runs or reports. |
| The Deloitte duplicate-row observation (`FRICTIONAL.md` item 6) | local-evidence | Found by querying the data files directly outside the engine's normal code path, to audit the engine's own join logic — not something the running API surfaces to a user. |

## model-inference — none

No field in this project's output is produced by an AI/ML model making a
judgment call. The `cognitive_pivot_score` on SOC rows looks like it could
be one, but it is a `record`: a precomputed average of O*NET
reasoning/judgment ability and skill-level scores, copied verbatim from
`data/soc_occupation_compact.csv`, not generated by anything in this
engine. Stated here explicitly, not omitted, because the taxonomy expects
every label to be considered.

## missing — explicitly absent, never filled with a proxy

Per-year approval breakdowns; any per-matched-title approval/SOC split;
any wage figure on the DOL LCA side (that dataset's real aggregate has no
wage column — see `data/dol_lca_fy2025-audit.md`); a real per-keyword SOC
crosswalk (Gate 4's two codes are a constant, not this — see the
`gates[].codes` row above, which is a *mislabeled* field, not a missing
one, and is tracked separately for that reason); and any claim about a
specific employer's *current* internal sponsorship policy for *this*
candidate. None of these are computed from a proxy and presented as real;
they are simply not present in the API's output at all.
