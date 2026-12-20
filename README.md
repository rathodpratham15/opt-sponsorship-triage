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
