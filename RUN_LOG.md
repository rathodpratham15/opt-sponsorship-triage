# Run log

Real commands, run against this actual repo, with their real output pasted
verbatim below each one. All output on this page was captured on
**2026-12-19**, the same day it was written — nothing here is reconstructed
from memory. Earlier session work (2026-12-18, see `FRICTIONAL.md`) is
described narratively there rather than re-pasted here, since its exact
terminal output wasn't preserved outside the conversation transcript; rather
than reproduce it from memory and risk a wrong number, every number in this
file was re-produced live today.

## 1. Full test suite

```
$ python3 engine/tests/test_opt_sponsorship_triage.py
test_opt_sponsorship_triage.py
  ✓ Gate 1 hard-stops on missing timeline input
  ✓ Gate 1 hard-stops on fewer than 2 keywords
  ✓ Gate 2 excludes zero/blank-approval rows
  ✓ Gate 3 is case-insensitive; an unmatched keyword is reported honestly
  ✓ Funding-stage implausibility flag fires on an Intel-shaped row
  ✓ Table 2's structural-empty explanation appears when empty
  ✓ Table 1 ordering is alphabetical, never by approval count
  ✓ Engineering cross-check judges the matched title, not the whole blob
  ✓ Comma-formatted approvals and duplicate rows do not crash
  ✓ Gate 6 classify_location: ambiguous vs confirmed-US
  ✓ Gate 6 classify_location: ordinary US/non-US strings (regression)
  ✓ Gate 6 title_niche_match uses this run's own keywords

12 passed, 0 failed
```

Black-box: this invokes the real CLI against tiny fixture CSVs and inspects
real JSON/MD output. No mocks of the engine itself.

## 2. Frontend typecheck and build

```
$ npm run lint
> opt-sponsorship-triage-web@0.1.0 lint
> tsc --noEmit

(no output — clean)

$ npm run build
> opt-sponsorship-triage-web@0.1.0 build
> vite build

You are using Node.js 20.18.2. Vite requires Node.js version 20.19+ or
22.12+. Please upgrade your Node.js version.
vite v7.3.8 building client environment for production...
transforming...
✓ 1684 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                   1.55 kB │ gzip:  0.70 kB
dist/assets/index-BNBsJ0d8.css   31.74 kB │ gzip:  6.48 kB
dist/assets/index-aTsmuhbc.js   342.75 kB │ gzip: 96.88 kB
✓ built in 4.91s
```

**Honest note on the Node version warning**: the build succeeds despite it,
but the local dev machine's Node (20.18.2) is below Vite 7's stated minimum
(20.19+). Not fixed here — a real, unresolved local-environment gap, noted
rather than hidden.

## 3. Live API call against the real engine (not a fixture)

Started the real dev API server (`web/scripts/dev_api_server.py`, port
8787) and sent it a real POST body:

```
$ curl -s http://127.0.0.1:8787/api/triage -X POST \
    -H 'Content-Type: application/json' \
    -d '{"program_end":"2026-12-31","opt_start":"2027-02-01",
         "stem_opt_elected":"yes",
         "keywords":["platform","kubernetes","infrastructure"]}'
```

Response (top-level shape and the fields that matter most):

```json
{
  "sponsor_match_count": 37,
  "table1_len": 37,
  "timeline_detail": {
    "as_of": "2026-12-19",
    "program_end": "2026-12-31",
    "opt_start": "2027-02-01",
    "opt_end": "2028-02-01",
    "stem_opt_elected": true,
    "authorization_end": "2030-02-01",
    "usable_registration_windows": [2027, 2028, 2029],
    "tier": "safe"
  }
}
```

(Full top-level key set returned: `dol_lca_fy2025_cross_reference`,
`funding_flagged`, `funding_stage_implausibility_flag_count`, `gates`,
`generated_at`, `liveness_check`, `niche_keywords`,
`no_sponsor_history_count`, `run_id`, `soc_codes_reported`,
`sponsor_evidence_count`, `sponsor_match_count`, `student_timeline`,
`table1`, `table2`, `timeline_detail`, `timeline_risk_tier`,
`total_rows_scanned`.)

Server was stopped immediately after (`pkill -f scripts/dev_api_server.py`)
— not left running.

## 3b. One matched case and one ambiguous case (same audit as §4's missed case)

The TA comment on the prior pitch film asked for one matched, one
ambiguous, and one missed case, each with evidence. §4 below has the
missed case (HashiCorp). This section has the other two — both run live
today, directly against `check_company_liveness()` (the same function
Gate 6 calls), not reconstructed from an earlier, uncommitted session.

**Matched — Airbyte Inc.** Real sponsorship history: 20 recorded H-1B
approvals (`data/mapped_student_employment_targets_v3.csv`). Confirmed
live:

```
$ python3 -I -c "
import sys; sys.path.insert(0, 'engine')
from opt_sponsorship_triage import check_company_liveness
from ats.detect_ats import detect_ats
from ats.scrapers.greenhouse.scraper import fetch_jobs as gh
from ats.scrapers.lever.scraper import fetch_jobs as lv
from ats.scrapers.ashby.scraper import fetch_jobs as ab
r = check_company_liveness('AIRBYTE INC', ['software','platform','backend','infrastructure'],
    detect_ats, {'greenhouse': gh, 'lever': lv, 'ashby': ab})
print(r['detection_status'], r['ats_platform'], r['open_job_count'], r['niche_match_count'], r['confirmed_us'])
for m in r['niche_matches']: print(m['title'], '|', m['location'], '|', m['location_class'])
"
found ashby 10 3 True
Senior Backend Engineer, Agent Infrastructure | San Francisco | us
Senior Software Engineer, Platform Fullstack | San Francisco | us
Staff Backend Engineer, Agent Infrastructure  | San Francisco | us
```

Clean match: real approval history, a live board (Ashby), and every
niche-keyword-matching posting confirmed in the US. No ambiguity to
report — this is the case this project's output format is designed to
make easy to read at a glance.

**Ambiguous — Databricks Inc.** Real, strong sponsorship history: 1,640
approvals, 8 denials. Confirmed live on Greenhouse: 745 open jobs, 121
niche-keyword matches, but the per-posting location breakdown is mixed —
72 `us`, 32 `non_us`, 16 `unknown`, and 1 literally `ambiguous`:

```
Software Engineering Intern (2027) | 'Bellevue, Washington; Mountain View,
California; San Francisco, California; Vancouver, Canada' | ambiguous
```

This single posting names three US cities and one Canadian city together.
`classify_location()` correctly refuses to call it `us` (the Vancouver
clause is real evidence the role may not be a US worksite), but it would
be just as wrong to call it `non_us` and discard it — a US-based version
of this exact role may genuinely exist. This is the honest middle case
the TA comment asked for: not a clean "yes" (Airbyte) and not a clean "no
coverage" (HashiCorp, below) — a real posting whose own text doesn't
resolve the question this tool exists to answer, labeled `ambiguous`
rather than guessed either way. A student reading only `confirmed_us:
True` and `niche_match_count: 121` for Databricks would reasonably assume
every one of those 121 postings is a confirmed US role; 44 of them
(32 non_us + 16 unknown, before even counting the 1 ambiguous one) are
not that.

## 4. Checking a "missed case" against the company's own site (Gate 6 coverage gap)

Gate 6 reports HashiCorp as `not_found` (not on Greenhouse, Lever, or
Ashby — the three ATS platforms this project auto-detects). To check
whether that's a real coverage gap rather than evidence HashiCorp isn't
hiring, I ran a live web search against HashiCorp's own site, outside this
project's own data entirely — this was run during this project's own
development, not by a separate third party, so it is a check against an
outside source, not an independent audit:

Query: `HashiCorp careers open positions software engineer
hashicorp.com/careers`

Real results included (among ~19 links returned):
- [open positions](https://hashicorp.com/careers/open-positions)
- [Sr. Software Engineer, HashiCorp Vault Secrets (Hybrid)](https://hashicorp.com/career/6085654)
- [Software Engineer II, HashiCorp Vault Secrets (Hybrid)](https://hashicorp.com/career/6085656)

This confirms HashiCorp currently lists real, open, keyword-matching
software-engineering roles on its own careers site — a genuine "missed
case": real sponsorship history (per the static CSV) plus real open roles
that Gate 6 cannot see, because HashiCorp uses a custom careers site, not
one of the three supported ATS platforms. The search result text itself
notes "snapshots may be out of date" — so this is treated as directional
confirmation that the board exists and is active, not as a live posting
count (the same honesty standard this project holds its own Gate 6 output
to).

## 5. Deliberate break attempt — a real false match

Tried to make this project produce a false match: two different
`company_name` rows in the sponsorship CSV that are actually the same real
company, counted as two separate sponsors in Table 1.

```
$ python3 -I -c "
import sys, csv
sys.path.insert(0, 'engine')
from ingest_dol_lca import normalize_employer_name
names = [r['company_name'] for r in csv.DictReader(open('data/mapped_student_employment_targets_v3.csv'))]
from collections import defaultdict
groups = defaultdict(set)
for n in names: groups[normalize_employer_name(n)].add(n)
multi = {k: v for k, v in groups.items() if len(v) >= 2}
print('normalized keys with >=2 distinct company_name variants:', len(multi))
print('CSV rows affected:', sum(len(v) for v in multi.values()), 'of', len(names))
"
normalized keys with >=2 distinct company_name variants: 197
CSV rows affected: 394 of 30369
```

197 real collision groups — mostly a company appearing once as `... INC`
and once as `... LLC`. Narrowed to pairs where *both* variants carry
identical, non-blank approval counts (strong evidence of the same company,
not a coincidence):

```
PELOTON INTERACTIVE INC | approvals=310.0
PELOTON INTERACTIVE LLC | approvals=310.0
AVIDITY BIOSCIENCES INC/LLC | approvals=4.0 each
CARGOMETRICS TECHNOLOGIES INC/LLC | approvals=4.0 each
ARCTURUS THERAPEUTICS INC/LTD | approvals=12.0 each
NEWLIGHT TECHNOLOGIES INC/LLC | approvals=2.0 each
TREATMENT TECHNOLOGIES & INSIGHTS INC/LLC | approvals=4.0 each
DELOITTE TOUCHE TOHMATSU SERVICES INC/LLC | approvals=242.0 each
```
(7 pairs total; the Deloitte pair was already flagged anecdotally in
`FRICTIONAL.md` item 6 before this run — this is the first time it's been
shown to be a systemic pattern, not a one-off.)

Then ran the real pipeline, not a script around it, to confirm this reaches
the actual report a student would read:

```
$ python3 -I -c "
import sys; sys.path.insert(0, 'engine')
from datetime import date
from opt_sponsorship_triage import run_pipeline
result = run_pipeline(program_end=date(2026,12,31), opt_start=date(2027,2,1),
    stem_opt_elected=True, keywords=['software','quality assurance'], as_of=date(2026,12,19))
table1 = result['report_json']['table1']
for h in [r for r in table1 if 'PELOTON' in r['company_name']]:
    print(h['company_name'], '| total_approvals=', h['total_approvals'])
print('total table1 rows:', len(table1))
"
PELOTON INTERACTIVE INC | total_approvals= 310
PELOTON INTERACTIVE LLC | total_approvals= 310
total table1 rows: 530
```

**What I found**: `PELOTON INTERACTIVE INC` and `PELOTON INTERACTIVE LLC`
both appear as separate Table 1 rows, each independently showing 310
approvals and the identical matched job titles — almost certainly one real
company, counted twice. A student reading this report would reasonably
read it as two independent target companies with strong sponsorship
history, when it's most likely one. Earlier in this session, the same
collision was shown to also double up the DOL LCA cross-reference (`ABSCI
CORP`/`ABSCI LLC` both resolve to the identical DOL LCA row). **Not fixed**
— deduplicating would mean deciding, without an EIN/DUNS or other ground
truth, which of two legal-suffix variants is "the real one," which this
project is not willing to guess at. Reported here and in `FRICTIONAL.md`
instead. Scope: 394 of 30,369 rows (1.3%) sit in some collision group; only
7 of those groups have the strong identical-approvals signal checked here,
so this is a floor, not the full extent of the problem.

## 5c. A real parent/subsidiary pair this project's dedup logic can't catch

The TA comment on the prior pitch film specifically asked for "parent/
subsidiary distinctions," not just name-variant duplicates. §5's Peloton
case is a name-*variant* duplicate (same name, two legal suffixes) — a
different problem from a true parent/subsidiary pair (two different
legal names, a real ownership relationship). Checked whether this
project's data contains a real example of the second kind:

```
$ python3 -I -c "
import csv
rows = list(csv.DictReader(open('data/mapped_student_employment_targets_v3.csv')))
for r in rows:
    if r['company_name'] in ('MICROSOFT CORP', 'GITHUB INC'):
        print(r['company_name'], '| Total Approvals=', r['Total Approvals'],
              '| Total Denials=', r['Total Denials'])
"
GITHUB INC | Total Approvals= 86.0 | Total Denials= 2.0
MICROSOFT CORP | Total Approvals= 12226.0 | Total Denials= 428.0
```

Both rows are real and independently populated (GitHub: 86 approvals, its
own executive officers and funding history; Microsoft: 12,226 approvals,
its own). Microsoft's acquisition of GitHub (2018, publicly documented) is
real and outside this dataset entirely. `normalize_employer_name()`
(`engine/ingest_dol_lca.py`) cannot connect these two rows — "GITHUB INC"
and "MICROSOFT CORP" share no substring, so the same normalization
function that catches `PELOTON INTERACTIVE INC`/`LLC` has nothing to key
on here. **Not fixed, and not fixable with this project's current data**:
closing this gap would need a real corporate-ownership dataset (SEC
filings, D&B family-tree data), which this project does not have and does
not claim to have. Documented in `README.md`'s "Known limitations" and
`recipes/opt-sponsorship-triage.card.md`'s failure mode 6, rather than
left for a report reader to discover by cross-referencing two rows by hand.

## 5b. The weaker, earlier break attempt (kept for comparison)

Tried to run the CLI with no timeline/keyword input at all:

```
$ python3 engine/opt_sponsorship_triage.py --keyword platform
Gate 1 (timeline-input) FAILED — halting before any company is matched:
  - --program-end is required (no 'assume January' fallback).
  - --opt-start is required.
  - --stem-opt-elected {yes,no} is required.
  - At least 2 --keyword values are required (got 1). Gate 3 never
    substitutes generic example terms for missing student input.
exit=1
```

Then supplied the three timeline flags but still only one `--keyword`
(below Gate 1's 2-keyword minimum), to isolate whether the keyword check
alone still fires once the timeline fields are satisfied:

```
$ python3 engine/opt_sponsorship_triage.py \
    --program-end 2026-12-31 --opt-start 2027-02-01 \
    --stem-opt-elected yes --keyword platform
Gate 1 (timeline-input) FAILED — halting before any company is matched:
  - At least 2 --keyword values are required (got 1). Gate 3 never
    substitutes generic example terms for missing student input.
exit=1
```

Both hard-stop with exit code 1 before any company is scanned — no silent
default, no partial report. (My first draft of this section asserted,
without re-running it, that `argparse` itself would reject the missing
flags before Gate 1's own check ran. That was wrong — real output above
shows Gate 1's own Python code does the check and reports every missing
field at once, which is a better failure mode than a bare usage error. Left
this correction in rather than silently fixing it, since catching my own
unverified claim before it shipped is exactly the kind of thing this log
exists to make visible.)

## 6. Ethics / privacy gate (`ethics_privacy_gate.py`)

First run, before the `.gitignore` fix below:

```
$ python3 ethics_privacy_gate.py
=== 1. Secret scan (git-tracked files) ===
Scanned 65 tracked files.
PASS — no secret-shaped strings found in any tracked file.

=== 2. .gitignore coverage ===
GAP — not covered by .gitignore: ['*.pem', '*.key', 'credentials.json', 'id_rsa']

=== 3. PII-column audit (data/*.csv) ===
mapped_student_employment_targets_v3.csv:
  - 'phone' (business contact phone number, from SEC Form D): populated for 30,367 rows
  - 'executive_officers' (real individual name(s), from SEC Form D): populated for 28,987 rows
  - 'board_directors' (real individual name(s), from SEC Form D): populated for 19,247 rows
This is third-party, public-record data (SEC Form D disclosures), reused
unmodified under its own MIT license — see data/SOURCES.md. Not generated
or redacted by this project.

=== 3b. Does the API/report layer forward these columns? (self-verified via grep, not asserted) ===
Not exposed — table1_row_for_api() forwards none of ['board_directors', 'executive_officers', 'phone']
Not exposed — table2_row_for_api() forwards none of ['board_directors', 'executive_officers', 'phone']
Not exposed — funding_flag_row_for_api() forwards none of ['board_directors', 'executive_officers', 'phone']
PASS — none of the PII-like columns reach the API/report output.

GATE RESULT: PASS (secret scan clean; PII finding reported above, not a failure)
exit=0
```

A real gap: `.gitignore` didn't cover `*.pem`/`*.key`/`credentials.json`/
`id_rsa`. Fixed immediately (additive, four lines). Re-ran:

```
$ python3 ethics_privacy_gate.py
=== 2. .gitignore coverage ===
PASS — all expected secret-prone patterns are in .gitignore.
(sections 1, 3, 3b unchanged from above)
GATE RESULT: PASS (secret scan clean; PII finding reported above, not a failure)
exit=0
```

The real, substantive finding from this run — not previously surfaced
anywhere in this project — is that `data/mapped_student_employment_targets_v3.csv`
carries real individual names (`executive_officers`, `board_directors`) and
business phone numbers, sourced from public SEC Form D filings via the
third-party 80 Days to Stay dataset (see `data/SOURCES.md`). This project
didn't generate that data and has no license right to redact it, but it
also never forwards those columns into any API response or report — the
grep-based self-check in section 3b of the script confirms that structurally,
rather than asserting it.

## 7. Plausibility audit

Two checks this domain actually needs: does a hard constraint collapse the
result (not just down-weight it), and does an out-of-range input get
rejected (not silently accepted)?

**A. Zero-approval company — excluded entirely, not down-weighted:**

```
$ python3 -I -c "
import sys, csv
sys.path.insert(0, 'engine')
from opt_sponsorship_triage import apply_sponsorship_gate
rows = list(csv.DictReader(open('data/mapped_student_employment_targets_v3.csv')))
sponsored, unsponsored = apply_sponsorship_gate(rows)
ex = unsponsored[0]
print('example zero-approval company:', ex['company_name'], '| Total Approvals field:', repr(ex.get('Total Approvals')))
print('appears in sponsored list?', any(r['company_name']==ex['company_name'] for r in sponsored))
"
example zero-approval company: $AVY INC | Total Approvals field: ''
appears in sponsored list? False
total rows: 30369 | sponsored (approvals > 0): 1552 | unsponsored: 28817
```

A blank/zero approval count removes a company from Table 1 eligibility
completely (94.9% of all rows) — it is not scored lower, it is gone.
Matches this engine's own design intent (Gate 2 is a filter, not a weight).

**B. Out-of-range input — rejected, not silently clamped:**

```
$ curl -s http://127.0.0.1:8787/api/triage -X POST -H 'Content-Type: application/json' \
    -d '{"program_end":"2026-12-31","opt_start":"2026-06-01","stem_opt_elected":"yes","keywords":["software","platform"]}'
{"error": "opt_start must fall after program_end (post-completion OPT cannot start before the program it follows)."}
```

An `opt_start` before `program_end` is physically impossible for real
post-completion OPT; the API rejects it outright (HTTP 400) rather than
silently proceeding with a nonsensical timeline.

## 8. Metric readout

| Metric | Value | Source |
|---|---|---|
| DOL LCA FY2025 join match rate | 35.4% of sponsored companies | `data/dol_lca_fy2025-audit.md` (pre-existing audit, not re-run today) |
| Duplicate-entity collision rate (this run, §5) | 394 / 30,369 rows (1.3%) in some collision group; 7 confirmed strong duplicates | computed live today, §5 above |
| Gate 6 ATS-detection coverage, 12-company real sample | 6/12 found (50%), 6/12 not_found | live run below |

```
$ python3 -I -c "
import sys; sys.path.insert(0, 'engine'); sys.path.insert(0, 'engine/ats')
from datetime import date
from opt_sponsorship_triage import run_pipeline, run_liveness_gate
result = run_pipeline(program_end=date(2026,12,31), opt_start=date(2027,2,1),
    stem_opt_elected=True, keywords=['software','quality assurance'], as_of=date(2026,12,19))
sample = result['report_json']['table1'][:12]
lr = run_liveness_gate(sample, ['software','quality assurance'], 0.3)
found = sum(1 for r in lr if r['detection_status'] == 'found')
print(f'checked={len(lr)} found={found} not_found={len(lr)-found}')
"
checked=12 found=6 not_found=6
```

Real per-company detail (6 `not_found` of the first 12 alphabetically —
`23ANDME INC`, `6SENSE INSIGHTS INC`, `A10 NETWORKS INC`, `ACCOLADE INC`,
`ACORNS GROW INC`, `ACTIONIQ INC` — none of these are known to have left
the workforce; this is the same coverage-gap limitation as the HashiCorp
case in §4, not evidence about their hiring). A 12-company sample is not a
claim about the full dataset's coverage rate — stated as a sample, not
extrapolated.

## 9. "What the machine could not know" account

**The judgment it cannot make.** Whether any specific employer will
sponsor *this* candidate. Every number in this report is about the past
(approval history) or the present (a live posting existing right now) —
none of it is a prediction about a future hiring decision for a specific
person. The report's own closing section says this in every run
(`WHAT_THIS_REPORT_DOES_NOT_ESTABLISH`); this account is the same claim
made once, directly, rather than quoted from the engine's own text.

**The record it cannot see.** Which of two same-named, same-numbered CSV
rows (§5: Peloton, Deloitte, and five others) is the real, currently
operating legal entity — there is no EIN/DUNS in either dataset to settle
it. Whether a company absent from the DOL LCA cross-reference filed zero
LCAs in FY2025 or simply didn't match by name (documented 35.4% match
rate — most non-matches are the latter, not the former). Whether a company
`not_found` on Gate 6 is not hiring, or is hiring on a careers site this
project doesn't support (§4, HashiCorp). Whether a live posting that
matched the student's keywords represents a real, actively-staffed role or
a stale listing left open past its real close date — Gate 6 reports what
the board says right now, not whether the board itself is being kept
current by the employer.

**The human call it hands back.** Deciding, for a specific company with
sponsorship history and a live, keyword-matching posting, whether to
actually apply — and if so, whether to disclose OPT/STEM-OPT status, when,
and how. This project surfaces evidence; it has never computed a ranking
or a recommendation, on purpose (Table 1 is always alphabetical), because
that decision is the student's, not this engine's, to make.

## 10. Known-answer validation: Gate 3 role-match precision/recall

Every other number in this log traces to a script. This one traces to a
script *and* a human judgment call this project cannot make on its own —
exactly the kind of known-answer test the course asks for. Gate 3
(`niche_match()` in `engine/opt_sponsorship_triage.py`) decides whether a
company's historical job titles match a student's niche keywords by
literal, case-insensitive substring search. To find out how good that
heuristic actually is, I built a real, reproducible 30-company sample and
had Pratham Rathod — not me — label the ground truth.

**Sampling.** From the 1,552 companies that pass Gate 2 (sponsorship
evidence), restricted to companies with a non-empty historical title list,
for keywords `["software", "platform", "backend", "infrastructure"]`:
549 pass Gate 3 (niche-matched), 1,003 don't. `random.seed(42)` picked 15
from each pool — a fixed, reproducible draw, not a cherry-pick.

**The human judgment.** For each of the 30 companies, I showed Pratham the
company's real historical job titles (nothing else — not Gate 3's
decision) and asked: based only on these titles, does this company
genuinely have software/platform/backend/infrastructure engineering roles?
He labeled all 30 independently, on 2026-12-20, without seeing which way
Gate 3 had decided. The full sample, his labels, and the computed
confusion matrix are in `data/gate3_role_match_validation_2026-12-20.json`.

**Reproduce the sampling + scoring:**

```
$ python3 -I -c "
import sys, csv, random
sys.path.insert(0, 'engine')
from opt_sponsorship_triage import apply_sponsorship_gate, niche_match, DEFAULT_CSV
keywords = ['software', 'platform', 'backend', 'infrastructure']
rows = list(csv.DictReader(open(DEFAULT_CSV)))
sponsored_rows, _ = apply_sponsorship_gate(rows)
pos = sum(1 for r in sponsored_rows if niche_match(r, keywords))
print(f'sponsored={len(sponsored_rows)} niche_matched={pos} not_matched={len(sponsored_rows)-pos}')
"
sponsored=1552 niche_matched=549 not_matched=1003
```

**Reproduce the metrics themselves (not hand-typed — this is the real
command whose output the table below restates):**

```
$ python3 -I -c "
import json
d = json.load(open('data/gate3_role_match_validation_2026-12-20.json'))
cm = d['confusion_matrix']
print('Confusion matrix:', cm)
print()
print('Raw sample metrics:     ', {k: v for k, v in d['metrics_raw_sample'].items() if k != 'note'})
print('Population-weighted:    ', {k: v for k, v in d['metrics_population_weighted'].items() if k != 'note'})
"
Confusion matrix: {'TP': 15, 'FP': 0, 'FN': 4, 'TN': 11}

Raw sample metrics:      {'precision': 1.0, 'recall': 0.7895, 'accuracy': 0.8667, 'f1': 0.8824}
Population-weighted:     {'precision': 1.0, 'recall': 0.6724, 'accuracy': 0.8277, 'f1': 0.8041}
```

The same numbers, formatted as a table:

| Metric | Raw sample | Population-weighted |
|---|---|---|
| Precision | 1.000 (15/15) | 1.000 |
| Recall | 0.789 (15/19) | **0.672** |
| Accuracy | 0.867 (26/30) | 0.828 |
| F1 | 0.882 | 0.804 |

**Why two recall numbers.** The sample is stratified: 15 drawn from the
549-company matched pool and 15 from the 1,003-company not-matched pool —
equal sample sizes from very unequal real pools. Computing recall directly
from the raw pooled counts (15/(15+4) = 0.789) silently treats both pools
as the same size, which overweights the smaller matched pool (which
contributed zero misses in this sample) relative to its true ~35% share of
the 1,552-company population. Reweighting each pool's observed hit rate by
its real size gives the unbiased estimate: ~549 matched-pool companies are
estimated true positives (15/15 hit rate), and ~4/15 × 1,003 ≈ 267 of the
not-matched pool are estimated false negatives (4/15 miss rate) — recall =
549/(549+267) ≈ 0.672. Precision needs no such correction: both its
numerator and denominator come from the matched pool alone, so pool-size
imbalance doesn't bias it. **0.672 is the number to cite, not 0.789** — the
raw-sample column above is kept for transparency, not as the headline.
Both computations, with the underlying counts, are in
`data/gate3_role_match_validation_2026-12-20.json`.

**What this means, plainly.** In this sample, Gate 3 never once called a
genuinely irrelevant company a match (zero false positives) — when it says
"matched," that was always confirmed correct by the author's own blind
labeling (not an independent third party — see the framing note in §4).
But by the population-weighted estimate it missed roughly 1 in 3
genuinely niche-relevant companies (recall ≈0.672), for the same reason
every time: the company's real titles use engineering vocabulary the
literal substring match doesn't cover —

- `MODULAR INC` — "AI Tools Engineer", "AI Performance Engineer"
- `NEWSELA INC` — "Senior Site Reliability Engineer"
- `TIMETRADE SYSTEMS INC` — "Database Engineer/DBA"
- `SKIMS BODY INC` — "Sr. NetSuite Engineer"

None of these contain the literal strings "software," "platform,"
"backend," or "infrastructure," even though SRE, DBA, and AI-tooling work
are genuinely in this niche. This is a real, measured limitation, not a
hypothetical one: Gate 3 is a high-precision, lower-recall heuristic. A
result it returns can be trusted; an absence cannot be read as "this
company has no matching roles" — only as "no literal keyword hit,"
consistent with how Gate 6's `not_found` is already documented (§4).
Expanding the keyword-substring list with these real synonyms (SRE, DBA,
etc.) would likely raise recall, but widening it risks trading away the
precision just measured at 1.000 — a real tradeoff this project has not
yet made, named here rather than guessed at.

**n=30 is a small sample.** This result shows a real, specific, named
pattern (synonym-based recall loss) with concrete evidence, not a
population-level claim. A larger labeled set would narrow the confidence
interval on these numbers; it would not change the fact that the 4 named
companies above are real recall misses.

## 11. Final-revision test receipt, captured at this contribution PR's head commit

The professor's grading remarks on the prior submission noted "the
captured test run does not establish that the final snapshot passed."
This entry closes that gap directly: both commands below were run *after*
committing every fix in this revision (`FRICTIONAL.md` items 14-21), at
that exact commit, not reconstructed afterward or run against a different
state than what's being submitted.

```
$ git rev-parse HEAD
d8f6ba49cf5a5dcf5adfeac835024e7f41bfc234

$ python3 -I engine/tests/test_opt_sponsorship_triage.py
test_opt_sponsorship_triage.py
  ✓ Gate 1 hard-stops on missing timeline input
  ✓ Gate 1 hard-stops on fewer than 2 keywords
  ✓ Gate 2 excludes zero/blank-approval rows
  ✓ Gate 3 is case-insensitive; an unmatched keyword is reported honestly
  ✓ Gate 4 SOC codes respond to this run's own keywords (not a fixed pair)
  ✓ Gate 4 is honest when no SOC title matches
  ✓ Funding-stage implausibility flag fires on an Intel-shaped row
  ✓ Table 2's structural-empty explanation appears when empty
  ✓ Table 1 ordering is alphabetical, never by approval count
  ✓ Engineering cross-check judges the matched title, not the whole blob
  ✓ Comma-formatted approvals and duplicate rows do not crash
  ✓ Gate 6 classify_location: ambiguous vs confirmed-US
  ✓ Gate 6 classify_location: ordinary US/non-US strings (regression)
  ✓ Gate 6 title_niche_match uses this run's own keywords

14 passed, 0 failed

$ python3 -I ethics_privacy_gate.py
=== 1. Secret scan (git-tracked files) ===
Scanned 74 tracked files.
PASS — no secret-shaped strings found in any tracked file.

=== 2. .gitignore coverage ===
PASS — all expected secret-prone patterns are in .gitignore.

=== 3. PII-column audit (data/*.csv) ===
mapped_student_employment_targets_v3.csv:
  - 'phone' (business contact phone number, from SEC Form D): populated for 30,367 rows
  - 'executive_officers' (real individual name(s), from SEC Form D): populated for 28,987 rows
  - 'board_directors' (real individual name(s), from SEC Form D): populated for 19,247 rows
This is third-party, public-record data (SEC Form D disclosures), reused
unmodified under its own MIT license — see data/SOURCES.md. Not generated
or redacted by this project.

=== 3b. Does the API/report layer forward these columns? (self-verified via grep, not asserted) ===
Not exposed — table1_row_for_api() forwards none of ['board_directors', 'executive_officers', 'phone']
Not exposed — table2_row_for_api() forwards none of ['board_directors', 'executive_officers', 'phone']
Not exposed — funding_flag_row_for_api() forwards none of ['board_directors', 'executive_officers', 'phone']
PASS — none of the PII-like columns reach the API/report output.

=== 4. Claim-honesty check (reported numbers vs. independent recomputation) ===
PASS — every checked claim (Gate 2/3 pool sizes, Gate 3 validation metrics, DOL/LCA match rate, test-suite pass count) matches an independent recomputation from the real data/code, not just the document that states it.

GATE RESULT: PASS (secret scan clean, claims verified; PII finding reported above, not a failure)
```

**Correction, 2026-12-22 (later the same day).** This entry originally
cited `d3abfd1` as the commit the receipt above was captured at. That
commit still existed as a loose object and was still viewable by direct
GitHub URL for a while, but it was no longer reachable from any branch:
a separate request that same day (removing AI co-author trailers from
every commit, per the user's own instruction) rewrote this project's
entire commit history, which changed `d3abfd1`'s hash even though its
tree content didn't change (verified: identical tree hash before and
after). The citation above was silently stale until this correction —
logged here rather than quietly edited, per this project's own rule that
a recipe/evidence mismatch is a defect to record, not just fix. The
commands were re-run fresh, for real, at the actual final commit
(`d8f6ba4`, the PR #2 merge commit) rather than assumed unchanged; output
is identical because the content never changed, only the hash did. This
entry is itself a docs-only addition on top of that commit.

## What this log does not cover

It does not include the 2026-12-18 session's commands verbatim (the
`classify_location` before/after comparisons, the Databricks/GitLab
evidence-gathering queries, etc.) — those are described narratively, with
their conclusions, in `FRICTIONAL.md` and were reported to the user in that
session, but their raw terminal output was not preserved outside the
conversation transcript itself. Re-typing them from memory here would risk
introducing a number that wasn't actually produced today; they're
reproducible on demand (every command used only this repo's own CLI/tests
and real data files) but are deliberately not re-asserted as fact here
without re-running them.
