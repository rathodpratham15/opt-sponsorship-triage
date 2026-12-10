# web/ — opt-sponsorship-triage frontend

A thin, data-dense UI for the real six-gate engine in `../engine/`. Vite +
React + TypeScript + Tailwind. Drafted as a UI/UX prototype (Google AI
Studio), then hand-fixed and folded into this repo.

## Status: UI prototype, not yet wired to the real backend

Every screen currently runs against a 24-employer **local sample fixture**
(`src/data/sampleDataset.ts`) and a TypeScript reimplementation of Gates 1–5
(`src/engine/triageEngine.ts`), clearly labeled as a fixture in the UI
itself. This exists to validate the report layout and information hierarchy
before wiring real data through. **It is not a second implementation of the
real engine** — `../engine/opt_sponsorship_triage.py` remains the single
source of truth for the actual gate logic; `triageEngine.ts` will be deleted
once this frontend calls that engine for real (see Next steps).

**Gate 6 is the one exception, and it's already real.** `src/engine/liveAts.ts`
calls the same public Greenhouse (`boards-api.greenhouse.io`), Lever
(`api.lever.co`), and Ashby (`api.ashbyhq.com`) endpoints
`engine/ats/scrapers/*/scraper.py` calls — directly from the browser (all
three send `Access-Control-Allow-Origin: *`). Matching and US-worksite
classification still run through `triageEngine.ts`'s own
`matchKeywordsAgainstTextAndTags` / `classifyWorksiteLocation`, so this is
real data flowing through the existing gate logic, not a second
implementation of it.

## Run locally

```bash
cd web
npm install
npm run dev
```

## Screens

- **Landing** (`src/components/LandingScreen.tsx`) — what the tool is, the
  six gates explained plainly.
- **Input form** (`src/components/InputFormScreen.tsx`) — Gate 1 fields,
  with validation messaging that explains the gate logic inline rather than
  hiding it in a tooltip.
- **Report** (`src/components/ReportScreen.tsx`) — the core screen: executive
  summary, timeline/SOC context, Table 1 (verified sponsors), Table 2 (Gate 6
  live postings), the gate audit/exclusions ledger, a prominent **"What this
  report does not establish"** panel, and a closing "Next human decision"
  callout. This honesty section is deliberately not a footnote or an
  accordion — see the main repo's design notes for why.
- **Methodology** (`src/components/MethodologyScreen.tsx`) — real data-source
  attribution and the Gate 6 worksite-classification rules.

## Next steps (wiring to the real engine)

1. Stand up a thin API (FastAPI or a Vercel serverless function) that calls
   `../engine/opt_sponsorship_triage.py`'s `run()`/report-builder functions
   directly — never reimplement gate logic in TypeScript.
2. Replace `src/engine/triageEngine.ts` and `src/data/sampleDataset.ts` with
   real fetch calls against that API.
3. Remove the "SAMPLE DATA FIXTURE" banner on the report screen once real
   data flows through for Gates 1–5 too (Gate 6 is already real — see above).
