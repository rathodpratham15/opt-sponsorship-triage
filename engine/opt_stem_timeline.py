#!/usr/bin/env python3
"""
opt_stem_timeline.py — per-student OPT/STEM-OPT H-1B registration-window tier.

Proposed by recipes/cases/2026fa/rathodpratham15-opt-sponsorship-triage.md,
Gate 5. Stdlib only. This computes a SINGLE tag for the whole run (it has no
company-side input), never a per-company column — see the recipe's Gate 5
fix note for why an earlier draft of this recipe implied otherwise.

Inputs are entirely student-side: program-end date, OPT start date, and
whether STEM OPT is elected. Gate 1 requires program-end explicitly, and this
script uses it to validate that OPT start falls within the real EAD rule: 90
days before program end to 60 days after. Output: how many annual H-1B
cap-registration windows (March registration, October 1 start, standard
USCIS cap-subject cycle) a company could still use to sponsor this student
without a gap in work authorization, counted from --as-of (default: today).

Tiers:
  safe                  2 or more registration windows remain
  compressed             exactly 1 registration window remains
  cap-subject-mismatch   0 windows remain — only a cap-exempt employer could
                          sponsor this student without a gap

Conservative-by-design note: a window only counts here if the October 1
cap-subject start date falls on or before the authorization end date. Real
cap-gap protection is based on the petition being *filed* while the student
is still in valid status (the April-June filing period after March
registration), and extends status past that point for a filed, pending, or
approved petition — current USCIS rules should be checked for the exact
cap-gap duration in effect. This script does not model that extension, so it
can undercount usable windows for a student whose authorization ends roughly
between April and October of a given year (a petition filed before that end
date could still succeed under cap-gap even if October 1 falls after it).
This is a known conservative simplification, not an unmodeled edge case to
silently ignore — treat a `compressed` or `cap-subject-mismatch` result as a
reason to check current cap-gap rules by hand before concluding no options
remain, not as a final legal answer either way.

This does not model lottery odds or cap-exempt eligibility — those are named,
not computed, in the recipe's "What it cannot verify" section.
"""
import argparse
import calendar
import sys
from datetime import date


def add_months(d: date, months: int) -> date:
    month_index = d.month - 1 + months
    year = d.year + month_index // 12
    month = month_index % 12 + 1
    last_day_of_month = calendar.monthrange(year, month)[1]
    day = min(d.day, last_day_of_month)
    return date(year, month, day)


def validate_opt_start(program_end: date, opt_start: date) -> None:
    delta_days = (opt_start - program_end).days
    if not (-90 <= delta_days <= 60):
        raise ValueError(
            f"OPT start ({opt_start.isoformat()}) is {delta_days} days from "
            f"program end ({program_end.isoformat()}) — outside the real EAD "
            "filing window of 90 days before to 60 days after program end."
        )


def compute_tier(program_end: date, opt_start: date, stem_opt_elected: bool, as_of: date = None):
    validate_opt_start(program_end, opt_start)
    as_of = as_of or date.today()
    opt_end = add_months(opt_start, 12)
    auth_end = add_months(opt_end, 24) if stem_opt_elected else opt_end

    windows = []
    for year in range(as_of.year, auth_end.year + 2):
        registration_opens = date(year, 3, 1)
        cap_subject_start = date(year, 10, 1)
        if registration_opens >= as_of and cap_subject_start <= auth_end:
            windows.append(year)

    if len(windows) >= 2:
        tier = "safe"
    elif len(windows) == 1:
        tier = "compressed"
    else:
        tier = "cap-subject-mismatch"

    return {
        "as_of": as_of.isoformat(),
        "program_end": program_end.isoformat(),
        "opt_start": opt_start.isoformat(),
        "opt_end": opt_end.isoformat(),
        "stem_opt_elected": stem_opt_elected,
        "authorization_end": auth_end.isoformat(),
        "usable_registration_windows": windows,
        "tier": tier,
    }


def parse_date(s: str) -> date:
    return date.fromisoformat(s)


def main():
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    p.add_argument("--program-end", required=True, type=parse_date, help="YYYY-MM-DD")
    p.add_argument("--opt-start", required=True, type=parse_date, help="YYYY-MM-DD")
    p.add_argument("--stem-opt-elected", choices=["yes", "no"], required=True)
    p.add_argument("--as-of", type=parse_date, default=None, help="YYYY-MM-DD, default today")
    args = p.parse_args()

    result = compute_tier(
        args.program_end,
        args.opt_start,
        args.stem_opt_elected == "yes",
        args.as_of,
    )
    for k, v in result.items():
        print(f"{k}: {v}")


if __name__ == "__main__":
    if len(sys.argv) > 1:
        main()
    else:
        # Self-test with generic illustrative dates (a "Dec-grad STEM case"),
        # not this student's real private dates — per the recipe's Logging
        # Rules (§8), real OPT/program-end dates are never published verbatim.
        safe_case = compute_tier(
            program_end=date(2026, 12, 31),
            opt_start=date(2027, 2, 1),
            stem_opt_elected=True,
            as_of=date(2026, 10, 9),
        )
        print("Dec-grad STEM case (STEM OPT elected, checked ~3 months before program end):")
        for k, v in safe_case.items():
            print(f"  {k}: {v}")
        assert safe_case["tier"] == "safe", safe_case["tier"]

        compressed_case = compute_tier(
            program_end=date(2026, 10, 15),
            opt_start=date(2026, 11, 1),
            stem_opt_elected=False,
            as_of=date(2026, 10, 9),
        )
        print("\nCompressed case (no STEM OPT election, only one registration window fits):")
        for k, v in compressed_case.items():
            print(f"  {k}: {v}")
        assert compressed_case["tier"] == "compressed", compressed_case["tier"]

        mismatch_case = compute_tier(
            program_end=date(2026, 6, 1),
            opt_start=date(2026, 7, 1),
            stem_opt_elected=False,
            as_of=date(2027, 4, 1),
        )
        print("\nMismatch case (no STEM OPT, checked after this year's March window closed):")
        for k, v in mismatch_case.items():
            print(f"  {k}: {v}")
        assert mismatch_case["tier"] == "cap-subject-mismatch", mismatch_case["tier"]

        # add_months regression check: a Jan 30 start should not clip to the
        # 28th when the target month has 29-31 days.
        assert add_months(date(2027, 1, 30), 1) == date(2027, 2, 28), add_months(date(2027, 1, 30), 1)
        assert add_months(date(2028, 1, 30), 1) == date(2028, 2, 29), add_months(date(2028, 1, 30), 1)
        assert add_months(date(2027, 1, 31), 1) == date(2027, 2, 28)
        assert add_months(date(2027, 3, 31), 1) == date(2027, 4, 30)

        print("\nSelf-test passed: all three tiers behave as expected, and add_months "
              "no longer clips end-of-month dates to the 28th.")
