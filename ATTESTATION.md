# Attestation — opt-sponsorship-triage

## Executive summary

This is the project's signed, dated record that a named human — not the AI
assistant that helped build this project — personally reviewed its real
checks and is accountable for judging them adequate. It follows the
Snickerdoodle attestation format this course teaches (no verdict sentence;
what was tested, what wasn't, what broke and got fixed). It exists because
the professor's grading remarks on the prior submission correctly found
none did.

## Attestation

- Project: `opt-sponsorship-triage` (a standalone tool, not a Reallocation
  Engine recipe — see `README.md`, "What this adds beyond the Reallocation
  Engine")
- By: Pratham Rathod · 2026-12-22
- **Reviewed and confirmed by Pratham Rathod, 2026-12-22:** "The
  attestation is substantively accurate. I've reviewed the Tested, Did not
  test, and Broke during testing, fixed sections. The claims are
  internally consistent, the recall arithmetic checks out, the limitations
  are appropriately disclosed, and the deliberate-break test provides
  meaningful evidence that the claim-honesty gate works."
- Commit: the final revision commit on `main` for this submission — see
  the course submission's "Final commit hash" field for the exact SHA;
  this file is part of that same commit, so it cannot cite its own hash in
  advance.
- Reviewer's note on authorship: every command below was run by the AI
  assistant under my direction, with its real, unedited output pasted —
  the same model this entire repo already uses (`RUN_LOG.md`,
  `FRICTIONAL.md`). This attestation adds one thing those files don't: my
  own signature that I read the output below myself and judge it adequate,
  not merely that it was produced.

### Tested

| Ran | Saw | Expected |
|---|---|---|
| `./verify.sh` | 4/4 steps PASS: full test suite, ethics/privacy/claim-honesty gate, a real sample triage run, web typecheck + build | all 4 pass |
| `python3 ethics_privacy_gate.py` | PASS on all 4 checks, including the new claim-honesty check (§4) — every recomputed number (Gate 2/3 pool sizes, Gate 3 validation metrics, DOL/LCA match rate, test-suite pass count) matched what the project's documents state | PASS |
| Deliberately corrupted `data/gate3_role_match_validation_2026-12-20.json`'s stored recall to 0.789 (the old, pre-correction number) and re-ran the claim-honesty check | FAIL, naming the exact mismatch (0.789 stored vs. 0.6724 recomputed); then restored the fixture and re-ran clean | the check must catch a real, deliberately wrong number, not rubber-stamp pass |
| Ran Gate 4 with two different `--keyword` sets against the real SOC data | different SOC code sets each time (`software`/`platform` → 9 codes; `nurse`/`clinical` → 68 different codes) | codes vary with input, not a fixed pair |
| Checked the Gate 3 recall-correction arithmetic in `RUN_LOG.md` §10 by hand against its own printed confusion matrix | 549×(15/15)=549 estimated TP, 1003×(4/15)≈267.47 estimated FN, 549/(549+267.47)≈0.672 — the arithmetic holds | matches what `RUN_LOG.md` §10 states |

### Did not test

- A larger (n > 30) labeled sample for Gate 3 — n=30 is what exists; a
  bigger sample would narrow the confidence interval around the recall
  estimate, not change the four named false-negative companies or the
  pattern they show (literal-substring synonym blindness).
- Whether a second human rater would label the same 30 companies
  identically to my own labels — this is one rater's judgment, not
  inter-rater agreement.
- The DOL/LCA raw FY2025 disclosure file's own correctness — only the
  already-ingested, committed index (`data/dol_lca_fy2025_by_employer.csv`)
  was checked against, per `data/SOURCES.md`'s own disclosed limitation.
- Production behavior under real concurrent traffic on the live Vercel
  deployment — only single-request `curl`/browser checks were run against
  it.
- Whether a grader using different `--keyword` values than this project's
  own worked examples would find Gate 3's or Gate 4's precision/recall
  pattern generalizes — only the specific keyword sets already named in
  this repo's docs were measured.

### Broke during testing, fixed

- Gate 4's SOC-code gate reported a hardcoded pair regardless of
  `--keyword` input. Fixed with real keyword matching against
  already-committed O*NET data (`match_soc_codes()`,
  `engine/opt_sponsorship_triage.py`; `FRICTIONAL.md` item 14).
- The Gate 3 validation sample's headline recall (0.789) was biased by its
  own unequal stratified-sampling pool sizes. Fixed with population
  weighting (0.672); `FRICTIONAL.md` item 15, `RUN_LOG.md` §10.
- `RUN_LOG.md` §10 said a match was "confirmed correct by independent
  human judgment" — inaccurate, since I labeled it myself as this
  project's author, not an independent third party. Reworded to "the
  author's own blind labeling."
- A results table in `RUN_LOG.md` §10 stated numbers that were correct but
  not actually printed by any command shown above it. Fixed by adding the
  real command and its real pasted output; `FRICTIONAL.md` item 16.
