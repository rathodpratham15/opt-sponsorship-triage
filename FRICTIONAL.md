# Friction log

**Reconstruction notice.** This file was written on 2026-12-19, after the
fact, from two real sources: this repo's own `git log` timestamps, and the
assistant conversation record for the 2026-12-18 session. It is not a
contemporaneous diary — entries for 2026-11-30 and 2026-12-09 rely only on
the commit subject lines themselves, since no detailed session record for
those dates exists. Entries for 2026-12-18 are backed by a full session
record and are correspondingly more specific. No timestamp here claims more
precision than its source supports.

---

## 2026-11-30 — initial build

Commits `9b3e176` (16:53) and `79a8b73` (18:32). The six-gate engine
(`engine/`) was built first, then the web UI was folded into the same repo
as `web/`. No detailed friction record exists for this date beyond the
commit messages themselves; nothing more specific is claimed here.

## 2026-12-09 — dates and Gate 6 wiring

Commit `f13f37f` (23:43): "Fix stale as-of date, confusing step labeling,
and make Gate 6 real in web/." Same limitation as above — only the commit
message is available as evidence for this date.

## 2026-12-18 — wiring the real backend end-to-end

Commits `709fd48` and `fbafda5` (both committed 2026-12-18, but see note
below on why they weren't committed same-day as written).

1. **User-reported: "why can't I open these roles?"** Table 1's matched
   job-title column is historical USCIS sponsorship evidence, not a live
   listing, so it correctly has no link. But for companies Gate 6 *did*
   find on a supported ATS, the real board URL (`detect_ats()` already
   computes one via each scraper's own `public_url()`) was being silently
   discarded before it reached the frontend, even when 0 postings matched
   the run's keywords — leaving the user with no way to browse further.
   **Fixed**: `check_company_liveness()` now returns `ats_url`, threaded
   through the API response, `LivenessResult` type, and `ReportScreen.tsx`.

2. **`npm run dev` alone → `ECONNREFUSED` on `/api/triage`.** `npm run dev`
   only starts Vite, which proxies `/api/*` — the real Python API server
   (`web/scripts/dev_api_server.py`) has to run in a second terminal. This
   wasn't obvious from the UI's own error message. Documented in
   `web/README.md`'s two-terminal setup; not otherwise fixed, since the
   two-process local-dev shape is intentional (frontend/backend run
   separately in production too, via Vercel functions).

3. **Wrong invocation directory.** Running
   `python3 web/scripts/dev_api_server.py` from inside `web/` itself
   doubles the path (`web/web/scripts/...`) → `No such file or directory`.
   User error, not a bug; resolved with the correct relative command
   (`python3 scripts/dev_api_server.py`, run from inside `web/`).

4. **Real classification bug, found by testing, not reported by a user.**
   Running `classify_location()` against real postings pulled live via
   `run_liveness_gate()` showed ordinary strings like `"Austin, TX"`,
   `"Seattle, WA"`, and `"Remote (US)"` falling through to `unknown`, and
   some real non-US postings (`"Costa Rica"`, `"Seoul, South Korea"`)
   landing on `unknown` instead of `non_us`. Root cause: the original
   `US_MARKERS`/`NON_US_OR_AMBIGUOUS_MARKERS` tuples were a tiny,
   apparently ad-hoc list, not a real US-state/country table. **Fixed**
   with a full US state-code/name table, an `AMBIGUOUS_REGION_MARKERS` set
   (Remote - Americas, EMEA, etc.), and a wider country list; locked in
   with a new regression test. Full suite: 12/12 passing (verified again
   today, 2026-12-19 — see `RUN_LOG.md`).

5. **Gate 4's SOC pair is a hardcoded constant — not fixed.**
   `SOC_CODES = ["15-1252.00", "15-1299.08"]` in
   `engine/opt_sponsorship_triage.py` is a fixed module-level list. It does
   not select a SOC code from the student's own `--keyword` values, despite
   the gate's framing implying it does. Left unfixed because a correct fix
   needs a real keyword→SOC crosswalk (e.g. a real O*NET mapping), which
   does not exist in this repo, and inventing one would violate the
   anti-fabrication rule this project is held to. **Status: open,
   documented as a known limitation**, not silently patched over.

6. **Upstream data-quality duplicates — confirmed systemic, not fixed.**
   Querying `data/dol_lca_fy2025_by_employer.csv` directly found 8 separate,
   un-linked normalized "DELOITTE..." entities, and
   `data/mapped_student_employment_targets_v3.csv` shows
   `DELOITTE TOUCHE TOHMATSU SERVICES INC` and `...SERVICES LLC` both with
   exactly 242.0 approvals. On 2026-12-19, a deliberate break attempt
   (`RUN_LOG.md` §5) confirmed this is a pattern, not a one-off: 197
   normalized-name collision groups (394 of 30,369 rows, 1.3%) exist in the
   sponsorship CSV, and 7 of them — including `PELOTON INTERACTIVE
   INC`/`LLC`, both with 310.0 approvals and identical matched titles —
   show the same strong identical-numbers signal as Deloitte. Confirmed
   live in the real pipeline: both Peloton rows appear as separate Table 1
   entries for a real keyword run. Not something this project's code
   caused, and not deduplicated — there is no EIN/DUNS or other ground
   truth to decide which legal-suffix variant is "the real one," and
   guessing would be fabricating a resolution this project has no basis
   for. **Status: open, flagged, confirmed systemic, not acted on.**

7. **Commit discipline friction.** Items 1–4 above (plus the whole
   dataset-wiring task they built on) sat as 15 uncommitted, already-tested
   files for an extended stretch of the session. Resolved on 2026-12-19 by
   splitting the backlog into two real, logically distinct commits
   (`709fd48`: frontend/backend wiring + profiles feature; `fbafda5`:
   Gate 6 classification fix + `ats_url`) rather than one undifferentiated
   squash — which is also why their commit timestamps read 2026-12-18 even
   though this file is dated 2026-12-19: the work was done on the 18th, the
   commit was made the next day once the backlog was reviewed.

8. **Scope reframe.** Mid-session on 2026-12-18, the project's framing
   changed from "best possible personal portfolio project" to "this
   repo as a graded final-project submission against a 250-point capstone
   rubric." This is a real, material scope change, logged here per the
   rubric's own instruction.
   **Status: resolved, 2026-12-19.** The user shared the TA's actual
   submission comment on their Final Project Pitch Film. It reads, in
   full: *"OPT Sponsorship Triage: Explain what you add beyond the
   Reallocation Engine and show each join from posting to legal employer,
   historical filings, and occupation. Handle name changes,
   parent/subsidiary distinctions, and uncertain title-to-SOC matches. A
   live listing does not establish hiring intent or current sponsorship;
   use separate statuses and label unknowns. To find misses, audit cases
   excluded at each gate and compare against independently sourced jobs,
   including unsupported boards. Show one matched, one ambiguous, and one
   missed case with evidence."* That comment names "OPT Sponsorship
   Triage" directly and is, word-for-word, the same audit prompt answered
   earlier in this session (Databricks/GitLab/HashiCorp evidence) — so
   this repo is confirmed to be the pitched project. No scope-change entry
   needed.

---

## Known open items (not yet resolved, tracked here so they aren't lost)

- Gate 4's hardcoded SOC pair (item 5).
- The likely Deloitte duplicate-row data-quality issue (item 6).
- Add `nikbearbrown` as a GitHub collaborator (needs the user's own GitHub
  account — not something I can do).
- The user's name, for the `contrib/<first-name-last-initial>-<component>`
  branch-naming convention.
- The 3–6 minute explainer video with an uncut live-terminal segment
  (requires the user's own screen recording).
- The final Canvas submission and course-repo cross-link file.
