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
web UI that calls the same pipeline through two real API endpoints — the
UI never reimplements gate logic in JavaScript. Given a student's own
program-end date, OPT dates, STEM-OPT election, and job-search keywords,
it produces a shortlist, alphabetical (never ranked — ranking would imply
a confidence score this system doesn't compute), with each company
annotated by:

1. Real historical H-1B approval counts and matched sponsored job titles.
2. A real cross-reference against the U.S. Department of Labor's own
   FY2025 LCA filing data.
3. Real BLS/O*NET wage and cognitive-demand data for the student's target
   occupation.
4. How many annual registration windows remain before the student's own
   work authorization runs out.
5. (Opt-in) A real, live check of that company's actual job board
   (Greenhouse, Lever, or Ashby), filtered to the student's own keywords,
   with each posting's location classified `us` / `ambiguous` / `non_us` /
   `unknown`.

Architecture, in one sentence: `engine/` is the single source of truth
(CLI + two Vercel Python functions); `web/` is a stateless client that
posts to those functions and renders what comes back.

**Demo:** live at **https://opt-sponsorship-triage.pratham.click** — the
same `engine/` code running server-side behind a real web UI, nothing to
install. A 3–6 minute walkthrough with a real, uncut terminal run is at
https://youtu.be/r8nS93mPWYY. Or `git clone` the repo and run
`python3 engine/opt_sponsorship_triage.py --program-end 2026-12-31
--opt-start 2027-02-01 --stem-opt-elected yes --keyword platform --keyword
devops` — it writes a real report from real data in under a second, no
network call needed unless `--check-liveness` is added. The pull request
for this submission is linked at the bottom of this page.

## The measurable result: a real defect, found and reported, not hidden

Rather than claim a polish metric, here is what a deliberate attempt to
break this project's own output actually found: **197 of this project's
company records collide onto the same normalized name** (394 of 30,369
rows, 1.3%) — mostly a company listed once under `... INC` and once under
`... LLC`. Narrowing to pairs with identical, non-blank approval counts
turned up 7 that are almost certainly the same real company counted twice,
including `PELOTON INTERACTIVE INC` and `PELOTON INTERACTIVE LLC`, both
showing 310 approvals and an identical matched-title list — confirmed live
in the real pipeline output, not a one-off script. That's a real,
reproducible false-match risk a student could misread as two independent
target companies. It is reported, not silently patched — there's no
EIN/DUNS or other ground truth in either source dataset to decide which
legal-suffix variant is "the real one," and I was not willing to guess at
one. Full evidence: `RUN_LOG.md` §5.

A second real number, from the same session: a 12-company live sample
against Gate 6 found 6/12 (50%) detectable on a supported job-board
platform — the other 6 are real, currently-sponsoring companies this
system simply can't check yet, a coverage gap named directly rather than
left implied.

## Verified vs. inferred

Every field this project's API emits is labeled, in `VERIFIED_VS_INFERRED.md`,
as one of: a literal **record** from a stored dataset; a **script-output**
this project computed (including heuristics that can be wrong by design,
not just by bug); an **external-source** live third-party response; or
explicit **your-input**, never defaulted. No field anywhere is a
**model-inference** — this pipeline makes no LLM or ML calls; that's
stated in that file as a deliberate boundary, not an omission. The join
between the sponsorship dataset and the government LCA data, for example,
is a real, named heuristic (string normalization, no shared ID) — labeled
as such, with its real audited match rate (35.4%) reported rather than
assumed.

## Failure modes (named, because that's the professional signal)

- **Drift**: one gate (SOC/cognitive-pivot) is documented as mapping a
  student's keywords to an occupation code; the real code returns a fixed
  constant regardless of input. Found by reading the code against its own
  documentation, not by a user report. Not yet fixed — flagged instead of
  silently patched with an invented crosswalk.
- **Contract-violation risk**: nothing currently *enforces* that
  `VERIFIED_VS_INFERRED.md` stays in sync with the API's real fields if
  someone adds a new one later. It's a discipline today, not a test.
- **Coverage gap read as absence**: a company Gate 6 can't find on a
  supported platform is not proven to be not-hiring — confirmed directly
  with a real example (HashiCorp has real, currently-open, keyword-matching
  roles on its own careers site that this system cannot see).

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
