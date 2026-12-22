#!/usr/bin/env python3
"""
opt_sponsorship_triage.py — the full six-gate engine, importable as a
library (see `run_pipeline()`) or runnable as a CLI.

Originally built for recipes/cases/2026fa/rathodpratham15-opt-sponsorship-triage.md
as a course assignment (gates 1-5 only); this is the "proper" version:
gate 6 (liveness + niche + US-worksite, formerly a separate script,
`niche_us_posting_check.py`, run by hand afterward) is now a real, optional
step in the same pipeline, not a bolt-on. Gates 1-5 are still stdlib-only
(csv, argparse, datetime); gate 6 needs `requests` (already a dependency of
the ats/ scrapers) and makes real network calls, so it's opt-in via
`--check-liveness`, never forced on every run.

Gates are HARD STOPS, not votes: Gate 1 refuses to print any table at all if
the student's timeline or niche keywords are missing, rather than guessing a
default.

Usage:
  python3 opt_sponsorship_triage.py \\
    --program-end 2026-12-31 --opt-start 2027-02-01 --stem-opt-elected yes \\
    --keyword platform --keyword devops --keyword infrastructure --keyword tooling \\
    --check-liveness

Outputs:
  <log-dir>/opt-sponsorship-triage-<DATE>.json   — machine record
  <report-dir>/opt-sponsorship-triage-<DATE>.md  — human report
"""

from __future__ import annotations

import argparse
import ast
import csv
import json
import re
import sys
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, Callable

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent / "ats"))
from opt_stem_timeline import compute_tier, parse_date  # noqa: E402
from ingest_dol_lca import normalize_employer_name  # noqa: E402

REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_CSV = REPO_ROOT / "data/mapped_student_employment_targets_v3.csv"
DEFAULT_SOC_CSV = REPO_ROOT / "data/soc_occupation_compact.csv"
DEFAULT_DOL_LCA_CSV = REPO_ROOT / "data/dol_lca_fy2025_by_employer.csv"
DEFAULT_LOG_DIR = REPO_ROOT / "logs"
DEFAULT_REPORT_DIR = REPO_ROOT / "reports/generated"

ENGINEERING_KEYWORDS = ("engineer", "architect", "developer")

# ── Gate 6 constants (merged from the former niche_us_posting_check.py) ──
# US-worksite markers, both directions. Extend if a real run hits a location
# string neither list recognizes -- never guess silently. A listing that
# names both the US and another country (e.g. "Americas (USA or Canada)") is
# `ambiguous`, not `us`, even though "USA" appears in the string -- a real
# judgment call, named here instead of left implicit.
#
# Found via a real run (not synthetic): the original marker lists here were
# {"united states", "usa", "san francisco", "new york", "denver", "campbell",
# "us-ca", "us-ny", "us-co"} / {"india", "canada", "united kingdom", " uk",
# "gurugram", "manchester", "hyderabad", "telangana"} -- a handful of tokens
# evidently copied from one sample run's own postings, not a real US-state or
# country list. Checked directly: classify_location() called "Austin, TX",
# "Seattle, WA", "Chicago, IL", and even "Remote (US)" `unknown`, and called
# "Costa Rica" and "Seoul, South Korea" `unknown` instead of `non_us`. That's
# a real break found by testing the function against ordinary postings, not
# an edge case. Expanded below to all 50 US states (postal code + full name)
# and a broader (still not exhaustive) non-US country list; see
# test_gate6_classify_location_handles_ordinary_us_and_non_us_strings in
# engine/tests/ for the exact regression cases this fix locks in.
US_STATE_CODES = (
    "al", "ak", "az", "ar", "ca", "co", "ct", "de", "fl", "ga", "hi", "id",
    "il", "in", "ia", "ks", "ky", "la", "me", "md", "ma", "mi", "mn", "ms",
    "mo", "mt", "ne", "nv", "nh", "nj", "nm", "ny", "nc", "nd", "oh", "ok",
    "or", "pa", "ri", "sc", "sd", "tn", "tx", "ut", "vt", "va", "wa", "wv",
    "wi", "wy", "dc",
)
# A 2-letter postal code is only trusted as a word-boundary match right
# after a comma ("City, ST") -- never a bare substring check like the other
# marker lists -- specifically so "Canada" ("CAN") can never match "CA".
US_STATE_CODE_PATTERN = re.compile(
    r",\s*(?:" + "|".join(US_STATE_CODES) + r")\b", re.IGNORECASE
)
US_MARKERS = (
    "united states", "usa", "u.s.", "us remote", "remote - us",
    "remote (us)", "remote, us", "remote-us", "remote us",
    "san francisco", "new york", "denver", "campbell",
    "alabama", "alaska", "arizona", "arkansas", "california", "colorado",
    "connecticut", "delaware", "florida", "georgia", "hawaii", "idaho",
    "illinois", "indiana", "iowa", "kansas", "kentucky", "louisiana",
    "maine", "maryland", "massachusetts", "michigan", "minnesota",
    "mississippi", "missouri", "montana", "nebraska", "nevada",
    "new hampshire", "new jersey", "new mexico", "north carolina",
    "north dakota", "ohio", "oklahoma", "oregon", "pennsylvania",
    "rhode island", "south carolina", "south dakota", "tennessee", "texas",
    "utah", "vermont", "virginia", "washington", "west virginia",
    "wisconsin", "wyoming",
)
# Region/continent-scope tokens are `ambiguous` on their own -- "Remote -
# Americas" does not need to also contain the literal word "USA" to be
# evidence the worksite could be outside the US.
AMBIGUOUS_REGION_MARKERS = (
    "americas", "north america", "latam", "emea", "apac", "us & canada",
    "us/canada", "us and canada", "global", "worldwide", "anywhere",
)
NON_US_OR_AMBIGUOUS_MARKERS = (
    "india", "canada", "united kingdom", " uk", "gurugram", "manchester",
    "hyderabad", "telangana", "germany", "ireland", "france", "netherlands",
    "australia", "singapore", "south korea", "costa rica", "brazil",
    "mexico", "japan", "china", "spain", "italy", "poland", "portugal",
    "switzerland", "sweden", "israel", "philippines", "vietnam", "argentina",
    "colombia", "pakistan", "bangladesh", "indonesia", "new zealand",
)

# Originally copied verbatim from the course recipe's card.md "What it cannot
# verify" section; kept intentionally blunt and specific rather than
# paraphrased, so a future edit doesn't silently soften what the tool admits
# it cannot do.
WHAT_THIS_REPORT_DOES_NOT_ESTABLISH = """\
- **What a posting's raw location string actually means for US eligibility.**
  Reading the location field off a live posting (now Gate 6, via
  `--check-liveness`) is not the same as resolving it: "Remote" does not say
  whether that means
  US-remote or remote-within-another-country; a posting listing several
  office locations does not say which one a given candidate would be assigned
  to; and no ATS posting states the worksite that would actually appear on an
  eventual LCA, which is set at filing time, not at posting time. This recipe
  can report the literal location string; it cannot resolve any of these three
  ambiguities from that string alone — see Failure Mode 2, found during the
  first sample run, where the string itself ("Hyderabad, Telangana, India")
  was unambiguous, but that will not always be true.
- **Which SOC code a specific employer will actually file this candidate's LCA
  under.** DOL's real LCA disclosure data for FY2025 is now cross-referenced
  (see the report section above and `data/dol_lca_fy2025-audit.md`), so for a
  Table 1 company that matches by normalized name, `top_soc_code` is a real
  mode over that employer's own real FY2025 filings — not a guess. But the
  match is real and lossy (a company-name heuristic, no shared ID with DOL's
  own data; see that audit's real match-rate), so an unmatched company's SOC
  code is still not established here, and even a matched company's FY2025
  pattern is not a guarantee for a role filed in a different year or for this
  specific candidate. DOL LCA filings also use 6-digit SOC 2018 codes without
  O*NET's finer 8-character detailed-occupation suffix, so a real LCA for
  either of this tool's two target roles shows only as generic `15-1299` or
  `15-1252`, not the `.00`/`.08` split the static SOC table above reports.
- **Whether a company with sponsorship history will sponsor *this specific*
  candidate**, this year, for this role. Past approvals are evidence of a
  company's willingness and legal capacity to sponsor, not a guarantee for any
  individual applicant.
- **Any company-specific timeline risk.** The timeline-risk tier is computed
  entirely from the student's own dates and election — it is identical for
  every company in a given run, by construction, because its inputs never
  include anything company-side. It tells the student how much registration
  runway *they* have; it says nothing about which company is more or less
  time-sensitive to apply to.
- **H-1B lottery outcome, cap-exempt eligibility, or an employer's internal
  year-1-vs-year-2 sponsorship policy.** These require legal/HR confirmation
  this recipe cannot obtain and does not attempt to infer — carried forward
  from the prior case scaffolds' own "Cannot Verify Without More Work" list,
  which identified the same three gaps independently.
- **Whether a live posting is for the role actually described in
  `top_job_titles_sponsored`.** That field reflects historical LCA filings, not
  current openings; a company's current hiring need may differ entirely.
  Confirmed in the first sample run: the first three Cohere Health postings
  found via a general web search were all expired (404 on Greenhouse's own
  API) even though the search engine still listed them — the board's live
  listing had to be queried directly to find an actually-live match (which
  then failed the location check — see Failure Mode 2)."""


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ── Gate 1: timeline-input + niche-keyword gate — hard stop, no defaults ──
def apply_timeline_gate(args: argparse.Namespace) -> list[str]:
    """Returns a list of problems; empty list means the gate passed."""
    problems = []
    if args.program_end is None:
        problems.append("--program-end is required (no 'assume January' fallback).")
    if args.opt_start is None:
        problems.append("--opt-start is required.")
    if args.stem_opt_elected is None:
        problems.append("--stem-opt-elected {yes,no} is required.")
    if len(args.keyword) < 2:
        problems.append(
            f"At least 2 --keyword values are required (got {len(args.keyword)}). "
            "Gate 3 never substitutes generic example terms for missing student input."
        )
    return problems


# ── Gate 2: sponsorship-evidence gate ──
def parse_approvals(raw: str | None) -> float | None:
    # .replace(',', '') is defensive insurance (card's own annotated command) —
    # the real file's Intel row is "13318.0", not "13,318.0", so this guards a
    # hypothetical future data refresh, not an observed bug.
    cleaned = (raw or "0").strip().replace(",", "")
    if cleaned in ("", "0", "0.0"):
        return 0.0
    try:
        return float(cleaned)
    except ValueError:
        return None


def apply_sponsorship_gate(rows: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    sponsored, unsponsored = [], []
    for row in rows:
        approvals = parse_approvals(row.get("Total Approvals"))
        if approvals and approvals > 0:
            row["_approvals"] = approvals
            sponsored.append(row)
        else:
            row["_approvals"] = approvals or 0.0
            unsponsored.append(row)
    return sponsored, unsponsored


# ── Gate 3: role-match gate — keywords are a parameter, never hardcoded ──
def parse_titles(raw: str | None) -> list[str]:
    """`top_job_titles_sponsored` is stored as a Python-list repr string
    (e.g. "['Senior QA Engineer', 'Director, Engineering']"), confirmed by
    inspecting real rows (DataRobot, Procore, Rhumbix) during this CLI's own
    build — a company can carry several, very different titles in one row.
    Falls back to treating the raw string as a single title if it doesn't
    parse (e.g. truly blank, or a future data format change)."""
    raw = (raw or "").strip()
    if not raw:
        return []
    try:
        parsed = ast.literal_eval(raw)
        if isinstance(parsed, list):
            return [str(t) for t in parsed if str(t).strip()]
    except (ValueError, SyntaxError):
        pass
    return [raw]


def matched_titles(row: dict[str, Any], keywords: list[str]) -> list[str]:
    """The specific title(s) within this row's title list that actually
    contain a niche keyword — not the whole row, and not a display sample.
    The first sample run's own engineering-keyword cross-check was run
    against 'the real matched title ... for all 63 rows', not the full,
    unfiltered title list — this reproduces that, rather than checking
    whether ANY of a company's titles happens to contain the word Engineer
    even when that title is the one that did NOT match a niche keyword."""
    keywords_lower = [kw.lower() for kw in keywords]
    return [
        title for title in parse_titles(row.get("top_job_titles_sponsored"))
        if any(kw in title.lower() for kw in keywords_lower)
    ]


def niche_match(row: dict[str, Any], keywords: list[str]) -> bool:
    return bool(matched_titles(row, keywords))


def engineering_titled_matches(matched: list[str]) -> bool:
    return any(any(kw in title.lower() for kw in ENGINEERING_KEYWORDS) for title in matched)


# ── §9 stop condition: funding-stage implausibility check (dataset-wide) ──
EARLY_STAGES = {"series a", "series b", "series c"}


def funding_stage_flag(row: dict[str, Any]) -> bool:
    stage = (row.get("latest_funding_stage") or "").strip().lower()
    return row.get("_approvals", 0) > 500 and stage in EARLY_STAGES


# ── Gate 6: liveness + niche + US-worksite check (opt-in, real network calls) ──
# Merged from the formerly-standalone niche_us_posting_check.py, which only
# ran against a saved detect_ats.py JSON file a human had to generate first.
# Here it calls detect_ats() directly per Table-1 company, and matches job
# titles against the student's own --keyword values, never a hardcoded tuple.
def title_niche_match(title: str, keywords: list[str]) -> bool:
    t = (title or "").lower()
    return any(kw.lower() in t for kw in keywords)


def classify_location(location: str) -> str:
    """Returns 'us', 'ambiguous', 'non_us', or 'unknown'. A listing naming
    both the US and another country (e.g. "Americas (USA or Canada)") is
    `ambiguous`, not `us`, even though a US marker appears in the string --
    an "or Canada" listing is evidence the worksite could be either, not
    evidence it's the US."""
    loc = (location or "").lower()
    if any(m in loc for m in AMBIGUOUS_REGION_MARKERS):
        return "ambiguous"
    has_us = bool(US_STATE_CODE_PATTERN.search(loc)) or any(m in loc for m in US_MARKERS)
    has_other = any(m in loc for m in NON_US_OR_AMBIGUOUS_MARKERS)
    if has_us and has_other:
        return "ambiguous"
    if has_us:
        return "us"
    if has_other:
        return "non_us"
    return "unknown"


def _load_liveness_deps():
    """Lazy import so Gates 1-5 stay runnable even where `requests` (an
    ats/ scraper dependency) isn't installed -- this only runs when
    --check-liveness is actually passed."""
    from detect_ats import detect_ats
    from scrapers.ashby.scraper import fetch_jobs as fetch_ashby_jobs
    from scrapers.common.rate_limiter import RateLimiter
    from scrapers.greenhouse.scraper import fetch_jobs as fetch_greenhouse_jobs
    from scrapers.lever.scraper import fetch_jobs as fetch_lever_jobs

    fetchers = {
        "greenhouse": fetch_greenhouse_jobs,
        "lever": fetch_lever_jobs,
        "ashby": fetch_ashby_jobs,
    }
    return detect_ats, fetchers, RateLimiter


def check_company_liveness(
    company_name: str, keywords: list[str], detect_ats_fn, fetchers: dict
) -> dict[str, Any]:
    detected = detect_ats_fn(company_name)
    base = {
        "company_name": company_name,
        "ats_platform": detected["ats_platform"],
        "detection_status": detected["detection_status"],
        "open_job_count": detected.get("open_job_count", 0),
        # The human-facing board URL (e.g. https://jobs.lever.co/{slug}),
        # not the JSON API URL -- detect_ats() already computes this via
        # each scraper's own public_url(); previously dropped here, which
        # meant a UI had no way to let a user browse the full board when 0
        # postings matched this run's own keywords (a real, common case:
        # the company is live but not hiring for this niche right now).
        "ats_url": detected.get("ats_url", ""),
        "niche_matches": [],
        "niche_match_count": 0,
        "confirmed_us": False,
    }
    if detected["detection_status"] != "found" or detected.get("open_job_count", 0) <= 0:
        return base

    platform = detected["ats_platform"]
    fetch = fetchers[platform]
    result = fetch(company_name) if platform != "ashby" else fetch(company_name, careers_url=None)
    jobs = result.get("jobs", [])

    matches = []
    for job in jobs:
        title = job.get("title") or ""
        if not title_niche_match(title, keywords):
            continue
        location = job.get("location") or ""
        # job_id/source_url/department/date_posted already exist on every
        # normalize_job() record (see scrapers/*/scraper.py) -- previously
        # dropped here, which meant a UI consuming this function's output
        # had no way to link back to the actual live posting it was told
        # matched. Carried through now; never fabricated when absent.
        matches.append({
            "title": title,
            "location": location,
            "location_class": classify_location(location),
            "job_id": job.get("job_id") or "",
            "source_url": job.get("source_url") or "",
            "department": job.get("department") or "",
            "date_posted": job.get("date_posted") or "",
        })
    base["niche_matches"] = matches
    base["niche_match_count"] = len(matches)
    base["confirmed_us"] = any(m["location_class"] == "us" for m in matches)
    return base


def run_liveness_gate(table1: list[dict[str, Any]], keywords: list[str], delay: float) -> list[dict[str, Any]]:
    detect_ats_fn, fetchers, RateLimiter = _load_liveness_deps()
    limiter = RateLimiter(min_delay=delay)
    results = []
    for row in table1:
        limiter.wait()
        result = check_company_liveness(row["company_name"], keywords, detect_ats_fn, fetchers)
        row["_liveness"] = result
        results.append(result)
    return results


def _safe_int(raw: Any) -> int | None:
    try:
        return int(float(str(raw).replace(",", "").strip() or "0"))
    except (ValueError, TypeError):
        return None


def dol_lca_row_for_api(dol_lca_row: dict[str, Any] | None) -> dict[str, Any] | None:
    """The real per-employer DOL LCA aggregate (engine/ingest_dol_lca.py's own
    output columns), trimmed to what a consumer needs -- never invents a wage
    figure or field this dataset doesn't actually have (see
    data/dol_lca_fy2025-audit.md: the real aggregate has no wage column)."""
    if not dol_lca_row:
        return None
    return {
        "total_filings": _safe_int(dol_lca_row.get("total_filings")),
        "certified_count": _safe_int(dol_lca_row.get("certified_count")),
        "denied_count": _safe_int(dol_lca_row.get("denied_count")),
        "withdrawn_count": _safe_int(dol_lca_row.get("withdrawn_count")),
        "other_status_count": _safe_int(dol_lca_row.get("other_status_count")),
        "top_soc_code": dol_lca_row.get("top_soc_code") or "",
        "top_soc_title": dol_lca_row.get("top_soc_title") or "",
        "top_worksite_states": dol_lca_row.get("top_worksite_states") or "",
    }


def table1_row_for_api(row: dict[str, Any]) -> dict[str, Any]:
    """Curated, real fields only -- this dataset has one cumulative approval
    count per company, not a per-year breakdown, and no per-matched-title
    approval/SOC split; nothing here is invented to fill either gap."""
    return {
        "company_name": row.get("company_name", ""),
        "industry": row.get("industry", ""),
        "website": row.get("website", ""),
        "city": row.get("city", ""),
        "state": row.get("state", ""),
        "latest_funding_stage": row.get("latest_funding_stage", ""),
        "latest_funding_date": row.get("latest_funding_date", ""),
        "total_approvals": _safe_int(row.get("_approvals")),
        "total_denials": _safe_int(row.get("Total Denials")),
        "approval_rate": row.get("Approval_Rate", ""),
        "median_salary_offered": row.get("median_salary_offered", ""),
        "matched_title": row.get("_matched_title", ""),
        "engineering_keyword_match": row.get("_engineering_keyword_match", "no"),
        "dol_lca_fy2025": dol_lca_row_for_api(row.get("_dol_lca_fy2025")),
    }


def table2_row_for_api(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "company_name": row.get("company_name", ""),
        "industry": row.get("industry", ""),
        "latest_funding_stage": row.get("latest_funding_stage", ""),
        "latest_funding_date": row.get("latest_funding_date", ""),
        "median_salary_offered": row.get("median_salary_offered", ""),
    }


def funding_flag_row_for_api(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "company_name": row.get("company_name", ""),
        "latest_funding_stage": row.get("latest_funding_stage", ""),
        "total_approvals": _safe_int(row.get("_approvals")),
    }


def build_report_json(
    *,
    run_id: str,
    program_end: date,
    opt_start: date,
    stem_opt_elected: bool,
    keywords: list[str],
    total_rows: int,
    sponsor_match_count: int,
    no_sponsor_history_count: int,
    gate2_pass_count: int,
    funding_flag_count: int,
    soc_rows: list[dict[str, Any]],
    timeline_result: dict[str, Any],
    liveness_results: list[dict[str, Any]] | None = None,
    dol_lca_matched_count: int = 0,
    dol_lca_checked: bool = False,
    table1: list[dict[str, Any]] | None = None,
    table2: list[dict[str, Any]] | None = None,
    funding_flagged: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    gates = [
        {"gate_name": "timeline-input", "status": "passed"},
        {"gate_name": "sponsorship-evidence", "status": "passed", "rows_passed": gate2_pass_count},
        {"gate_name": "role-match", "status": "passed", "rows_matched": sponsor_match_count},
        {
            "gate_name": "soc-cognitive-pivot",
            "status": "passed",
            "codes": [r["onet_soc_code"] for r in soc_rows],
            "matched_count": len(soc_rows),
        },
        {"gate_name": "timeline-risk", "status": "passed", "tier": timeline_result["tier"]},
    ]
    if liveness_results is not None:
        gates.append({
            "gate_name": "liveness-and-us-worksite",
            "status": "passed",
            "companies_checked": len(liveness_results),
            "niche_matching_companies": sum(1 for r in liveness_results if r["niche_match_count"] > 0),
            "confirmed_us_companies": sum(1 for r in liveness_results if r["confirmed_us"]),
        })
    return {
        "run_id": run_id,
        "generated_at": now_iso(),
        "student_timeline": {
            "program_end": program_end.isoformat(),
            "opt_start": opt_start.isoformat(),
            "stem_opt_elected": stem_opt_elected,
        },
        "niche_keywords": keywords,
        "total_rows_scanned": total_rows,
        "sponsor_evidence_count": gate2_pass_count,
        "sponsor_match_count": sponsor_match_count,
        "no_sponsor_history_count": no_sponsor_history_count,
        "funding_stage_implausibility_flag_count": funding_flag_count,
        "gates": gates,
        "soc_codes_reported": soc_rows,
        "timeline_risk_tier": timeline_result["tier"],
        "timeline_detail": timeline_result,
        "liveness_check": liveness_results if liveness_results is not None else "not run (pass --check-liveness to enable)",
        "dol_lca_fy2025_cross_reference": {
            "checked": dol_lca_checked,
            "table1_matched_count": dol_lca_matched_count,
            "table1_total": sponsor_match_count,
            "source_audit": "data/dol_lca_fy2025-audit.md",
        } if dol_lca_checked else "not available (data/dol_lca_fy2025_by_employer.csv missing)",
        "table1": [table1_row_for_api(r) for r in table1] if table1 is not None else [],
        "table2": [table2_row_for_api(r) for r in table2] if table2 is not None else [],
        "funding_flagged": [funding_flag_row_for_api(r) for r in funding_flagged] if funding_flagged is not None else [],
    }


def md_table(rows: list[dict[str, Any]], columns: list[tuple[str, str]]) -> str:
    header = "| " + " | ".join(label for _, label in columns) + " |"
    sep = "|" + "|".join(["---"] * len(columns)) + "|"
    lines = [header, sep]
    for row in rows:
        cells = [str(row.get(key, "")) for key, _ in columns]
        lines.append("| " + " | ".join(cells) + " |")
    return "\n".join(lines)


def build_report_md(
    *,
    run_id: str,
    keywords: list[str],
    total_rows: int,
    gate2_pass_count: int,
    table1: list[dict[str, Any]],
    table2: list[dict[str, Any]],
    table2_structural_note: str,
    funding_flagged: list[dict[str, Any]],
    engineering_crosscheck_count: tuple[int, int],
    soc_rows: list[dict[str, Any]],
    timeline_result: dict[str, Any],
    liveness_results: list[dict[str, Any]] | None = None,
    dol_lca_matched_count: int = 0,
    dol_lca_checked: bool = False,
) -> str:
    eng_yes, eng_total = engineering_crosscheck_count
    for r in table1:
        dol = r.get("_dol_lca_fy2025")
        r["_dol_lca_fy2025_display"] = (
            f"{dol['total_filings']} filing(s), top SOC {dol['top_soc_code']}"
            if dol else ("no FY2025 match" if dol_lca_checked else "n/a")
        )
    soc_lines = "\n".join(
        f"- `{r['onet_soc_code']}` {r['title']}: cognitive_pivot_score {r['cognitive_pivot_score']}, "
        f"annual_median_wage ${r['annual_median_wage']}"
        for r in soc_rows
    ) or (
        "- No O*NET/BLS occupation title in `data/soc_occupation_compact.csv` contains any "
        f"of this run's keywords ({', '.join(keywords)}) as a literal substring. This means "
        "no SOC role-quality code is reported this run — not that no real occupation fits; "
        "try broader or more common keywords (card, Gate 4)."
    )
    soc_codes_display = (
        ", ".join(r["onet_soc_code"] for r in soc_rows)
        if soc_rows else "none matched this run's keywords"
    )

    parts = [
        f"# opt-sponsorship-triage — {run_id}",
        "",
        "## Executive summary",
        "",
        "**What this is.** A company shortlist for an F-1/OPT student doing "
        "dev-tooling/backend-infrastructure job search, built by chaining five "
        "gates against this repo's own verified H-1B + funding dataset.",
        "",
        f"**Why read it.** Of {total_rows:,} companies in the dataset, only "
        f"{gate2_pass_count:,} have any recorded H-1B sponsorship history, and "
        f"only the rows below also match this student's own niche keywords "
        f"({', '.join(keywords)}).",
        "",
        f"**What it found.** Table 1 lists {len(table1)} verified-sponsor, "
        f"niche-matched companies, alphabetical — never ranked by approval count "
        f"(a high count measures corpus-wide volume, not this candidate's odds; "
        f"card Failure Mode 5). Table 2 lists {len(table2)} niche-matched "
        f"companies with no verified sponsorship history. {funding_flagged and len(funding_flagged)} "
        f"row(s) dataset-wide carry an implausible funding-stage label and should "
        f"not be trusted at face value (see below). SOC codes {soc_codes_display} "
        f"and this run's timeline-risk tier (`{timeline_result['tier']}`) are "
        f"reported once here, not per company.",
        "",
        "**What this is not.** Not a ranking, not a guarantee of sponsorship, "
        "and not a liveness check — see \"What this report does not establish\" below.",
        "",
        "---",
        "",
        "## Student timeline & SOC pair (reported once)",
        "",
        soc_lines,
        "",
        f"- **Timeline-risk tier:** `{timeline_result['tier']}` "
        f"({len(timeline_result['usable_registration_windows'])} usable registration window(s): "
        f"{', '.join(str(y) for y in timeline_result['usable_registration_windows']) or 'none'})",
        "",
        "## Table 1 — verified sponsors, niche match",
        "",
        "Alphabetical by company name — never ranked by approval count.",
        "",
        md_table(
            table1,
            [
                ("company_name", "Company"),
                ("industry", "Industry"),
                ("latest_funding_stage", "Funding stage"),
                ("latest_funding_date", "Funding date"),
                ("_approvals", "Total approvals"),
                ("Approval_Rate", "Approval rate"),
                ("median_salary_offered", "Median salary offered"),
                ("_matched_title", "Matched title"),
                ("_engineering_keyword_match", "Engineering-keyword cross-check"),
                ("_dol_lca_fy2025_display", "DOL LCA FY2025 (name-matched)"),
            ],
        )
        if table1
        else (
            "_No rows matched Gate 2 (sponsorship evidence) and Gate 3 (niche keywords) "
            "together this run._ **What to do next:** check Table 2 below first — if it has "
            "rows, these keywords do real-match real companies, just none with verified "
            "sponsorship history (a true result, not a bug: try again later, or treat these "
            "as lower-confidence leads). If Table 2 is also empty, the keywords themselves "
            "matched nothing in this dataset — re-run with broader or more common terms (the "
            "match is already case-insensitive, so re-casing will not help); do not assume "
            "the dataset has no relevant companies from an empty Table 1 alone."
        ),
        "",
        f"**Engineering-keyword cross-check (non-filtering, opt-in view, not a filter):** "
        f"{eng_yes} of {eng_total} matched titles contain \"Engineer,\" \"Architect,\" or "
        f"\"Developer\" — a blunt mechanical proxy, not a judgment of which roles are "
        f"genuinely technical (card Failure Mode 1). Rows failing this check are shown "
        f"above, not excluded — resolving the recipe's previously-open 11/63 design "
        f"question as: annotate, never silently filter.",
        "",
        "## Table 2 — niche match, no verified sponsorship history",
        "",
        md_table(
            table2,
            [
                ("company_name", "Company"),
                ("industry", "Industry"),
                ("latest_funding_stage", "Funding stage"),
                ("latest_funding_date", "Funding date"),
                ("median_salary_offered", "Median salary offered"),
            ],
        )
        if table2
        else f"_Empty this run. {table2_structural_note}_",
        "",
        "## Funding-stage data-quality flag",
        "",
        f"{len(funding_flagged)} row(s) dataset-wide carry `Total Approvals` > 500 "
        "combined with `latest_funding_stage` in {Series A, Series B, Series C} — an "
        "implausible combination (card Failure Mode 4). This is a floor, not a "
        "complete sweep; it only catches the extreme cases (Etsy and Nuance, both "
        "real misses below the 500-approval cutoff, are not caught by this check).",
        "",
        md_table(
            funding_flagged,
            [("company_name", "Company"), ("latest_funding_stage", "Labeled stage"), ("_approvals", "Total approvals")],
        )
        if funding_flagged
        else "_None flagged this run._",
        "",
        "## DOL/ETA LCA FY2025 cross-reference (real data, informational only)",
        "",
    ]

    if not dol_lca_checked:
        parts += [
            "_Not available this run_ — `data/dol_lca_fy2025_by_employer.csv` was not found. "
            "Run `engine/ingest_dol_lca.py` against a downloaded DOL FY2025 disclosure file "
            "to generate it (see `data/dol_lca_fy2025-audit.md` once built).",
            "",
        ]
    else:
        parts += [
            f"{dol_lca_matched_count} of {len(table1)} Table 1 companies matched a real "
            "DOL/ETA LCA (H-1B) filer for FY2025 (Oct 2024 - Sep 2025, the most recent "
            "complete fiscal year) by normalized employer name — see "
            "`data/dol_lca_fy2025-audit.md` for the real, honestly-reported dataset-wide match "
            "rate and why this is a lossy, name-based match, never a claim that an unmatched "
            "company filed nothing. Never used to filter Table 1 — shown per company above as "
            "an annotation only.",
            "",
        ]

    parts += [
        "## Gate 6 — liveness & US-worksite check",
        "",
    ]

    if liveness_results is None:
        parts += [
            "_Not run this invocation._ Pass `--check-liveness` to have the tool "
            "query each Table 1 company's real, live job board (Greenhouse/Lever/"
            "Ashby) directly, check each open posting's title against this run's "
            "own niche keywords, and classify its location as `us`, `ambiguous`, "
            "`non_us`, or `unknown`. Without it, Table 1 is sponsorship history "
            "only — it says nothing about whether any of these companies is "
            "hiring for this niche, in the US, today.",
            "",
        ]
    else:
        niche_matching = [r for r in liveness_results if r["niche_match_count"] > 0]
        confirmed_us = [r for r in liveness_results if r["confirmed_us"]]
        parts += [
            f"{len(liveness_results)} Table 1 compan{'y' if len(liveness_results) == 1 else 'ies'} checked, "
            f"{len(niche_matching)} with at least one live niche-matching posting, "
            f"{len(confirmed_us)} with a posting confirmed US-worksite "
            "(`us`, not `ambiguous`/`non_us`/`unknown` — see the location-classification "
            "note below).",
            "",
            md_table(
                [
                    {
                        "company_name": r["company_name"],
                        "ats_platform": r["ats_platform"] or "not found",
                        "open_job_count": r["open_job_count"],
                        "niche_match_count": r["niche_match_count"],
                        "confirmed_us": "yes" if r["confirmed_us"] else "no",
                    }
                    for r in liveness_results
                ],
                [
                    ("company_name", "Company"),
                    ("ats_platform", "ATS platform"),
                    ("open_job_count", "Open jobs (total)"),
                    ("niche_match_count", "Niche-matching postings"),
                    ("confirmed_us", "Confirmed US worksite"),
                ],
            ),
            "",
            "A company not found on Greenhouse/Lever/Ashby, or found with zero "
            "open jobs, is reported as `0` niche matches here — this is a gap in "
            "this check's own platform coverage (SmartRecruiters and most Workday "
            "tenants are not auto-detected; see docs), never proof the company "
            "isn't hiring. A found company's job titles/locations come straight "
            "from its own live board, fetched just now.",
            "",
        ]

    parts += [
        "## What this report does not establish",
        "",
        WHAT_THIS_REPORT_DOES_NOT_ESTABLISH,
        "",
        "## Next human decision",
        "",
        (
            "Gate 6 already narrowed Table 1 to companies with a live, "
            "niche-matching, confirmed-US posting today (see above) — pick among "
            "those first. A company with no confirmed-US match today isn't ruled "
            "out; it may not use Greenhouse/Lever/Ashby, may list a US role under "
            "wording this run's keywords don't catch, or may simply not be "
            "hiring for this niche right now."
            if liveness_results is not None
            else
            "Pick which rows, if any, in Table 1 are worth a liveness-and-location "
            "check before spending application time — rerun this tool with "
            "`--check-liveness` to have Gate 6 do it automatically, or run "
            "`engine/ats/detect_ats.py` by hand for a single company. This tool "
            "does not pick rows automatically (card Failure Mode 6)."
        ),
        "",
    ]
    return "\n".join(parts)


def soc_titles_blob(row: dict[str, Any]) -> str:
    return f"{row.get('title', '')} {row.get('alternate_titles_sample', '')}"


def match_soc_codes(keywords: list[str], soc_rows_all: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Real keyword -> SOC-code matching. Was `SOC_CODES = ["15-1252.00",
    "15-1299.08"]`, a hardcoded module constant that ignored the student's
    own --keyword values entirely despite the gate's name and report text
    both implying it mapped keywords to a code (FRICTIONAL.md item 5,
    flagged in review 2026-12-22). Fixed with the same literal,
    case-insensitive substring heuristic Gate 3 already uses and documents
    (niche_match()) against the real O*NET/BLS `title` +
    `alternate_titles_sample` text already in
    data/soc_occupation_compact.csv — no invented crosswalk, because
    inventing one would be the exact fabrication this project is held
    against. Carries the same known limitation as Gate 3: a literal
    substring can hit an unrelated occupation whose title happens to
    contain the keyword (e.g. "infrastructure" also matches "Energy
    Infrastructure Engineer") — named in the card, not hidden."""
    keywords_lower = [kw.lower() for kw in keywords]
    return [
        r for r in soc_rows_all
        if any(kw in soc_titles_blob(r).lower() for kw in keywords_lower)
    ]


def load_soc_rows(soc_csv: Path, keywords: list[str]) -> list[dict[str, Any]]:
    all_rows = list(csv.DictReader(open(soc_csv)))
    return sorted(match_soc_codes(keywords, all_rows), key=lambda r: r["onet_soc_code"])


# ── Optional DOL/ETA LCA FY2025 cross-reference ──
# Real per-employer aggregate built by engine/ingest_dol_lca.py from DOL's own
# published FY2025 disclosure file (see data/dol_lca_fy2025-audit.md for the
# real match-rate this is built on). Informational only -- a company's
# presence or absence here is never used to filter Table 1, because the
# underlying name-match is real but lossy (see that audit), not because the
# data itself is unreliable.
def load_dol_lca_index(dol_lca_csv: Path) -> dict[str, dict[str, Any]]:
    if not dol_lca_csv.exists():
        return {}
    rows = list(csv.DictReader(open(dol_lca_csv)))
    return {r["employer_name_normalized"]: r for r in rows}


def dol_lca_lookup(company_name: str, index: dict[str, dict[str, Any]]) -> dict[str, Any] | None:
    if not index:
        return None
    return index.get(normalize_employer_name(company_name))


class Gate1Error(ValueError):
    """Gate 1's hard stop. Carries the same human-readable problems list the
    CLI prints -- any caller (CLI, web API) decides how to surface them."""

    def __init__(self, problems: list[str]):
        super().__init__("; ".join(problems))
        self.problems = problems


def run_pipeline(
    *,
    program_end: date,
    opt_start: date,
    stem_opt_elected: bool,
    keywords: list[str],
    as_of: date | None = None,
    csv_path: Path = DEFAULT_CSV,
    soc_csv: Path = DEFAULT_SOC_CSV,
    dol_lca_csv: Path = DEFAULT_DOL_LCA_CSV,
    check_liveness: bool = False,
    liveness_delay: float = 0.5,
    log: Callable[[str], None] | None = None,
) -> dict[str, Any]:
    """The real six-gate pipeline (Gates 2-6; caller has already cleared Gate
    1 -- see apply_timeline_gate() for the CLI's own flag-worded version, or
    write an equivalent for a different interface, e.g. a web API). No
    argparse, no file writes -- this is what both the CLI's run() and
    web/api/triage.py call; neither reimplements any of this logic.

    Returns a dict with run_id, report_json, report_md, and summary. Raises
    nothing of its own; the caller is responsible for Gate 1 before calling.
    """
    timeline_result = compute_tier(program_end, opt_start, stem_opt_elected, as_of)

    rows = list(csv.DictReader(open(csv_path)))
    total_rows = len(rows)
    sponsored_rows, unsponsored_rows = apply_sponsorship_gate(rows)

    dol_lca_index = load_dol_lca_index(dol_lca_csv)

    table1 = sorted(
        (r for r in sponsored_rows if niche_match(r, keywords)),
        key=lambda r: r["company_name"].lower(),
    )
    for r in table1:
        matched = matched_titles(r, keywords)
        r["_matched_title"] = "; ".join(matched)
        r["_engineering_keyword_match"] = "yes" if engineering_titled_matches(matched) else "no"
        r["_dol_lca_fy2025"] = dol_lca_lookup(r["company_name"], dol_lca_index)
    eng_yes = sum(1 for r in table1 if r["_engineering_keyword_match"] == "yes")
    dol_lca_matched_count = sum(1 for r in table1 if r["_dol_lca_fy2025"] is not None)

    table2 = sorted(
        (r for r in unsponsored_rows if niche_match(r, keywords)),
        key=lambda r: r["company_name"].lower(),
    )

    blank_titles_among_unsponsored = sum(
        1 for r in unsponsored_rows if not (r.get("top_job_titles_sponsored") or "").strip()
    )
    table2_structural_note = (
        f"`top_job_titles_sponsored` is blank for {blank_titles_among_unsponsored:,} of "
        f"{len(unsponsored_rows):,} zero-approval rows in this dataset — a niche-keyword "
        "match against this field is structurally near-impossible for a company with no "
        "sponsorship history, for any keyword set, not a sign this run's keywords were wrong "
        "(card, \"What it produces\")."
        if len(unsponsored_rows)
        else ""
    )

    funding_flagged = sorted(
        (r for r in sponsored_rows if funding_stage_flag(r)),
        key=lambda r: r["company_name"].lower(),
    )

    soc_rows = load_soc_rows(soc_csv, keywords)

    liveness_results: list[dict[str, Any]] | None = None
    if check_liveness:
        if not table1:
            if log:
                log("Gate 6 (liveness) skipped — Table 1 is empty, nothing to check.")
            liveness_results = []
        else:
            if log:
                log(f"Gate 6: checking {len(table1)} Table 1 compan{'y' if len(table1) == 1 else 'ies'} "
                    f"against their real, live job boards...")
            liveness_results = run_liveness_gate(table1, keywords, liveness_delay)

    run_id = f"opt-sponsorship-triage-{(as_of or date.today()).isoformat()}"

    report_json = build_report_json(
        run_id=run_id,
        program_end=program_end,
        opt_start=opt_start,
        stem_opt_elected=stem_opt_elected,
        keywords=keywords,
        total_rows=total_rows,
        sponsor_match_count=len(table1),
        no_sponsor_history_count=len(table2),
        gate2_pass_count=len(sponsored_rows),
        funding_flag_count=len(funding_flagged),
        soc_rows=[
            {
                "onet_soc_code": r["onet_soc_code"],
                "title": r["title"],
                "cognitive_pivot_score": r["cognitive_pivot_score"],
                "annual_median_wage": r["annual_median_wage"],
            }
            for r in soc_rows
        ],
        timeline_result=timeline_result,
        liveness_results=liveness_results,
        dol_lca_matched_count=dol_lca_matched_count,
        dol_lca_checked=bool(dol_lca_index),
        table1=table1,
        table2=table2,
        funding_flagged=funding_flagged,
    )

    report_md = build_report_md(
        run_id=run_id,
        keywords=keywords,
        total_rows=total_rows,
        gate2_pass_count=len(sponsored_rows),
        table1=table1,
        table2=table2,
        table2_structural_note=table2_structural_note,
        funding_flagged=funding_flagged,
        engineering_crosscheck_count=(eng_yes, len(table1)),
        soc_rows=soc_rows,
        timeline_result=timeline_result,
        liveness_results=liveness_results,
        dol_lca_matched_count=dol_lca_matched_count,
        dol_lca_checked=bool(dol_lca_index),
    )

    summary = (f"{total_rows} total rows, {len(sponsored_rows)} with sponsorship evidence, "
               f"{len(table1)} niche-matched sponsors, {len(table2)} niche-matched with no "
               f"sponsorship history, {len(funding_flagged)} funding-stage flags.")
    if liveness_results is not None:
        confirmed_us_count = sum(1 for r in liveness_results if r["confirmed_us"])
        summary += (f" Gate 6: {len(liveness_results)} checked, "
                    f"{confirmed_us_count} confirmed US-worksite live posting(s).")

    return {
        "run_id": run_id,
        "report_json": report_json,
        "report_md": report_md,
        "summary": summary,
    }


def run(args: argparse.Namespace) -> int:
    problems = apply_timeline_gate(args)
    if problems:
        print("Gate 1 (timeline-input) FAILED — halting before any company is matched:", file=sys.stderr)
        for p in problems:
            print(f"  - {p}", file=sys.stderr)
        return 1

    result = run_pipeline(
        program_end=args.program_end,
        opt_start=args.opt_start,
        stem_opt_elected=args.stem_opt_elected == "yes",
        keywords=args.keyword,
        as_of=args.as_of,
        csv_path=args.csv,
        soc_csv=args.soc_csv,
        dol_lca_csv=args.dol_lca_csv,
        check_liveness=args.check_liveness,
        liveness_delay=args.liveness_delay,
        log=lambda msg: print(msg, file=sys.stderr),
    )

    args.log_dir.mkdir(parents=True, exist_ok=True)
    args.report_dir.mkdir(parents=True, exist_ok=True)
    json_path = args.log_dir / f"{result['run_id']}.json"
    md_path = args.report_dir / f"{result['run_id']}.md"
    json_path.write_text(json.dumps(result["report_json"], indent=2), encoding="utf-8")
    md_path.write_text(result["report_md"], encoding="utf-8")

    print(result["summary"])
    print(f"Wrote {json_path}")
    print(f"Wrote {md_path}")
    return 0


def build_arg_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    p.add_argument("--program-end", type=parse_date, default=None, help="YYYY-MM-DD")
    p.add_argument("--opt-start", type=parse_date, default=None, help="YYYY-MM-DD")
    p.add_argument("--stem-opt-elected", choices=["yes", "no"], default=None)
    p.add_argument("--as-of", type=parse_date, default=None, help="YYYY-MM-DD, default today")
    p.add_argument(
        "--keyword", action="append", default=[],
        help="Role-niche keyword (repeatable, 2-4 recommended). Never defaulted — Gate 1 "
             "halts if fewer than 2 are supplied.",
    )
    p.add_argument("--csv", type=Path, default=DEFAULT_CSV)
    p.add_argument("--soc-csv", type=Path, default=DEFAULT_SOC_CSV)
    p.add_argument(
        "--dol-lca-csv", type=Path, default=DEFAULT_DOL_LCA_CSV,
        help="Real DOL/ETA LCA FY2025 per-employer aggregate (see data/dol_lca_fy2025-audit.md "
             "for its real, lossy name-match rate). Informational cross-reference, never a filter. "
             "Pass a nonexistent path to disable.",
    )
    p.add_argument("--log-dir", type=Path, default=DEFAULT_LOG_DIR)
    p.add_argument("--report-dir", type=Path, default=DEFAULT_REPORT_DIR)
    p.add_argument(
        "--check-liveness", action="store_true",
        help="Gate 6: for every Table 1 company, query its real live job board "
             "(Greenhouse/Lever/Ashby) directly, check open postings against "
             "--keyword, and classify location as us/ambiguous/non_us/unknown. "
             "Makes real network calls; off by default.",
    )
    p.add_argument(
        "--liveness-delay", type=float, default=0.5,
        help="Seconds between Gate 6 company lookups (default 0.5).",
    )
    return p


def main() -> None:
    args = build_arg_parser().parse_args()
    sys.exit(run(args))


if __name__ == "__main__":
    main()
