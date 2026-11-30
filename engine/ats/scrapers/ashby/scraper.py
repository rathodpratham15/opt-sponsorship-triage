#!/usr/bin/env python3
"""Production Ashby ATS scraper.

Ports the logic already proven in `scripts/ats/providers/ashby.mjs` (the Node
provider `scan.mjs` uses) into this repo's Python scraper family, so
`detect-ats.py`'s name-only detection loop can try Ashby the same way it
already tries Greenhouse and Lever.

Two slug-resolution paths, unlike `ashby.mjs` (which only supports the first):

1. `careers_url` given — parse the slug directly out of a known
   `jobs.ashbyhq.com/<slug>` URL, exactly like `ashby.mjs` does. Always correct
   when available.
2. No `careers_url` — guess the slug via `normalize_company_name`, the same
   name-guess-then-verify-with-a-404-check approach `greenhouse/scraper.py`
   and `lever/scraper.py` already use. **This guess path is new, not already
   proven in this repo** — it was spot-checked live against 12 real companies
   before being added here: name-guessing resolved 9/12 correctly (ashby,
   vanta, replit, notion, ramp, linear, substack, mercury, openai) and missed
   3 (retool, ironcladapp, anthropic — all three 404 under their normalized
   name, meaning either they don't use Ashby or use a slug that doesn't match
   their legal/common name). A 404 here is reported as `found: False`, same as
   Greenhouse/Lever's own guess-miss behavior — never treated as a confirmed
   "this company doesn't use Ashby."
"""

from __future__ import annotations

import argparse
import html
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from scrapers.common.config import REQUEST_TIMEOUT, SCRAPER_VERSION
from scrapers.common.normalize import normalize_company_name, read_companies_from_file
from scrapers.common.rate_limiter import RateLimiter
from scrapers.common.retry import retry_request
from scrapers.common.schema_validator import validate_job_record

ATS_SOURCE = "ashby"

CAREERS_URL_RE = re.compile(r"jobs\.ashbyhq\.com/([^/?#]+)", re.IGNORECASE)


def slug_from_careers_url(careers_url: str) -> str | None:
    match = CAREERS_URL_RE.search(careers_url or "")
    return match.group(1) if match else None


def posting_api_url(company_slug: str) -> str:
    # includeCompensation=true matches ashby.mjs; without it some boards omit
    # the compensation block entirely rather than returning it empty.
    return f"https://api.ashbyhq.com/posting-api/job-board/{company_slug}?includeCompensation=true"


def public_url(company_slug: str) -> str:
    return f"https://jobs.ashbyhq.com/{company_slug}"


def html_to_text(markup: str) -> str:
    """Plain text from Ashby's descriptionHtml field (reuses greenhouse/scraper.py's approach)."""
    unescaped = html.unescape(markup or "")
    text = re.sub(r"<(br|/p|/li|/h[1-6]|/div)[^>]*>", "\n", unescaped, flags=re.IGNORECASE)
    text = html.unescape(re.sub(r"<[^>]+>", " ", text))
    return re.sub(r"[ \t\r\f\v]+", " ", re.sub(r"\n\s*\n+", "\n", text)).strip()


def scraped_at() -> str:
    return datetime.now(timezone.utc).isoformat()


def job_salary_range(job: dict[str, Any]) -> str:
    comp = job.get("compensation") or {}
    summary = comp.get("compensationTierSummary") if isinstance(comp, dict) else None
    return str(summary or "")


# Ashby's employmentType is a camelCase enum ("FullTime", "PartTime", "Intern",
# "Contract", "Temporary", "Apprenticeship", ...) — schema_validator.py's
# VALID_EMPLOYMENT_TYPES only allows the hyphenated forms Greenhouse/Lever
# already normalize to, plus "". Map the ones with a clear match; anything
# else (e.g. "Temporary", "Apprenticeship") becomes "" rather than fail
# validation on a value this schema was never extended to cover.
EMPLOYMENT_TYPE_MAP = {
    "fulltime": "Full-time",
    "parttime": "Part-time",
    "contract": "Contract",
    "intern": "Intern",
}


def normalize_employment_type(raw: str) -> str:
    return EMPLOYMENT_TYPE_MAP.get(str(raw or "").lower(), "")


def normalize_job(job: dict[str, Any], company_name: str, company_slug: str) -> dict[str, Any]:
    job_id = str(job.get("id") or job.get("jobUrl") or "")
    source_url = str(job.get("jobUrl") or public_url(company_slug))
    return {
        "job_id": job_id,
        "title": str(job.get("title") or ""),
        "company_name": company_name,
        "company_slug": company_slug,
        "ats_source": ATS_SOURCE,
        "source_url": source_url,
        "apply_url": str(job.get("applyUrl") or source_url),
        "location": str(job.get("location") or ""),
        "department": str(job.get("department") or ""),
        "employment_type": normalize_employment_type(job.get("employmentType")),
        "date_posted": str(job.get("publishedAt") or ""),
        "description_text": html_to_text(str(job.get("descriptionHtml") or "")),
        "description_html": html.unescape(str(job.get("descriptionHtml") or "")),
        "salary_range": job_salary_range(job),
        "metadata": {
            "scraped_at": scraped_at(),
            "scraper_version": SCRAPER_VERSION,
            "extraction_status": "success",
        },
    }


def fetch_jobs(
    company_name: str,
    careers_url: str | None = None,
    timeout: int = REQUEST_TIMEOUT,
) -> dict[str, Any]:
    slug_from_url = slug_from_careers_url(careers_url) if careers_url else None
    company_slug = slug_from_url or normalize_company_name(company_name)
    slug_source = "careers_url" if slug_from_url else "name_guess"
    url = posting_api_url(company_slug)
    response = retry_request(url, timeout=timeout)

    if response is None:
        return {
            "found": False,
            "status_code": None,
            "company_name": company_name,
            "company_slug": company_slug,
            "slug_source": slug_source,
            "url": url,
            "jobs": [],
            "raw": {},
            "error": "request_failed",
        }

    if response.status_code == 404:
        return {
            "found": False,
            "status_code": response.status_code,
            "company_name": company_name,
            "company_slug": company_slug,
            "slug_source": slug_source,
            "url": url,
            "jobs": [],
            "raw": {},
            "error": "",
        }

    if response.status_code != 200:
        return {
            "found": False,
            "status_code": response.status_code,
            "company_name": company_name,
            "company_slug": company_slug,
            "slug_source": slug_source,
            "url": url,
            "jobs": [],
            "raw": {},
            "error": f"unexpected_status_{response.status_code}",
        }

    raw = response.json()
    raw_jobs = raw.get("jobs", []) if isinstance(raw, dict) else []
    jobs = [normalize_job(job, company_name, company_slug) for job in raw_jobs]

    valid_jobs = []
    errors = []
    for job in jobs:
        valid, job_errors = validate_job_record(job)
        if valid:
            valid_jobs.append(job)
        else:
            errors.append({"job_id": job.get("job_id"), "errors": job_errors})

    return {
        "found": True,
        "status_code": response.status_code,
        "company_name": company_name,
        "company_slug": company_slug,
        "slug_source": slug_source,
        "url": url,
        "public_url": public_url(company_slug),
        "open_job_count": len(valid_jobs),
        "jobs": valid_jobs,
        "raw": raw,
        "validation_errors": errors,
        "error": "",
    }


def save_result(result: dict[str, Any], output_dir: Path) -> None:
    company_dir = output_dir / result["company_slug"]
    company_dir.mkdir(parents=True, exist_ok=True)
    (company_dir / "jobs.json").write_text(
        json.dumps(result["raw"], indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    metadata = {
        "original_name": result["company_name"],
        "normalized_name": result["company_slug"],
        "slug_source": result.get("slug_source", "name_guess"),
        "ats_source": ATS_SOURCE,
        "job_count": result.get("open_job_count", 0),
        "url": result.get("public_url", result["url"]),
        "api_url": result["url"],
        "scraped_at": scraped_at(),
        "validation_error_count": len(result.get("validation_errors", [])),
    }
    (company_dir / "metadata.json").write_text(
        json.dumps(metadata, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    (company_dir / "normalized_jobs.json").write_text(
        json.dumps(result["jobs"], indent=2, ensure_ascii=False),
        encoding="utf-8",
    )


def process_companies(companies: list[str], output_dir: Path, delay: float) -> dict[str, Any]:
    limiter = RateLimiter(min_delay=delay)
    summary = {"found": [], "not_found": [], "errors": []}

    for index, company in enumerate(companies, start=1):
        limiter.wait()
        result = fetch_jobs(company)
        label = f"[{index}/{len(companies)}] {company} -> {result['company_slug']}"

        if result["found"]:
            save_result(result, output_dir)
            summary["found"].append({
                "company": company,
                "slug": result["company_slug"],
                "open_job_count": result["open_job_count"],
            })
            print(f"{label}: found {result['open_job_count']} jobs")
        elif result["error"]:
            summary["errors"].append({
                "company": company,
                "slug": result["company_slug"],
                "error": result["error"],
            })
            print(f"{label}: error {result['error']}")
        else:
            summary["not_found"].append(company)
            print(f"{label}: not found")

    output_dir.mkdir(parents=True, exist_ok=True)
    (output_dir / "summary.json").write_text(
        json.dumps(summary, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description="Scrape Ashby job boards.")
    parser.add_argument("companies", nargs="*", help="Company names to check (slug guessed from name).")
    parser.add_argument("-f", "--file", help="Company names file, one per line.")
    parser.add_argument("-o", "--output", type=Path, default=Path("data/ats/ashby"))
    parser.add_argument("-d", "--delay", type=float, default=0.5)
    args = parser.parse_args()

    companies: list[str] = []
    if args.file:
        companies.extend(read_companies_from_file(args.file))
    companies.extend(args.companies)

    if not companies:
        parser.print_help()
        sys.exit(1)

    process_companies(companies, args.output, args.delay)


if __name__ == "__main__":
    main()
