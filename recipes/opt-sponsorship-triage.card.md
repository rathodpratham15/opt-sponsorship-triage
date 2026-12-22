# opt-sponsorship-triage — human-facing card

The human half of this project's two-customer pair. See `CLAUDE.md` (repo
root) for the AI-facing instructions this card is paired with.

## Purpose

Turn an F-1/OPT or STEM-OPT student's own program-end date, OPT dates,
STEM-OPT election, and niche job-search keywords into a short, honest
company shortlist — using real sponsorship history, a real DOL/ETA LCA
FY2025 cross-reference, and (opt-in) real live job-board checks. It is
built to never guess on the student's behalf: missing input is a hard
stop, not a default.

## What it can and can't verify

**Can verify:** that a named company has recorded H-1B approval history
in the source dataset; that a company's historically sponsored job titles
contain the student's own keywords; that a company filed a matched number
of LCAs in FY2025 under one normalized name variant; that a live job board
(if on Greenhouse/Lever/Ashby) currently has an open posting matching those
same keywords, and what that posting's raw location string says.

**Cannot verify:** whether a company will sponsor *this specific*
candidate; whether a live posting represents real, current hiring intent
or a stale/decorative listing; which SOC code a specific unmatched
employer would actually file under; H-1B lottery odds or cap-exempt
eligibility; an employer's internal sponsorship policy; whether two
differently-named entities in the data are really the same company (no
EIN/DUNS join exists anywhere in this project). The full, verbatim text
every generated report includes is `WHAT_THIS_REPORT_DOES_NOT_ESTABLISH`
in `engine/opt_sponsorship_triage.py`.

## Dependencies

- Python 3, stdlib only for Gates 1-5; `requests` for the opt-in Gate 6
  network calls (already a scraper dependency).
- The real data files under `data/` (see `data/SOURCES.md` for what each
  one is and its license) must exist on disk — this project does not fetch
  them itself.
- Node.js + npm (`web/`) only if running the web UI; the engine itself has
  no Node dependency.
- Internet access only for Gate 6 (live ATS calls) and for
  `ethics_privacy_gate.py`'s own secret scan (local-only, no network).

## Annotated commands

```bash
# Run a real triage (Gates 1-5; add --check-liveness for Gate 6 too):
python3 engine/opt_sponsorship_triage.py \
  --program-end 2026-12-31 --opt-start 2027-02-01 --stem-opt-elected yes \
  --keyword platform --keyword devops --keyword infrastructure --keyword tooling
# Writes logs/<run-id>.json and reports/generated/<run-id>.md.

# Run the black-box test suite (no mocks of the engine itself):
python3 engine/tests/test_opt_sponsorship_triage.py

# Run the ethics/privacy/claim-honesty gate before any commit touching
# data/, secrets, or a numeric claim in a document:
python3 ethics_privacy_gate.py

# Run the web UI locally (two terminals, both from inside web/):
python3 scripts/dev_api_server.py     # terminal 1: real API on 8787/8788
npm run dev                           # terminal 2: Vite dev server, proxies /api/*
```

## What it produces

A machine record (`logs/<run-id>.json`), a human report
(`reports/generated/<run-id>.md`, executive summary first), the same data
via `POST /api/triage` / `POST /api/liveness` for the web UI, and (when run)
`ethics_privacy_gate.py`'s own pass/fail report. Never a ranking — Table 1
is always alphabetical, on purpose, so the order itself doesn't imply a
confidence score this project doesn't compute.

## Failure modes (named, not hypothetical)

1. **Drift.** Gate 4's SOC/cognitive-pivot gate is documented, in this
   project's own earlier copy and in its code comments, as "mapping the
   student's target keywords to a SOC code." The real code
   (`SOC_CODES = ["15-1252.00", "15-1299.08"]`) is a hardcoded constant —
   it reports the same two software-engineering codes for every run,
   regardless of keyword. The documented behavior drifted from the actual
   behavior without either side being updated to match. See
   `FRICTIONAL.md` item 5; not yet fixed.
2. **Contract-violation.** `VERIFIED_VS_INFERRED.md` claims every API
   field is traced and labeled. That contract is only as good as the last
   person (human or AI) to touch `engine/opt_sponsorship_triage.py` also
   updating that file in the same commit. A new field added to
   `table1_row_for_api()` without a matching row in
   `VERIFIED_VS_INFERRED.md` is a silent contract violation — nothing in
   the code currently enforces this mechanically; it's a discipline, not
   a test.
3. **Coverage gap read as absence.** Gate 6's `not_found` status means
   "not detected on Greenhouse, Lever, or Ashby by a name-guessing
   heuristic," not "not currently hiring." Confirmed concretely:
   HashiCorp reports `not_found` here but has real, currently open,
   keyword-matching roles on its own custom careers site (checked via a
   web search against HashiCorp's own site during this project's
   development, not a third-party audit — see `RUN_LOG.md` §4). Reading
   `not_found` as "this company isn't hiring" is a likely misreading risk.
4. **Lossy-join false negative.** The DOL LCA FY2025 cross-reference joins
   on `normalize_employer_name()`, a string heuristic with no shared ID
   (EIN/DUNS) between datasets. A `null` cross-reference is not proof a
   company filed zero LCAs in FY2025 — it may simply not have matched by
   name (documented match rate: 35.4% of sponsored companies, per
   `data/dol_lca_fy2025-audit.md`).
5. **Heuristic location misclassification persists.** `classify_location()`
   was fixed on 2026-12-18 after real postings like `"Austin, TX"` were
   found misclassified as `unknown`. The fix (a much larger marker list)
   reduces but does not eliminate this risk — any location string using a
   phrasing or a country not in the current marker lists will still land
   on `unknown`, honestly, rather than being geocoded correctly. Treat
   `unknown` as "this engine couldn't tell," never as a third confirmed
   state equivalent to `us`/`non_us`.
6. **Duplicate and related entities, two different ways.** The same-name,
   different-legal-suffix case is caught: `normalize_employer_name()`
   found 197 collision groups (394 of 30,369 rows) where a company appears
   under two suffix variants, including `PELOTON INTERACTIVE INC` /
   `PELOTON INTERACTIVE LLC`, both independently showing 310 approvals
   (`RUN_LOG.md` §5) — reported, not deduplicated, since nothing in this
   data says which variant is "the real one." The *different*-name
   parent/subsidiary case is **not caught at all**: `GITHUB INC` and
   `MICROSOFT CORP` both appear as independent sponsor rows despite
   Microsoft's real 2018 acquisition of GitHub, because their names share
   no substring for `normalize_employer_name()` to key on. Confusing
   either case for the other — assuming every duplicate is a clerical
   suffix issue, or assuming no two rows could possibly be related — is a
   real misreading risk this project cannot resolve without a real
   corporate-ownership dataset it does not have.
7. **Gate 3 measured recall gap (synonym blindness).** A 30-company,
   human-labeled, known-answer sample (`random.seed(42)`, labeled blind to
   the gate's own decision — see `RUN_LOG.md` §10) scored Gate 3's
   role-match heuristic at precision 1.000. The raw sample recall (0.789)
   overweights the smaller of two unequal real pools it draws from equally;
   reweighted by real pool size, recall is ≈0.672 — it never produced a
   false match in this sample, but missed real niche-relevant
   companies — `MODULAR INC` ("AI Tools Engineer"), `NEWSELA INC` ("Senior
   Site Reliability Engineer"), `TIMETRADE SYSTEMS INC` ("Database
   Engineer/DBA"), `SKIMS BODY INC` ("Sr. NetSuite Engineer") — because
   their real titles use engineering synonyms the literal
   software/platform/backend/infrastructure substring match doesn't cover.
   Treat a Gate 3 "no match" as "no literal keyword hit," never as proof
   the company has no relevant roles.
