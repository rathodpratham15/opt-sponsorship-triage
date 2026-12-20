#!/usr/bin/env bash
# One command to check this project end-to-end after a fresh `git clone` --
# no setup beyond Python 3 (stdlib only for steps 1-3; Node/npm only for
# step 4, and step 4 skips itself cleanly if npm isn't installed).
#
# Usage: ./verify.sh
#
# Runs, in order: the real engine test suite, the ethics/privacy gate, one
# real sample triage run (no network -- Gate 6 liveness is opt-in and not
# run here, see README.md for that command), and the web frontend's
# typecheck + build. Prints a PASS/FAIL line per step and a final count;
# exits nonzero if anything failed.
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

pass=0
fail=0
section() { printf '\n=== %s ===\n' "$1"; }
record() { if [ "$1" -eq 0 ]; then pass=$((pass + 1)); echo "PASS"; else fail=$((fail + 1)); echo "FAIL"; fi; }

section "1/4 -- Engine test suite (Gates 1-6, black-box, no network)"
python3 engine/tests/test_opt_sponsorship_triage.py
record $?

section "2/4 -- Ethics / privacy gate (secret scan + PII-exposure check)"
python3 ethics_privacy_gate.py
record $?

section "3/4 -- A real sample triage run (Gates 1-5, no network)"
python3 engine/opt_sponsorship_triage.py \
  --program-end 2026-12-31 --opt-start 2027-02-01 --stem-opt-elected yes \
  --keyword software --keyword platform --keyword backend --keyword infrastructure
run_status=$?
if [ "$run_status" -eq 0 ]; then
  echo "(the report just written under reports/generated/ is the one to open and read)"
fi
record "$run_status"

section "4/4 -- Web frontend typecheck + build"
if command -v npm >/dev/null 2>&1; then
  (cd web && npm install --silent && npm run lint && npm run build)
  record $?
else
  echo "SKIPPED -- npm not found on this machine. See web/README.md to run the UI by hand."
fi

section "Result"
echo "$pass check(s) passed, $fail check(s) failed."
[ "$fail" -eq 0 ]
