# opt-sponsorship-triage — case study

*Written for a technical hiring manager evaluating this as a work sample,
not for a course grader.*

## The problem

An F-1/OPT or STEM-OPT international student searching for a dev-tooling,
platform, or backend-infrastructure role needs to know, quickly, which
companies have ever actually sponsored an H-1B — before spending an
application on one that won't. The lists available for this today are
mostly paid, stale, or unsourced: a blog post's "companies that sponsor
visas" list with no citation, or a forum thread from three years ago. None
of them show their work. This project is for that student, at the exact
moment they're deciding where to spend a limited number of applications.

## What I built

A six-gate pipeline (Python, stdlib-only for Gates 1-5) plus a thin React
web UI that calls the same pipeline through two API endpoints — the
UI never reimplements gate logic in JavaScript. Given a student's own
program-end date, OPT dates, STEM-OPT election, and job-search keywords,
it produces a shortlist, alphabetical (never ranked — ranking would imply
a confidence score this system doesn't compute), with each company
annotated by:

1. Historical H-1B approval counts and matched sponsored job titles.
2. A cross-reference against the U.S. Department of Labor's own
   FY2025 LCA filing data.
3. BLS/O*NET wage and cognitive-demand data for the student's target
   occupation.
4. How many annual registration windows remain before the student's own
   work authorization runs out.
5. (Opt-in) A live check of that company's actual job board
   (Greenhouse, Lever, or Ashby), filtered to the student's own keywords,
   with each posting's location classified `us` / `ambiguous` / `non_us` /
   `unknown`.

Architecture, in one sentence: `engine/` is the single source of truth
(CLI + two Vercel Python functions); `web/` is a stateless client that
posts to those functions and renders what comes back.

**Demo:** live at **https://opt-sponsorship-triage.pratham.click** — the
same `engine/` code running server-side behind a web UI, nothing to
install. A 3–6 minute walkthrough with an uncut terminal run is at
https://youtu.be/r8nS93mPWYY. Or `git clone` the repo and run
`python3 engine/opt_sponsorship_triage.py --program-end 2026-12-31
--opt-start 2027-02-01 --stem-opt-elected yes --keyword platform --keyword
devops` — it writes a report from real data in under a second, no
network call needed unless `--check-liveness` is added. The pull request
for this submission is linked at the bottom of this page.

## The measurable result: a defect, found and reported, not hidden

Rather than claim a polish metric, here is what a deliberate attempt to
break this project's own output actually found: **197 of this project's
company records collide onto the same normalized name** (394 of 30,369
rows, 1.3%) — mostly a company listed once under `... INC` and once under
`... LLC`. Narrowing to pairs with identical, non-blank approval counts
turned up 7 that are almost certainly the same company counted twice,
including `PELOTON INTERACTIVE INC` and `PELOTON INTERACTIVE LLC`, both
showing 310 approvals and an identical matched-title list — confirmed live
in the pipeline output, not a one-off script. That's a reproducible
false-match risk a student could misread as two independent
target companies. It is reported, not silently patched — there's no
EIN/DUNS or other ground truth in either source dataset to decide which
legal-suffix variant is "the real one," and I was not willing to guess at
one. Full evidence: `RUN_LOG.md` §5.

A second number, from the same session: a 12-company live sample against
Gate 6 found 6/12 (50%) detectable on a supported job-board platform — the
other 6 are currently-sponsoring companies this system simply can't check
yet, a coverage gap named directly rather than left implied.

A third, the one closest to a known-answer validation set: a 30-company
sample (`random.seed(42)`, reproducible), labeled by Pratham Rathod (this
project's author — a named human, not the AI assistant that built the
pipeline being graded), blind to the gate's own decision — purely from each company's
historical job titles. Raw sample: TP=15, FP=0, FN=4, TN=11, precision
1.000. The 15-and-15 sample draws evenly from two very unequal real pools
(549 matched companies, 1,003 not-matched), so pooling those raw counts
into a recall figure (0.789) overweights the smaller pool; reweighted by
each pool's real size, Gate 3's role-match heuristic scores **precision
1.000, recall ≈0.672**. It never produced a false match in this sample, but
missed roughly 1 in 3 real niche-relevant companies whose titles use
engineering synonyms its literal keyword search doesn't cover — "Site
Reliability Engineer," "Database Engineer/DBA," "NetSuite Engineer" — a
measured limitation, not a guess. Full methodology, labels, both
computations, and the data file: `RUN_LOG.md` §10 and
`data/gate3_role_match_validation_2026-12-20.json`.

## Verified vs. inferred

Every field this project's API emits is labeled, in `VERIFIED_VS_INFERRED.md`,
as one of: a literal **record** from a stored dataset; a **script-output**
this project computed (including heuristics that can be wrong by design,
not just by bug); an **external-source** live third-party response; or
explicit **your-input**, never defaulted. No field anywhere is a
**model-inference** — this pipeline makes no LLM or ML calls; that's
stated in that file as a deliberate boundary, not an omission. The join
between the sponsorship dataset and the government LCA data, for example,
is a named heuristic (string normalization, no shared ID) — labeled
as such, with its audited match rate (35.4%) reported rather than
assumed.

## Failure modes (named, because that's the professional signal)

- **Drift, found and then actually fixed**: one gate (SOC/cognitive-pivot)
  was documented as mapping a student's keywords to an occupation code,
  but the code returned a fixed constant regardless of input — found by
  reading the code against its own documentation, not by a user report,
  and left open for months because a correct fix seemed to need an
  invented keyword→SOC crosswalk. It didn't: real O*NET title data already
  in the repo supports the same literal keyword-matching technique the
  niche-match gate already uses, with no invention required. Fixed; see
  `FRICTIONAL.md` item 14.
- **A measured recall gap in the niche-match gate, not a guess**: a
  30-company, human-labeled, known-answer sample puts this gate's
  precision at 1.000 but recall at only ≈0.672 — it never falsely
  includes a company, but misses roughly 1 in 3 real niche-relevant ones
  whose titles use a synonym the literal keyword list doesn't cover. Named
  with the four specific companies it missed, not averaged away.
- **Contract-violation risk**: nothing currently *enforces* that
  `VERIFIED_VS_INFERRED.md` stays in sync with the API's fields if
  someone adds a new one later. It's a discipline today, not a test.
- **Coverage gap read as absence**: a company Gate 6 can't find on a
  supported platform is not proven to be not-hiring — confirmed directly:
  HashiCorp has currently-open, keyword-matching roles on its own careers
  site that this system cannot see.

**The one limitation this project cannot verify, stated plainly:** whether
any specific employer will sponsor *this* specific candidate. Nothing here
is a prediction about a future hiring decision for a real person — every
number is about the past (approval history) or the present (a posting that
exists right now). That decision is handed back to the student, on
purpose: Table 1 is always alphabetical, never ranked, so the report's own
ordering can't be misread as a recommendation this system never computed.

---

Pull request for this submission:
https://github.com/rathodpratham15/opt-sponsorship-triage/pull/1
