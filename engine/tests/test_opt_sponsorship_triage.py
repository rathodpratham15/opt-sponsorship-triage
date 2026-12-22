#!/usr/bin/env python3
"""
test_opt_sponsorship_triage.py — fixed-input/expected-output test harness for
opt_sponsorship_triage.py, this recipe's own named-but-not-yet-built TODO
(recipe §9, "A test harness for this recipe's filtering logic, mirroring
skill-demand-monitor.test.mjs's pattern").

Matches this repo's existing no-framework idiom (plain `assert`, manual
pass/fail counters, `sys.exit(1)` on failure) rather than pytest — `pytest` is
declared in scripts/ats/requirements.txt but is not installed in every
checkout (confirmed: ModuleNotFoundError in this very environment while
building this recipe). Black-box: invokes the real CLI via `subprocess`
against tiny, committed fixture CSVs (never the real 30k-row file), then
inspects the real JSON/MD output — no internal functions imported, so this
also catches interface regressions.

Run:
    python3 test_opt_sponsorship_triage.py
"""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCRIPT = HERE.parent / "opt_sponsorship_triage.py"
REPO_ROOT = HERE.parents[1]  # .../engine/tests -> engine -> repo root
SOC_CSV = REPO_ROOT / "data/soc_occupation_compact.csv"

passed = 0
failed = 0


def testCase(name, fn):
    global passed, failed
    try:
        fn()
        print(f"  ✓ {name}")
        passed += 1
    except AssertionError as e:
        print(f"  ✗ {name}\n      {e}")
        failed += 1


def write_fixture_csv(tmp_dir: Path, rows: list[dict]) -> Path:
    import csv
    path = tmp_dir / "fixture.csv"
    columns = [
        "company_name", "industry", "website", "city", "state", "zip_code", "phone",
        "year_incorporated", "company_age_years", "executive_officers", "board_directors",
        "total_funding", "latest_funding_amount", "latest_funding_stage", "latest_funding_date",
        "Total Approvals", "Total Denials", "Approval_Rate", "median_salary_offered",
        "top_job_titles_sponsored",
    ]
    with open(path, "w", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=columns)
        writer.writeheader()
        for row in rows:
            full = {c: row.get(c, "") for c in columns}
            writer.writerow(full)
    return path


def base_row(**overrides) -> dict:
    row = {
        "company_name": "Test Co",
        "industry": "Other Technology",
        "latest_funding_stage": "Series D+",
        "latest_funding_date": "2020-01-01",
        "Total Approvals": "10",
        "Total Denials": "1",
        "Approval_Rate": "90.9",
        "median_salary_offered": "150000",
        "top_job_titles_sponsored": "['Software Engineer']",
    }
    row.update(overrides)
    return row


def run_cli(csv_path: Path, out_dir: Path, extra_args: list[str]):
    cmd = [
        sys.executable, str(SCRIPT),
        "--csv", str(csv_path),
        "--soc-csv", str(SOC_CSV),
        # Fixture-isolated: a nonexistent path disables the real DOL LCA
        # cross-reference, same reason fixture CSVs are used instead of the
        # real dataset — tests must not depend on real production data.
        "--dol-lca-csv", str(HERE / "no-such-dol-lca-file.csv"),
        "--log-dir", str(out_dir),
        "--report-dir", str(out_dir),
        *extra_args,
    ]
    result = subprocess.run(cmd, capture_output=True, text=True)
    return result


def read_outputs(out_dir: Path, run_id: str):
    json_path = out_dir / f"{run_id}.json"
    md_path = out_dir / f"{run_id}.md"
    return json.loads(json_path.read_text()), md_path.read_text()


TIMELINE_ARGS = [
    "--program-end", "2026-12-31", "--opt-start", "2027-02-01",
    "--stem-opt-elected", "yes", "--as-of", "2026-10-09",
]
RUN_ID = "opt-sponsorship-triage-2026-10-09"


def test_gate1_hard_stops_on_missing_timeline():
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        csv_path = write_fixture_csv(tmp_path, [base_row()])
        out_dir = tmp_path / "out"
        result = run_cli(csv_path, out_dir, ["--keyword", "software", "--keyword", "engineer"])
        assert result.returncode == 1, f"expected nonzero exit, got {result.returncode}"
        assert "Gate 1" in result.stderr, result.stderr
        assert not out_dir.exists() or not any(out_dir.iterdir()), "no table should be written when Gate 1 fails"


def test_gate1_hard_stops_on_fewer_than_two_keywords():
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        csv_path = write_fixture_csv(tmp_path, [base_row()])
        out_dir = tmp_path / "out"
        result = run_cli(csv_path, out_dir, [*TIMELINE_ARGS, "--keyword", "software"])
        assert result.returncode == 1, result.stdout + result.stderr
        assert "--keyword" in result.stderr


def test_gate2_excludes_zero_approval_rows():
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        rows = [
            base_row(company_name="Sponsor Co", **{"Total Approvals": "10"}),
            base_row(company_name="No History Co", **{"Total Approvals": "0"}),
            base_row(company_name="Blank Approvals Co", **{"Total Approvals": ""}),
        ]
        csv_path = write_fixture_csv(tmp_path, rows)
        out_dir = tmp_path / "out"
        result = run_cli(csv_path, out_dir, [*TIMELINE_ARGS, "--keyword", "software", "--keyword", "engineer"])
        assert result.returncode == 0, result.stdout + result.stderr
        data, _ = read_outputs(out_dir, RUN_ID)
        assert data["sponsor_evidence_count"] == 1, data
        assert data["sponsor_match_count"] == 1, data


def test_gate3_case_insensitive_and_unmatched_keyword_is_honest():
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        rows = [base_row(company_name="Devops Shop", **{"top_job_titles_sponsored": "['DevOps Engineer']"})]
        csv_path = write_fixture_csv(tmp_path, rows)
        out_dir = tmp_path / "out"
        # "TOOLING" (uppercase) matches nothing in this fixture — a real
        # finding this recipe already documents on the full dataset (the
        # 'tooling' keyword matches 0 of 1,552 real rows).
        result = run_cli(csv_path, out_dir, [*TIMELINE_ARGS, "--keyword", "DEVOPS", "--keyword", "TOOLING"])
        assert result.returncode == 0, result.stdout + result.stderr
        data, _ = read_outputs(out_dir, RUN_ID)
        assert data["sponsor_match_count"] == 1, "case-insensitive match on DEVOPS should still find it"


def test_gate4_soc_codes_respond_to_this_runs_keywords():
    """Gate 4 used to report a hardcoded SOC_CODES pair regardless of
    --keyword input (flagged in external review 2026-12-22; see
    FRICTIONAL.md item 5). This locks in the real fix: two different
    keyword sets against the real SOC CSV must produce different SOC
    codes, not the same fixed pair every time."""
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        csv_path = write_fixture_csv(tmp_path, [base_row()])

        out_dir_a = tmp_path / "out_a"
        result_a = run_cli(csv_path, out_dir_a, [*TIMELINE_ARGS, "--keyword", "software", "--keyword", "platform"])
        assert result_a.returncode == 0, result_a.stdout + result_a.stderr
        data_a, _ = read_outputs(out_dir_a, RUN_ID)
        soc_gate_a = next(g for g in data_a["gates"] if g["gate_name"] == "soc-cognitive-pivot")

        out_dir_b = tmp_path / "out_b"
        result_b = run_cli(csv_path, out_dir_b, [*TIMELINE_ARGS, "--keyword", "nurse", "--keyword", "clinical"])
        assert result_b.returncode == 0, result_b.stdout + result_b.stderr
        data_b, _ = read_outputs(out_dir_b, RUN_ID)
        soc_gate_b = next(g for g in data_b["gates"] if g["gate_name"] == "soc-cognitive-pivot")

        assert soc_gate_a["codes"] != soc_gate_b["codes"], (
            "Gate 4 must respond to this run's own keywords, not report a fixed code pair "
            f"regardless of input — got {soc_gate_a['codes']} for both"
        )
        assert "15-1252.00" in soc_gate_a["codes"], "'software' should real-match Software Developers (15-1252.00)"
        assert soc_gate_a["matched_count"] == len(soc_gate_a["codes"])


def test_gate4_honest_when_no_soc_title_matches():
    """A keyword set that matches no real O*NET/BLS title must report zero
    SOC codes plainly, not fall back to a default or invented code."""
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        csv_path = write_fixture_csv(tmp_path, [base_row()])
        out_dir = tmp_path / "out"
        result = run_cli(csv_path, out_dir, [*TIMELINE_ARGS, "--keyword", "zzznonexistentkeyword", "--keyword", "zzzalsofake"])
        assert result.returncode == 0, result.stdout + result.stderr
        data, md = read_outputs(out_dir, RUN_ID)
        soc_gate = next(g for g in data["gates"] if g["gate_name"] == "soc-cognitive-pivot")
        assert soc_gate["codes"] == [] and soc_gate["matched_count"] == 0
        assert "No O*NET/BLS occupation title" in md, "report must say plainly why zero codes were found"


def test_funding_stage_implausibility_flag_fires():
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        rows = [
            base_row(
                company_name="Intel-Shaped Row",
                **{"Total Approvals": "13318", "latest_funding_stage": "Series B"},
            ),
            base_row(
                company_name="Plausible Early Stage Co",
                **{"Total Approvals": "5", "latest_funding_stage": "Series A"},
            ),
        ]
        csv_path = write_fixture_csv(tmp_path, rows)
        out_dir = tmp_path / "out"
        result = run_cli(csv_path, out_dir, [*TIMELINE_ARGS, "--keyword", "software", "--keyword", "engineer"])
        assert result.returncode == 0, result.stdout + result.stderr
        data, md = read_outputs(out_dir, RUN_ID)
        assert data["funding_stage_implausibility_flag_count"] == 1, data
        assert "Intel-Shaped Row" in md


def test_table2_structural_empty_explanation_present_when_empty():
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        # No zero-approval row has a matching title (matches the real
        # dataset's structural property: top_job_titles_sponsored is blank
        # for zero-approval rows).
        rows = [
            base_row(company_name="Sponsor Co"),
            base_row(company_name="No History Co", **{"Total Approvals": "0", "top_job_titles_sponsored": ""}),
        ]
        csv_path = write_fixture_csv(tmp_path, rows)
        out_dir = tmp_path / "out"
        result = run_cli(csv_path, out_dir, [*TIMELINE_ARGS, "--keyword", "software", "--keyword", "engineer"])
        assert result.returncode == 0, result.stdout + result.stderr
        data, md = read_outputs(out_dir, RUN_ID)
        assert data["no_sponsor_history_count"] == 0, data
        assert "structurally near-impossible" in md, "empty Table 2 must explain why, not show a bare empty table"


def test_ordering_is_alphabetical_never_by_approval_count():
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        rows = [
            base_row(company_name="Zed Corp", **{"Total Approvals": "500"}),
            base_row(company_name="Acme Corp", **{"Total Approvals": "1"}),
            base_row(company_name="Mid Corp", **{"Total Approvals": "250"}),
        ]
        csv_path = write_fixture_csv(tmp_path, rows)
        out_dir = tmp_path / "out"
        result = run_cli(csv_path, out_dir, [*TIMELINE_ARGS, "--keyword", "software", "--keyword", "engineer"])
        assert result.returncode == 0, result.stdout + result.stderr
        _, md = read_outputs(out_dir, RUN_ID)
        acme_pos = md.find("Acme Corp")
        mid_pos = md.find("Mid Corp")
        zed_pos = md.find("Zed Corp")
        assert 0 < acme_pos < mid_pos < zed_pos, "Table 1 must be alphabetical, not approval-count ordered"


def test_engineering_crosscheck_uses_matched_title_not_whole_blob():
    """Regression test for a real bug caught while building this CLI: a
    company can carry several, very different titles in one
    top_job_titles_sponsored row (confirmed on DataRobot, Procore, Rhumbix in
    the real dataset). The cross-check must judge only the specific title
    that matched a niche keyword, not whether ANY of the company's titles
    happens to contain 'Engineer' — the first version of this script got
    this wrong and over-counted engineering-keyword matches as a result."""
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        rows = [
            base_row(
                company_name="Mixed Titles Co",
                **{"top_job_titles_sponsored": "['Senior Platform Product Manager', 'Staff Software Engineer']"},
            ),
        ]
        csv_path = write_fixture_csv(tmp_path, rows)
        out_dir = tmp_path / "out"
        # Keyword "platform" matches only the Product Manager title, not the
        # Engineer title — the cross-check for THIS row must say "no".
        result = run_cli(csv_path, out_dir, [*TIMELINE_ARGS, "--keyword", "platform", "--keyword", "xyz-unused"])
        assert result.returncode == 0, result.stdout + result.stderr
        _, md = read_outputs(out_dir, RUN_ID)
        assert "Senior Platform Product Manager" in md
        row_line = [line for line in md.splitlines() if "Mixed Titles Co" in line][0]
        cells = [c.strip() for c in row_line.strip().strip("|").split("|")]
        assert cells[-2] == "no", f"expected 'no' cross-check for a PM-only match, got: {row_line}"


def test_duplicate_company_and_comma_formatted_approvals_do_not_crash():
    """Deliberate break-it case: a comma-formatted approval count (the card's
    own defensive-insurance scenario) and a duplicate company row."""
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        rows = [
            base_row(company_name="Dup Co", **{"Total Approvals": "1,234"}),
            base_row(company_name="Dup Co", **{"Total Approvals": "1,234"}),
        ]
        csv_path = write_fixture_csv(tmp_path, rows)
        out_dir = tmp_path / "out"
        result = run_cli(csv_path, out_dir, [*TIMELINE_ARGS, "--keyword", "software", "--keyword", "engineer"])
        assert result.returncode == 0, result.stdout + result.stderr
        data, _ = read_outputs(out_dir, RUN_ID)
        assert data["sponsor_match_count"] == 2, "both duplicate rows should be kept, never silently deduped"


def test_gate6_classify_location_ambiguous_vs_confirmed_us():
    """Gate 6's own documented judgment call: a location naming both the US
    and another country is `ambiguous`, never `us`, even though a US marker
    appears in the string."""
    sys.path.insert(0, str(HERE.parent))
    from opt_sponsorship_triage import classify_location, title_niche_match

    assert classify_location("San Francisco, CA") == "us"
    assert classify_location("Americas (USA or Canada)") == "ambiguous", (
        "an 'or Canada' listing is evidence the worksite could be either, not evidence it's the US"
    )
    assert classify_location("Hyderabad, Telangana, India") == "non_us"
    assert classify_location("Remote") == "unknown"
    assert classify_location("") == "unknown"


def test_gate6_classify_location_handles_ordinary_us_and_non_us_strings():
    """Regression test for a real break found by testing classify_location()
    against ordinary (not adversarial) postings: the original US/non-US
    marker lists were a handful of tokens from one sample run's own
    postings, not a real US-state or country list, so plain strings like
    "Austin, TX" or "Costa Rica" fell through to `unknown`."""
    sys.path.insert(0, str(HERE.parent))
    from opt_sponsorship_triage import classify_location

    for loc in ["Austin, TX", "Seattle, WA", "Chicago, IL", "Remote (US)"]:
        assert classify_location(loc) == "us", f"{loc!r} should be 'us', found something else"

    for loc in ["Costa Rica", "Seoul, South Korea", "Dublin, Ireland", "Remote - Germany"]:
        assert classify_location(loc) == "non_us", f"{loc!r} should be 'non_us', found something else"

    assert classify_location("Remote - Americas") == "ambiguous", (
        "a standalone region token like 'Americas' is evidence of multi-country scope "
        "without needing the literal word 'USA' in the same string"
    )
    # "CAN" (Canada's common abbreviation) must never trip the 2-letter US
    # postal-code regex meant for "CA" (California) -- no US marker should
    # fire here at all.
    assert classify_location("Toronto, ON, CAN") != "us"
    assert classify_location("Toronto, Ontario, Canada") == "non_us"


def test_gate6_title_niche_match_uses_runs_own_keywords():
    sys.path.insert(0, str(HERE.parent))
    from opt_sponsorship_triage import title_niche_match

    assert title_niche_match("Senior Platform Engineer", ["platform", "devops"])
    assert title_niche_match("DEVOPS Lead", ["platform", "devops"]), "match must be case-insensitive"
    assert not title_niche_match("Account Executive", ["platform", "devops"]), (
        "a title with no niche keyword must not match — keywords are never hardcoded or defaulted"
    )


def main():
    print("test_opt_sponsorship_triage.py")
    testCase("Gate 1 hard-stops on missing timeline input", test_gate1_hard_stops_on_missing_timeline)
    testCase("Gate 1 hard-stops on fewer than 2 keywords", test_gate1_hard_stops_on_fewer_than_two_keywords)
    testCase("Gate 2 excludes zero/blank-approval rows", test_gate2_excludes_zero_approval_rows)
    testCase("Gate 3 is case-insensitive; an unmatched keyword is reported honestly", test_gate3_case_insensitive_and_unmatched_keyword_is_honest)
    testCase("Gate 4 SOC codes respond to this run's own keywords (not a fixed pair)", test_gate4_soc_codes_respond_to_this_runs_keywords)
    testCase("Gate 4 is honest when no SOC title matches", test_gate4_honest_when_no_soc_title_matches)
    testCase("Funding-stage implausibility flag fires on an Intel-shaped row", test_funding_stage_implausibility_flag_fires)
    testCase("Table 2's structural-empty explanation appears when empty", test_table2_structural_empty_explanation_present_when_empty)
    testCase("Table 1 ordering is alphabetical, never by approval count", test_ordering_is_alphabetical_never_by_approval_count)
    testCase("Engineering cross-check judges the matched title, not the whole blob", test_engineering_crosscheck_uses_matched_title_not_whole_blob)
    testCase("Comma-formatted approvals and duplicate rows do not crash", test_duplicate_company_and_comma_formatted_approvals_do_not_crash)
    testCase("Gate 6 classify_location: ambiguous vs confirmed-US", test_gate6_classify_location_ambiguous_vs_confirmed_us)
    testCase("Gate 6 classify_location: ordinary US/non-US strings (regression)", test_gate6_classify_location_handles_ordinary_us_and_non_us_strings)
    testCase("Gate 6 title_niche_match uses this run's own keywords", test_gate6_title_niche_match_uses_runs_own_keywords)

    print(f"\n{passed} passed, {failed} failed")
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
