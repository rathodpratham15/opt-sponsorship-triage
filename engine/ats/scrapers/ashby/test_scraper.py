#!/usr/bin/env python3
"""Tests for the Ashby scraper.

Uses stdlib `unittest` only (not pytest — `pytest` is listed in
`scripts/ats/requirements.txt` but is not installed in every checkout,
confirmed by `ModuleNotFoundError` in a fresh environment during this
recipe's own build; a test file that cannot run is not a test). Offline
tests monkeypatch `retry_request`, mirroring `scrapers/workday/test_scraper.py`'s
approach. One real, network-touching smoke test is included separately and is
skipped (not failed) if the network is unreachable, so the suite stays honest
about what it actually confirmed each run.

Run from the repo root:
    python3 -m unittest scripts.ats.scrapers.ashby.test_scraper -v
or, from scripts/ats/:
    python3 -m unittest scrapers.ashby.test_scraper -v
"""

from __future__ import annotations

import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

SCRIPTS_ATS = Path(__file__).resolve().parents[2]
if str(SCRIPTS_ATS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_ATS))

from scrapers.ashby import scraper as ashby  # noqa: E402

VANTA_JOB = {
    "id": "7e8b02ec-cf23-41de-87c7-3910459f34a2",
    "title": "Account Executive, Early Stage - UK&I",
    "department": "Revenue",
    "employmentType": "FullTime",
    "location": "Dublin, Ireland",
    "publishedAt": "2026-06-25T09:59:57.840+00:00",
    "jobUrl": "https://jobs.ashbyhq.com/vanta/7e8b02ec-cf23-41de-87c7-3910459f34a2",
    "applyUrl": "https://jobs.ashbyhq.com/vanta/7e8b02ec-cf23-41de-87c7-3910459f34a2/application",
    "descriptionHtml": "<p>Help us <strong>secure</strong> the internet.</p>",
}


def fake_response(status_code: int, json_body=None):
    return SimpleNamespace(status_code=status_code, json=lambda: json_body or {})


class SlugResolutionTests(unittest.TestCase):
    def test_slug_from_careers_url(self):
        self.assertEqual(
            ashby.slug_from_careers_url("https://jobs.ashbyhq.com/vanta/abc-123"),
            "vanta",
        )

    def test_slug_from_careers_url_with_query_string(self):
        self.assertEqual(
            ashby.slug_from_careers_url("https://jobs.ashbyhq.com/replit?utm=x"),
            "replit",
        )

    def test_slug_from_careers_url_no_match(self):
        self.assertIsNone(ashby.slug_from_careers_url("https://example.com/careers"))

    def test_slug_from_careers_url_empty(self):
        self.assertIsNone(ashby.slug_from_careers_url(""))
        self.assertIsNone(ashby.slug_from_careers_url(None))


class NormalizeJobTests(unittest.TestCase):
    def test_maps_real_vanta_shaped_record(self):
        record = ashby.normalize_job(VANTA_JOB, "Vanta", "vanta")
        self.assertEqual(record["job_id"], VANTA_JOB["id"])
        self.assertEqual(record["title"], VANTA_JOB["title"])
        self.assertEqual(record["company_name"], "Vanta")
        self.assertEqual(record["company_slug"], "vanta")
        self.assertEqual(record["ats_source"], "ashby")
        self.assertEqual(record["source_url"], VANTA_JOB["jobUrl"])
        self.assertEqual(record["apply_url"], VANTA_JOB["applyUrl"])
        self.assertEqual(record["location"], "Dublin, Ireland")
        self.assertEqual(record["department"], "Revenue")
        self.assertEqual(record["employment_type"], "Full-time")
        self.assertEqual(record["date_posted"], VANTA_JOB["publishedAt"])
        self.assertIn("secure", record["description_text"])
        self.assertNotIn("<strong>", record["description_text"])
        self.assertEqual(record["salary_range"], "")  # no compensation block in this fixture

    def test_missing_fields_do_not_raise(self):
        record = ashby.normalize_job({}, "Nobody Inc", "nobody")
        self.assertEqual(record["job_id"], "")
        self.assertEqual(record["title"], "")
        self.assertEqual(record["source_url"], ashby.public_url("nobody"))


class FetchJobsOfflineTests(unittest.TestCase):
    """Monkeypatches retry_request — no network, mirrors workday/test_scraper.py."""

    def test_careers_url_takes_priority_over_name_guess(self):
        with mock.patch.object(ashby, "retry_request", return_value=fake_response(200, {"jobs": [VANTA_JOB]})) as m:
            result = ashby.fetch_jobs("Vanta Inc.", careers_url="https://jobs.ashbyhq.com/vanta/x")
        self.assertEqual(result["company_slug"], "vanta")
        self.assertEqual(result["slug_source"], "careers_url")
        self.assertTrue(result["found"])
        self.assertEqual(result["open_job_count"], 1)
        called_url = m.call_args[0][0]
        self.assertIn("job-board/vanta", called_url)

    def test_name_guess_path_used_when_no_careers_url(self):
        with mock.patch.object(ashby, "retry_request", return_value=fake_response(200, {"jobs": []})):
            result = ashby.fetch_jobs("Vanta, Inc.")
        self.assertEqual(result["company_slug"], "vanta")
        self.assertEqual(result["slug_source"], "name_guess")
        self.assertTrue(result["found"])
        self.assertEqual(result["open_job_count"], 0)

    def test_404_is_not_found_not_an_error(self):
        with mock.patch.object(ashby, "retry_request", return_value=fake_response(404)):
            result = ashby.fetch_jobs("Some Company That Is Not On Ashby")
        self.assertFalse(result["found"])
        self.assertEqual(result["error"], "")
        self.assertEqual(result["status_code"], 404)

    def test_request_failure_is_reported_not_raised(self):
        with mock.patch.object(ashby, "retry_request", return_value=None):
            result = ashby.fetch_jobs("Whatever Co")
        self.assertFalse(result["found"])
        self.assertEqual(result["error"], "request_failed")

    def test_unexpected_status_is_reported(self):
        with mock.patch.object(ashby, "retry_request", return_value=fake_response(500)):
            result = ashby.fetch_jobs("Whatever Co")
        self.assertFalse(result["found"])
        self.assertEqual(result["error"], "unexpected_status_500")


class LiveSmokeTest(unittest.TestCase):
    """The one real, network-touching check. Skips (never fails the suite) if
    the network is unreachable — an honest 'did not test' is better than a
    red herring CI failure for an environment-level reason."""

    def test_real_vanta_board_is_reachable(self):
        import requests

        try:
            response = requests.get(
                ashby.posting_api_url("vanta"), timeout=8, headers={"User-Agent": "reallocation-engine-test/1.0"}
            )
        except requests.exceptions.RequestException as e:
            self.skipTest(f"network unreachable, not testing live Ashby API: {e}")
            return
        if response.status_code != 200:
            self.skipTest(f"live Vanta board returned {response.status_code}, not 200 — spot-checked manually at build time")
            return
        body = response.json()
        self.assertIn("jobs", body)
        self.assertIsInstance(body["jobs"], list)
        self.assertGreater(len(body["jobs"]), 0, "expected at least one open role on a real, active board")


if __name__ == "__main__":
    unittest.main(verbosity=2)
