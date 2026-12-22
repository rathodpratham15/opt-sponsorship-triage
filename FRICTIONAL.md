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
   earlier in this session — so this repo is confirmed to be the pitched
   project. No scope-change entry needed.

   **Correction, 2026-12-19 (later same day):** a follow-up check found
   that the "earlier in this session" matched/ambiguous/missed answer
   referenced just above was never actually committed to any file — only
   the missed case (HashiCorp, `RUN_LOG.md` §4) existed in writing. Rather
   than re-type the earlier Databricks/GitLab answer from memory, all of
   it was re-derived live against the real pipeline: the matched and
   ambiguous cases now in `RUN_LOG.md` §3b (Airbyte / Databricks) are
   fresh, real `check_company_liveness()` runs, not a transcription of
   the earlier, uncommitted one — and, checked against the real gate
   chain, GitLab turned out not to reach Table 1 at all with this
   session's keyword set (its own sponsorship-approval field is blank in
   the static CSV, so Gate 2 excludes it) — which is why it isn't the
   case used here. Also found in the same pass: this repo's own
   `README.md` never actually named or contrasted against the
   Reallocation Engine, and no genuine parent/subsidiary case (as
   opposed to a legal-suffix name-variant duplicate) had been identified
   anywhere — both fixed; see `README.md`'s new "What this adds beyond
   the Reallocation Engine" and "Known limitations" sections, and
   `RUN_LOG.md` §5c (the real `GITHUB INC` / `MICROSOFT CORP` case).

## 2026-12-19 — the explainer video, repo+PR, and portfolio piece

9. **Repository and PR mechanics.** Entry conditions required a working
   GitHub repository `nikbearbrown` can open, plus real commit history and
   a real PR, not everything squashed onto `main` directly. Created a new
   public repo at `github.com/rathodpratham15/opt-sponsorship-triage`,
   pushed the full local history as `main` (set as default branch), then
   opened a real PR (`contrib/pratham-r-portfolio-piece` → `main`,
   [#1](https://github.com/rathodpratham15/opt-sponsorship-triage/pull/1))
   carrying `PORTFOLIO.md`. Left PR #1 open rather than merging it —
   merging is the user's call, and the rubric itself says "the discipline,
   not the merge, is what's graded." One harmless leftover: the remote also
   still carries a stale `master` branch (an ancestor of `main`, from
   before this repo existed as its own project) — not deleted, since
   removing a remote branch wasn't asked for and it causes no real harm;
   flagged here rather than silently left unmentioned.
10. **The explainer video's bookend segments — checked, not assumed, which
    build pattern to reuse.** Before drafting a `beat_sheet.json` for the
    video's intro/outro beats, checked this machine's actual prior
    Brutalist build (`opt-sponsorship-triage-pitch`, the Final Project
    Pitch Film, a separate already-graded assignment) rather than assuming
    a generic `./art ai-explainer` invocation. Real finding: that film
    deliberately bypassed the packaged skill CLI entirely — its own
    `FRICTIONAL.md` (2026-10-17 entry, in
    `Assignment-4/fall-2026/pratham-r/final-project-film/`) records that
    `ai-explainer`'s `SKILL.md` mandates a Claude-branded "hello,
    [persona]" open and an `@NikBearBrown`-style closing credit, which
    directly conflicts with that assignment's own "narrate as yourself, no
    instructor persona or credit line" rule. The film was instead built
    directly on the toolkit's free local engines (Kokoro + Manim +
    ffmpeg) via a hand/AI-authored `beat_sheet.json` + `manim_scenes.py` +
    `assemble.py`, with a `TimedScene`/`pad_to_duration()`/`goto_timed()`
    helper built specifically to prevent a real under-padding timing bug
    that recurred twice during that film's own review passes. Also found:
    that film's own TA grade required pulling 82 missing toolkit commits
    to get real quality gates, and running the current
    `runtime/qc/final_frame_check.py` (GATE V) found one real BLOCKER
    (edge-bleed) the team's manual pixel-diff check had missed — the TA's
    explicit instruction was to use the current, gate-equipped toolkit for
    future films. Drafted this video's `beat_sheet.json` to follow the
    same custom pattern and reuse the existing scaffold, and to run GATE V
    before shipping, rather than reinventing either. Not yet rendered —
    drafting the beat content and shot list is as far as this session
    went; the live-capture middle segment (`LIVE-CAPTURE-SEGMENT.md`, same
    folder) still needs the user's own screen recording, and the two
    Brutalist beats still need an actual Kokoro/Manim render pass.
11. **Ran the required self-audit tool, fixed its one real finding.**
    Pulled `brutalist.art`'s one missing upstream commit (confirmed against
    `https://github.com/nikbearbrown/brutalist.art`, the real origin of this
    machine's checkout) to check for anything video-relevant; it added a
    `frictional` skill — a Liam-narrated walkthrough generator for a
    Frictional audit report, built around the instructor's own channel
    persona, so not a fit for this project's own "narrate as yourself"
    video (same reason noted in item 10). That did prompt actually running
    the real audit tool the rubric names,
    `git clone https://github.com/nikbearbrown/frictional`, against this
    repo: `./frictional audit <this repo> --out <report folder>`. One real
    P2 finding: the README's heading-recognition heuristic didn't see an
    "Install" or "Usage" section (only "Quickstart," which it doesn't
    recognize by name), even though real, working commands already existed
    under it. **Fixed**: split Quickstart into `## Install` and `## Usage`
    headings with the same real commands, and added a `## AI use` section
    (genuinely called for by the course's own honesty standard, not only to
    satisfy the heuristic) pointing at this file, `CLAUDE.md`, and
    `VERIFIED_VS_INFERRED.md`. Re-ran the audit to confirm, not assumed: the
    second report's "Next steps" is empty, and it now lists `install`,
    `usage`, and `AI-use` as recognized heading cues, each with a real
    command underneath. Both audit reports are not committed here (they're
    local, generated evidence of this check, not source) but are
    reproducible on demand with the two commands above.

12. Built the two Brutalist bookend beats (`B01` open, `B99` close) for
    the final submission video, in
    `brutalist.art/youtube/opt-sponsorship-triage-final/`. Narration audio
    was synthesized first with the toolkit's real Kokoro script
    (`generate_audio_kokoro.py`, voice `am_adam`) and measured, not
    guessed: B01 = 37.28s, B99 = 52.68s, written into `beat_sheet.json`'s
    `actual_duration_s` before a single line of `manim_scenes.py` was
    written, per the toolkit's own audio-first rule. Scene timing
    (`goto_timed()` targets) was computed from each narration clause's
    character offset into its beat's full text, scaled to that beat's real
    measured duration — same method the sibling pitch film's
    `manim_scenes.py` documents, not frame-exact but not guessed either.

    B99 needed Peloton's logo per the toolkit's LOGO LAW (no company is
    ever a text chip); no `peloton/` folder existed in `icons/logos/`, so
    one was created from Peloton's real public mark (fetched from the
    open-source Simple Icons project, the same kind of source the
    toolkit's existing 193-logo pack was built from) and converted to the
    toolkit's standard `<slug>-01.svg`/`.png` pair with `rsvg-convert`.

    Ran the actual toolkit gate, `runtime/qc/final_frame_check.py`
    (GATE V) — the one the pitch film's own TA grade said to use for
    future films — against a muxed-audio preview of just these two beats
    (`assemble_bookends.py`; the real middle segment doesn't exist yet, so
    this isn't the final video, just something real for GATE V to check).
    First run: 98 BLOCKER, 126 MAJOR. Both BLOCKER causes were real and
    fixed: (1) B01's "where this started" corner thumbnail was anchored
    with `buff=0.6`, inside the title-safe margin (0.711 units) — bumped to
    0.75; (2) B99's duplicate-finding funnel (five boxes/arrows arranged
    left-to-right) summed to ~14.0 units wide, wider than the 14.22-unit
    frame itself, bleeding both edges — scaled to fit 11.5 units, the same
    width precedent the pitch film's own B06 edge-bleed fix used. Second
    run: 6 BLOCKER (B01's two-line footer bled past the bottom safe edge
    because only the first line had been `to_edge()`'d) — fixed by
    grouping both lines before edge-anchoring. Third run: 0 BLOCKER, 140
    MAJOR (123 underfill, 16 empty-frame, 1 low-contrast). Also caught,
    not by GATE V but by reading rendered frames directly per the
    toolkit's own "verify by looking" rule: a stamp box that initially ran
    text off the right edge of the frame, and this toolkit's bold serif
    font rendering "REAL DATA" as "REALDATA" (no visible space) at BOLD
    weight — both fixed and re-verified on frame.

    The remaining 140 MAJOR findings were reviewed, not blindly fixed: all
    three categories trace to this beat's deliberately sparse, text-on-
    empty-background style (a single short caption on a large cream or
    dark canvas), which is this project's established visual language
    carried over from the pitch film — not a rendering defect. This is the
    same judgment call the pitch film's own TA-reviewed GATE V run made
    about its 13 underfill findings (style-threshold mismatch, not a
    defect) — reported here rather than silently fixed or silently
    ignored. Full report: `gate-reports/gate-v-report-2026-12-19.md` in
    that folder.

    Not yet done: the live-capture middle segment (needs the user's own
    screen recording), the real assembled full video, and a GATE V pass
    against that final assembly once it exists.

13. **One command to verify everything.** The user relayed the professor's
    explicit grading principle: the less work a grader has to do to check
    this project, the more it's worth — so the repo should be self-
    sufficient enough that someone can clone it, run one thing, and get a
    real result for whatever they want to check. Added `verify.sh` at the
    repo root: runs the real test suite, the ethics/privacy gate, one real
    sample triage run (writes an actual report under `reports/generated/`),
    and the web frontend's lint + build, in order, with a PASS/FAIL per
    step and a nonzero exit on any failure. Surfaced at the very top of
    `README.md` (before even "What this adds...") since that's the first
    thing a grader reads, and referenced from `CLAUDE.md`'s own
    verification-checks section as the single bundled command to run
    before reporting a change done. Run: `./verify.sh` — all 4 steps pass.

## 2026-12-22 — final-revision fixes from the professor's (Nicholas Brown)
grading remarks (194/250)

The course allows a final revision; the professor's remarks named seven
concrete gaps. Each is logged here with its root cause and real fix —
nothing below is a guess at what he meant, all of it traces to a file or
command.

14. **Gate 4's hardcoded SOC pair — fixed for real.** Item 5 above left
    this open for months, reasoning that a correct fix "needs a real
    keyword→SOC crosswalk... and inventing one would violate the
    anti-fabrication rule." That reasoning was too conservative: a real,
    non-fabricated crosswalk was available the whole time —
    `data/soc_occupation_compact.csv`'s own `title`/`alternate_titles_sample`
    text is real O*NET/BLS data already in the repo. **Fixed** with
    `match_soc_codes()`, the identical literal case-insensitive substring
    technique Gate 3 (`niche_match()`) already uses and is justified for —
    no invented mapping, just the same honest heuristic applied to data
    that was already there. Verified two ways: (1) two different
    `--keyword` sets against the real SOC CSV now produce different code
    sets (`software`/`platform` → 9 real matches including the original
    `15-1252.00`; `nurse`/`clinical` → 68 different real matches), locked
    in by two new regression tests
    (`test_gate4_soc_codes_respond_to_this_runs_keywords`,
    `test_gate4_honest_when_no_soc_title_matches`); (2) a zero-match
    keyword set reports `matched_count: 0` plainly, in both the JSON and
    the web UI, rather than falling back to a default. Same known
    limitation as Gate 3, named rather than hidden: a literal substring can
    hit an unrelated title ("infrastructure" also matches "Energy
    Infrastructure Engineer"). Test suite: 12 → 14 tests, all passing.

15. **Gate 3's known-answer recall was biased by its own sampling design —
    fixed.** The 30-company sample draws 15 each from two very unequal real
    pools (549 matched, 1,003 not-matched); pooling the raw sample counts
    into recall (15/19 = 0.789) silently weighted both pools equally,
    overstating recall. **Fixed** with population-weighted reweighting:
    recall ≈0.672, accuracy ≈0.828, F1 ≈0.804 (precision unaffected at
    1.000, since it draws from one pool only). Both the raw and corrected
    numbers, and the reweighting formula, are in
    `data/gate3_role_match_validation_2026-12-20.json` and `RUN_LOG.md`
    §10. Also fixed in the same pass: `RUN_LOG.md` §10 said a match was
    "confirmed correct by independent human judgment" — inaccurate, since
    the labeler is this project's own author, not an independent third
    party. Reworded to "the author's own blind labeling," the same
    overclaim-fix pattern already applied elsewhere (item 9 below,
    `RUN_LOG.md` §4).

16. **A results table with numbers not actually printed by the shown
    command.** `RUN_LOG.md` §10's metrics table was hand-typed after the
    real confusion-matrix counts, not captured from a command whose pasted
    output showed those exact precision/recall/accuracy/F1 numbers — a
    real gap from this project's own "never reconstructed from memory"
    rule (`CLAUDE.md` §8), even though the underlying arithmetic was
    correct. **Fixed**: added the real command (loads the JSON fixture,
    prints both the raw-sample and population-weighted metrics dicts) and
    pasted its real, freshly-run output directly above the table, which
    now restates that output rather than standing alone.

17. **Gates 2-3 had no recovery instructions for an empty Table 1.** Gate 6
    already tells a human what to do next when it finds nothing
    (`--check-liveness`, or run `detect_ats.py` by hand); Gates 2-3 did
    not — an empty Table 1 just said "no rows matched," with no guidance.
    **Fixed** in both the Markdown report and the web UI: check Table 2
    first (niche-matched but no verified sponsorship — a true result, not
    a bug), and if that's also empty, re-run with broader keywords, not
    narrower ones (the match is already case-insensitive, so re-casing
    won't help). The web UI's old copy also mislabeled this as a "Gate 1"
    problem; Gate 1 only validates that timeline/keyword *inputs* exist,
    it does not do the matching — fixed to correctly name Gates 2-3.

18. **The agent guide (`CLAUDE.md`) drifted from the rest of the project —
    confirmed via `git log`, not just current-state reading.** `CLAUDE.md`
    was committed twice total (`a49ce2e`, `958163b`) and never touched
    again, while `engine/`, the card, `README.md`, and `RUN_LOG.md` kept
    changing across many later commits (`273fb22`, `6850686`, `e896fc8`,
    and this entry's own commit). Two concrete stale claims found as a
    result: §3.4 still described Gate 4 as "currently fails its own stated
    purpose" and told future agents not to describe it as keyword-mapping
    — exactly backwards after item 14's fix; §4 said "12 tests as of this
    writing" after the test count had already grown to 14. **Fixed**: both
    corrected. Root cause, named rather than papered over: this project's
    own workflow (`CLAUDE.md` §5) never required re-reading or updating
    `CLAUDE.md` itself as part of "the smallest change that addresses the
    actual request" — a change to `engine/` was never checked against
    whether it made `CLAUDE.md`'s own prose stale. No mechanical check
    enforces this (same shape of problem as item 2's "Contract-violation"
    failure mode in the card) — a discipline, not yet a test.

19. **The ethics/privacy gate verified privacy, not claim honesty.** True:
    `ethics_privacy_gate.py`'s three original checks (secret scan,
    `.gitignore` coverage, PII-column audit) are all privacy checks; none
    of them touch whether a number this project *publishes in prose*
    actually matches the evidence behind it. **Fixed**: added a fourth,
    real check, `check_claim_consistency()` — independently recomputes the
    Gate 2/3 pool sizes, the Gate 3 validation metrics (from the fixture's
    own raw confusion matrix, not trusting its stored derived fields), the
    DOL/LCA match rate, and the test-suite pass count claimed in
    `CLAUDE.md`, directly from the real data and code, and fails the gate
    (exit 1) on any mismatch. Verified it actually catches a real mismatch,
    not just rubber-stamping pass: deliberately corrupted the fixture's
    stored recall to the old, wrong 0.789, re-ran the gate, watched it
    fail with the exact numbers named, then restored the fixture and
    re-ran clean (`git diff --stat` confirmed no residual change).

20. **No signed, project-level human attestation existed.** See
    `ATTESTATION.md` (new file) — the SNICKERDOODLE attestation format
    (Tested / Did not test / Broke during testing, no verdict sentence),
    signed and dated by this project's author, explicitly naming the
    claim-honesty check in item 19 as something personally run and read,
    not merely added.

21. **The merged contribution PR (`#1`) contained only the portfolio piece,
    not a real code change.** The rubric's "Repository + PR" component
    wants a PR representing real engineering work with a named
    gap/limitation — `#1` was portfolio prose only. **Fixed**: this entire
    revision (items 14-20) is being submitted as its own PR, following the
    `contrib/<first-name-last-initial>-<component>` branch-naming
    convention, with a description naming the gap this PR closes, and with
    `./verify.sh` + `ethics_privacy_gate.py` run and pasted at that PR's
    actual head commit (`RUN_LOG.md`, new dated entry), not reconstructed
    after the fact.

---

## Known open items (not yet resolved, tracked here so they aren't lost)

- The likely Deloitte/Peloton duplicate-row data-quality issue (item 6) —
  still genuinely unfixed; no real EIN/DUNS join exists in this repo's data
  to resolve it, and inventing one would be fabrication.
- A larger (n>30) labeled sample for Gate 3, to narrow the confidence
  interval on the recall estimate in item 15 — the named false-negative
  pattern would not change, only the precision of the estimate around it.
