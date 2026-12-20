# opt-sponsorship-triage

**What this is.** A real, runnable tool for F-1/OPT and STEM-OPT students doing
a dev-tooling / platform / backend-infrastructure job search: it chains six
gates against real, named data sources to produce a short, honest company
shortlist — never a ranking, never a guarantee, and never silent about what
it can't establish.

**Why it exists.** Most "visa sponsor" lists on the internet are either paid,
stale, or unsourced. This one traces every number it prints to a real file,
a real government dataset, or a real, live API call made just now — and says
so explicitly when it can't trace something.

## Live deployment

**https://opt-sponsorship-triage.pratham.click** — the real web UI, backed by the
same `engine/` code as the CLI (Gates 1–5 run on every submission; Gate 6 is a
separate, opt-in live job-board check). No install required to try it.

**Explainer video:** https://youtu.be/r8nS93mPWYY

## Verify this in one command

```bash
git clone https://github.com/rathodpratham15/opt-sponsorship-triage
cd opt-sponsorship-triage
./verify.sh
```

No setup beyond Python 3 (stdlib-only) and, for the frontend build, Node/npm
— `verify.sh` skips that last step cleanly if npm isn't present. It runs, in
order: the real test suite, the ethics/privacy gate, one real sample triage
run (writes a real report under `reports/generated/` — open the newest file
there to read it), and the web frontend's typecheck + build. Prints a
PASS/FAIL per step and exits nonzero on any failure — nothing to interpret,
nothing else to install first.

## How I validated this

Not "it runs" — here's why you can believe its output, with the commands
that reproduce each number (full detail, with pasted terminal output, in
`RUN_LOG.md`):

- **A deliberate attempt to break it.** Ran the real dedup logic against
  all 30,369 rows looking for a false match. Found one: `PELOTON
  INTERACTIVE INC` and `PELOTON INTERACTIVE LLC` are almost certainly the
  same company, both reporting 310 approvals and an identical matched-title
  list — a real, reproducible risk, reported in `RUN_LOG.md` §5 rather than
  silently patched (there's no EIN/DUNS in either source dataset to decide
  which suffix variant is "real").
- **An independent check of a coverage gap.** Gate 6 reports HashiCorp as
  `not_found` (not detected on Greenhouse/Lever/Ashby). An independent web
  search confirmed HashiCorp has real, currently open, keyword-matching
  roles on its own custom careers site — `not_found` means "this engine
  couldn't detect it," never "not hiring." `RUN_LOG.md` §4.
- **A real metric readout.** A 12-company live sample against Gate 6 found
  6/12 (50%) detectable on a supported ATS platform; the DOL/LCA
  cross-reference match rate is 35.4% of sponsored companies, independently
  audited in `data/dol_lca_fy2025-audit.md`. Both numbers, and how they were
  computed, are in `RUN_LOG.md` §8.
- **A plausibility audit and the ethics/privacy gate**, both run and
  pasted in `RUN_LOG.md` §§6–7 — including what happens when a hard
  constraint (the OPT window) is violated, and confirmation that nothing
  private is staged for commit.
- **Why the decisions were made** — every gate's design choice, each
  tradeoff rejected, and the (not yet fixed) drift in Gate 4 — is the dated
  record in `FRICTIONAL.md`, not just this summary.

## What this adds beyond the Reallocation Engine

This project is a separate, narrower tool, not a fork or a re-skin — built
after reading `nikbearbrown/the-reallocation-engine`'s own `DOMAIN.md`, not
assumed from its name. Three real differences:

- **Scope.** The Reallocation Engine is a general five-signal scorer
  (SEC Form D funding, DOL/H-1B sponsorship history, ATS liveness,
  BLS/O*NET role quality, visa timeline) that outputs a weighted
  Apply/Consider/Skip decision via a Bayesian composite
  (`role-scorer.mjs`). This project drops funding and role-quality
  entirely and is a **deterministic pass/fail gate chain** for one
  narrower case: an OPT/STEM-OPT student's own timeline against a
  company's sponsorship history, niche-keyword match, and live posting
  status — no score, no weights, no "Consider" middle tier.
- **A second, explicit government join.** Both projects use DOL/H-1B
  sponsorship history, but this project adds a separate, real **DOL/ETA
  LCA FY2025** cross-reference as its own annotated join (`engine/ingest_dol_lca.py`),
  reported with its own honest, lossy match rate
  (`data/dol_lca_fy2025-audit.md`) rather than folded silently into the
  base sponsorship count.
- **A real duplicate-entity bug, found and reported.** Normalizing company
  names to catch legal-suffix variants (`PELOTON INTERACTIVE INC` /
  `PELOTON INTERACTIVE LLC`, both 310 approvals — see `RUN_LOG.md` §5)
  surfaced a pattern across 394 of 30,369 rows that isn't mentioned in the
  Reallocation Engine's own known-gaps list. It's reported, not fixed —
  see `RUN_LOG.md` and the limitation below for why, and for the
  real gap this *doesn't* close.

**What it does not add:** parent/subsidiary detection. See "Known
limitations" below — `GITHUB INC` and `MICROSOFT CORP` both appear as
independent sponsor rows in this project's own data despite a real,
public 2018 acquisition, and nothing in either project's pipeline
connects them.

## The six gates

1. **Timeline-input gate** — hard stop if the student's program-end date,
   OPT-start date, STEM-OPT election, or niche keywords are missing. No
   silent defaults, ever.
2. **Sponsorship-evidence gate** — excludes any company with zero recorded
   H-1B approvals.
3. **Role-match gate** — matches the student's own `--keyword` values against
   each company's historically sponsored job titles. Keywords are always a
   parameter; never hardcoded, never defaulted to "software engineer."
4. **SOC / cognitive-pivot gate** — reports the O*NET SOC codes for this
   student's target roles once per run, with wage and cognitive-demand
   context from BLS/O*NET.
5. **Timeline-risk gate** — computes how many annual H-1B registration
   windows remain before this student's own work authorization runs out,
   from their dates alone (never company-specific).
6. **Liveness & US-worksite gate** *(opt-in, real network calls)* — for every
   company Table 1 surfaces, queries its real, live job board (Greenhouse,
   Lever, Ashby) directly, checks open postings against the same niche
   keywords, and classifies each posting's location as `us`, `ambiguous`,
   `non_us`, or `unknown` — a documented judgment call (an "or Canada"
   listing is not evidence of a US worksite).

Plus a real, optional **DOL/ETA LCA FY2025 cross-reference**: a per-company
annotation (never a filter) built from the U.S. Department of Labor's own
primary-source H-1B filing data, with its real, lossy match rate reported
honestly in `data/dol_lca_fy2025-audit.md` rather than assumed.

## Install

```bash
git clone https://github.com/rathodpratham15/opt-sponsorship-triage
cd opt-sponsorship-triage
```

Gates 1-5 need only Python 3 stdlib — nothing to install. The opt-in Gate 6
network calls need `requests` (already a scraper dependency); if it isn't
already present on your machine: `pip install requests`. The web UI
(optional) needs Node.js + npm — see `web/README.md` for its own install
step.

## Usage

```bash
python3 engine/opt_sponsorship_triage.py \
  --program-end 2026-12-31 --opt-start 2027-02-01 --stem-opt-elected yes \
  --keyword platform --keyword devops --keyword infrastructure --keyword tooling \
  --check-liveness
```

Writes `logs/<run-id>.json` (machine record) and
`reports/generated/<run-id>.md` (human report, P9-style executive summary
first). Run `python3 engine/opt_sponsorship_triage.py --help` for every flag.

## Tests

```bash
python3 engine/tests/test_opt_sponsorship_triage.py
```

Black-box, no framework: invokes the real CLI against tiny fixture CSVs,
inspects the real JSON/MD output. Covers every gate, a real-bug regression
(engineering-keyword cross-check judging the matched title, not a company's
whole title list), and a deliberate break-it case.

## What this does NOT establish

Printed in full, every run. In short: it cannot resolve what a posting's raw
location string really means for US eligibility beyond the literal string;
it cannot verify which SOC code a specific, unmatched employer will file
under; it cannot predict whether a company with sponsorship history will
sponsor *this* candidate; it says nothing about H-1B lottery odds, cap-exempt
eligibility, or an employer's internal sponsorship policy. See
`WHAT_THIS_REPORT_DOES_NOT_ESTABLISH` in `engine/opt_sponsorship_triage.py`
for the full, verbatim text that every generated report includes.

## Known limitations

- **Name-variant duplicates are caught; parent/subsidiary relationships are
  not.** `engine/ingest_dol_lca.py`'s `normalize_employer_name()` catches
  the *same company, different legal-suffix string* case (Peloton Inc/LLC
  — `RUN_LOG.md` §5), because both strings normalize to one key. It cannot
  catch a true parent/subsidiary pair, because the two legal names share
  no substring at all: `GITHUB INC` and `MICROSOFT CORP` both appear as
  independent rows in `data/mapped_student_employment_targets_v3.csv`,
  each with its own approval count, despite Microsoft's real, public 2018
  acquisition of GitHub. Nothing in this pipeline merges them, flags them
  as related, or even knows an ownership relationship could exist — this
  would need a real corporate-ownership dataset (SEC filings, D&B
  family-tree data) this project does not have, not a smarter string match.
  Reported here rather than left to be discovered by a user cross-checking
  two rows by hand.

## Architecture

- `engine/` — the real logic, importable as a library or runnable as a CLI.
  Python stdlib only for Gates 1-5; `requests` (already a scraper dependency)
  only for the opt-in Gate 6 network calls.
  - `opt_sponsorship_triage.py` — the six-gate pipeline.
  - `opt_stem_timeline.py` — Gate 5's registration-window math.
  - `ingest_dol_lca.py` — one-time DOL LCA ingestion (see Data below).
  - `ats/` — ATS detection (`detect_ats.py`) and per-platform scrapers
    (Greenhouse, Lever, Ashby) used by Gate 6.
  - `tests/` — the black-box test harness.
- `data/` — the real datasets this tool reads; see `data/SOURCES.md` for
  exactly where each one came from and its license.
- `web/` — a Vite/React/TypeScript UI (see `web/README.md`), wired to the
  real `engine/` through two Python API endpoints (`/api/triage` for Gates
  1-5, `/api/liveness` for Gate 6) — no sample fixture, no gate logic
  reimplemented in JavaScript. Includes a "what this does not establish"
  panel and a closing "next human decision" callout on every report.

## What's deliberately not built

- **SmartRecruiters auto-detection** — no existing scraper anywhere to reuse
  or port; not attempted rather than built speculatively from scratch.
- **Workday auto-detection** — a real, working `scrapers/workday/scraper.py`
  exists, but Workday tenants require an explicit `careers_url` that isn't
  derivable from a company name alone (confirmed in its own
  `ATTESTATION.md`). It's a documented manual fallback, not wired into Gate
  6's name-only auto-detect loop.
- **A true per-year H-1B recency score** — the static sponsorship CSV has
  only cumulative approval/denial counts, no per-year breakdown. The real
  DOL LCA FY2025 cross-reference is a real step toward this, but it's one
  fiscal year with a lossy employer-name match, not a clean multi-year
  recency signal — see `data/dol_lca_fy2025-audit.md`.

## AI use

Built with Claude Code (Anthropic), which wrote the engine code, the web
UI, the tests, and this repo's documentation under the author's direction
and review — see `FRICTIONAL.md` for the dated, specific account of what
was found, fixed, and left open along the way, and `CLAUDE.md` for the
standing instructions it was given. Every number this project reports
traces to a real file, script output, or live API response — see
`VERIFIED_VS_INFERRED.md` — not to a model's own claim about what it did.

## License

MIT (see `LICENSE`) for this project's own code. Third-party data retains its
own license — see `data/SOURCES.md`.
