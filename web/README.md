# web/ — opt-sponsorship-triage frontend

A thin, data-dense UI for the real six-gate engine in `../engine/`. Vite +
React + TypeScript + Tailwind. Drafted as a UI/UX prototype (Google AI
Studio), then hand-fixed and wired to the real backend below.

## Status: wired to the real Python engine, no client-side fixture

Every gate's actual logic lives in `../engine/` and is never reimplemented
in TypeScript. The frontend calls two real Vercel Python Serverless
Functions:

- **`api/triage.py`** — `POST /api/triage`. Validates the Gate 1 inputs,
  then calls `../engine/opt_sponsorship_triage.py`'s real `run_pipeline()`
  (Gates 2–5) against the real ~30,369-company sponsorship dataset,
  real BLS/O*NET SOC data, and the real DOL/ETA FY2025 LCA cross-reference.
- **`api/liveness.py`** — `POST /api/liveness`. Gate 6 only: calls the same
  engine's real `run_liveness_gate()`, which detects each company's real ATS
  platform and queries its real, live job board. Kept separate from
  `/api/triage` because it makes real, potentially slow network calls per
  company.

`src/engine/triageEngine.ts` only keeps Gate 1 client-side validation and an
instant, faithfully-ported preview of the Gate 5 timeline math for the input
form (re-verified by the server on submit) — it has no gate logic of its
own for Gates 2, 3, 4, or 6. `src/engine/apiClient.ts` is the thin HTTP
client that calls the two endpoints above.

## Run locally

Two things need to run at once: the real API (as two local dev servers,
since there's no Vercel CLI dev loop wired up in this environment) and Vite.

```bash
# Terminal 1 — real API, Gates 1–6, on ports 8787 (triage) and 8788 (liveness)
python3 web/scripts/dev_api_server.py

# Terminal 2 — frontend (proxies /api/* to the servers above, see vite.config.ts)
cd web
npm install
npm run dev
```

On Vercel itself, `web/api/*.py` deploy as real Python Serverless Functions
directly — `dev_api_server.py` is local-only tooling, not part of the
deployed app.

## Screens & routes

Each screen has a real URL (`src/App.tsx` derives the screen from
`window.location.pathname` and uses `history.pushState`/`popstate` — no
router dependency needed for four screens):

- **`/`** — Landing (`src/components/LandingScreen.tsx`) — what the tool is,
  the six gates explained plainly.
- **`/input-form`** — Input form (`src/components/InputFormScreen.tsx`) —
  Gate 1 fields, with validation messaging that explains the gate logic
  inline rather than hiding it in a tooltip.
- **`/report`** — Report (`src/components/ReportScreen.tsx`) — the core
  screen: executive summary, timeline/SOC context, Table 1 (verified
  sponsors), Table 2 (niche-matched, no sponsorship history), the funding
  data-quality flag, Gate 6 live postings, the gate audit, a prominent
  **"What this report does not establish"** panel, and a closing "Next
  human decision" callout.
- **`/methodology`** — Methodology (`src/components/MethodologyScreen.tsx`)
  — real data-source attribution and the Gate 6 worksite-classification
  rules.

## Deploying

`web/vercel.json` sets `maxDuration` for both functions and an SPA rewrite
so direct navigation to `/input-form`, `/report`, or `/methodology` doesn't
404 on a static host. Set the Vercel project's Root Directory to `web/`.
