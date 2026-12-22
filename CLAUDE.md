# CLAUDE.md — AI-facing instructions for opt-sponsorship-triage

Read this file before touching this repo. It is the AI half of this
project's two-customer pair (see `recipes/opt-sponsorship-triage.card.md`
for the human half). Nine required sections follow, in read-first order.

## 1. Executive summary

`opt-sponsorship-triage` is a six-gate pipeline (`engine/`) plus a thin
web UI (`web/`) that turns a student's own OPT/STEM-OPT timeline and niche
keywords into a short, honest company shortlist from real data: a real
~30,369-row sponsorship dataset, a real DOL/ETA LCA FY2025 cross-reference,
real BLS/O*NET SOC data, and real, opt-in live ATS calls (Greenhouse,
Lever, Ashby). No gate calls an LLM or ML model — this is deterministic
Python, auditable end to end. The web UI calls the same `engine/` through
two Python API endpoints; it never reimplements gate logic in JavaScript.

## 2. Required reads

Before writing code or making a claim about this project, read, in this
order: `README.md` (architecture, quickstart), `data/SOURCES.md` (where
every dataset came from, its license, and its real limitations),
`FRICTIONAL.md` (the dated friction log — known limitations, what's
already been tried, what's still open), `VERIFIED_VS_INFERRED.md` (every
field the API emits, labeled `record / script-output / external-source /
model-inference / local-evidence / your-input / missing`), and the
`WHAT_THIS_REPORT_DOES_NOT_ESTABLISH` constant in
`engine/opt_sponsorship_triage.py` (the exact text every generated report
includes), and `ATTESTATION.md` (the signed, dated, project-level human
attestation — what was actually tested, what wasn't, what broke and got
fixed). Do not restate a claim these files already make more precisely —
link to them instead.

## 3. Phase gates (each with a real failure path)

1. **Timeline-input** (`apply_timeline_gate` / the CLI's own flag parsing,
   `/api/triage`'s `handle_triage_request`) — fails with a hard stop
   (CLI: prints every missing field, exits 1; API: HTTP 400) if
   `program_end`, `opt_start`, `stem_opt_elected`, or fewer than 2
   keywords are missing. No silent default, ever.
2. **Sponsorship-evidence** — excludes any row with a zero/blank approval
   count. Failure path: a company simply doesn't appear in Table 1; this
   is reported as a count (`sponsor_evidence_count`), not hidden.
3. **Role-match** — keyword match against `top_job_titles_sponsored`.
   Failure path: Table 1 can be legitimately empty for a real run; the
   report says so explicitly rather than silently substituting broader
   keywords.
4. **SOC/cognitive-pivot** — real keyword match (`match_soc_codes()`) against
   `data/soc_occupation_compact.csv`'s own `title`/`alternate_titles_sample`
   text, same literal-substring technique as Gate 3 (fixed 2026-12-22,
   `FRICTIONAL.md` item 5 — previously a hardcoded `SOC_CODES` pair that
   ignored `--keyword` entirely). Failure path: a keyword set matching no
   real O*NET title reports zero codes plainly (`matched_count: 0`), never
   a silent fallback to a default code. Known limitation, same class as
   Gate 3: a literal substring can hit an unrelated title (e.g.
   "infrastructure" also matches "Energy Infrastructure Engineer") — named
   in the card, not hidden.
5. **Timeline-risk** — pure date arithmetic over the student's own three
   inputs (`opt_stem_timeline.py`). Failure path: tiers to
   `cap-subject-mismatch` rather than silently reporting `safe`.
6. **Liveness & US-worksite** (opt-in) — per-company failure path
   (`not_found`, `unknown` location) that never fails the whole run.
   `not_found` means "not on one of the 3 supported ATS platforms by this
   project's own name-guessing heuristic," never "not hiring" — see the
   HashiCorp case in `FRICTIONAL.md`/`RUN_LOG.md`.
7. **Ethics/privacy/claim-honesty gate** (`ethics_privacy_gate.py`,
   project-level, not part of the engine's own six) — fails (exit 1) if a
   secret-shaped string is found in any git-tracked file, **or** if an
   independent recomputation of a published number (Gate 2/3 pool sizes,
   the Gate 3 validation metrics, the DOL/LCA match rate, the test-suite
   pass count) disagrees with what a document states (added 2026-12-22;
   privacy-only before that — see `FRICTIONAL.md`). Run it before every
   commit that touches `data/`, `.env*`, anything credential-shaped, or any
   numeric claim in a document.

## 4. Primary stored tools

- `engine/opt_sponsorship_triage.py` — the CLI and the six-gate pipeline;
  the single source of truth both the CLI and the web API call.
- `engine/tests/test_opt_sponsorship_triage.py` — the black-box test
  harness (14 tests as of this writing).
- `ethics_privacy_gate.py` — the project-level ethics/privacy check.
- `web/scripts/dev_api_server.py` — local dev servers for
  `/api/triage` (port 8787) and `/api/liveness` (port 8788).
- `web/api/triage.py`, `web/api/liveness.py` — the real Vercel Python
  functions (same code path as the dev server).

No stored script currently regenerates `data/dol_lca_fy2025_by_employer.csv`
from a fresh DOL disclosure file inside this repo — `engine/ingest_dol_lca.py`
exists but expects a 79MB raw file that is intentionally not committed (see
`data/SOURCES.md`). Treat re-ingestion as a manual, human-initiated step,
not something to automate silently.

## 5. Workflow

1. Read section 2's required reads.
2. Run `python3 engine/tests/test_opt_sponsorship_triage.py` and
   `python3 ethics_privacy_gate.py` *before* making any change, to know
   the real starting state.
3. Make the smallest change that addresses the actual request. Do not
   refactor, add abstractions, or "clean up" beyond what was asked.
4. If the change touches `engine/`, add or update a regression test in
   the same change — do not describe a fix as done without one.
5. Re-run the two commands from step 2, plus (if `web/` changed)
   `npm run lint` and `npm run build` from inside `web/`.
6. If you found or fixed a real bug, or hit real friction, add a dated
   entry to `FRICTIONAL.md` (template in section 8). If you ran a
   verification command worth recording, add it to `RUN_LOG.md` with its
   real, freshly-captured output — never reconstructed from memory.
7. Only commit when the user explicitly asks, or it is unambiguously
   implied by their request. Never push, never force anything, never add
   a GitHub collaborator — those are the user's own actions.

## 6. Output contract

Every number or status this project's code emits, and every claim made
*about* this project in chat or in a document, must satisfy
`VERIFIED_VS_INFERRED.md`'s taxonomy: traceable to a `record`, a
`script-output`, an `external-source` response, explicit `your-input`, or
labeled `local-evidence` / `missing`. There is no `model-inference` label
in use anywhere in this engine's own output — if a future change adds an
LLM-backed step, it must be labeled as `model-inference` in that file in
the same commit, never presented as a `record`. A claim with no script or
record behind it is not a finding; say "not implemented yet" or "not yet
verified" instead of guessing.

## 7. Verification checks (verbatim commands)

```bash
# From the repo root:
python3 engine/tests/test_opt_sponsorship_triage.py
python3 ethics_privacy_gate.py

# From web/, only if web/ changed:
npm run lint
npm run build
```

All four must pass (test suite: all tests passed, 0 failed; ethics gate:
exit 0; lint: no output; build: ends in `✓ built in …s`) before a change is
reported as done.

`./verify.sh` (repo root) runs all of the above in one shot, plus a real
sample triage run, and prints a PASS/FAIL per step — the same bundle a
human grader is pointed at in `README.md`. Run the individual commands
above directly when iterating on one gate; run `./verify.sh` before
reporting a change complete, since it's the single command someone
grading this repo cold is expected to run.

## 8. Logging rules

**`RUN_LOG.md` entries** — only commands you actually just ran, with their
real output pasted, never reconstructed from memory. Template:

```
## N. <short description>

\`\`\`
$ <exact command>
<exact output>
\`\`\`

<one or two sentences: what this proves, and what it does not prove>
```

**`FRICTIONAL.md` entries** — dated, and labeled as reconstructed if not
written contemporaneously. Template:

```
## YYYY-MM-DD — <short title>

N. **<what happened>.** <root cause, in one or two sentences>. **Fixed**
   / **Status: open** — <what was done, or why it wasn't>.
```

## 9. Stop conditions

Stop and ask the human rather than proceed, when:
- A number, metric, or test result would need to be invented to continue
  (the project's own "zero condition": any fabricated figure caps the
  affected component at zero credit).
- The action requires granting access you don't have (adding a GitHub
  collaborator, pushing to a remote, recording a video).
- A gate's documented behavior and its actual code disagree — flag it in
  `FRICTIONAL.md`, do not silently "fix" it by inventing a crosswalk or
  wage figure that doesn't exist in this repo's own data. Gate 4 was this
  exact case (a hardcoded SOC pair ignoring `--keyword`, flagged in
  external review 2026-12-22) — the real fix reused literal keyword
  matching against data already in the repo (`data/soc_occupation_compact.csv`'s
  own `title`/`alternate_titles_sample` text), the same technique Gate 3
  already uses, not an invented crosswalk. See `FRICTIONAL.md` item 5.
- You find real personal data (not synthetic, not aggregate) that isn't
  already disclosed in `data/SOURCES.md` — report it, do not silently
  delete or commit over it.
- You're about to commit and have not just run all four commands in
  section 7.
