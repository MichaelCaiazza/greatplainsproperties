# Architecture

```
Browser (React 19, Vite)                         Cloudflare Worker (worker.js)
  src/ui  pages ── useStore() ── src/state/store.jsx      Access   worker/access.js Cloudflare Access token → email
                     │  reducer, stamps updatedAt          /api/all, /api/batch       records table (D1)
                     ├─ src/storage/local.js  (device)     /api/lookup  worker/lookup.js  RentCast, cached 30 days
                     └─ src/storage/cloud.js  (sync) ───►  /api/keys                  server_kv table (sealed key)
  src/model  pure logic (analyze, schema, smart, rehab, sync, ai)        /api/ai      Workers AI (model chosen in worker.js only)
```

## Rules the code keeps

- **Pure logic lives in `src/model`**: no React, no DOM, no fetch. Everything there is tested in `tests/model.test.js`.
- **One store.** Pages read with `useStore()` and change things only by dispatching `'domain/verb'` actions.
- **Local-first.** Every change is saved on the device at once; `cloud.js` sends it to the Worker within a second and
  pulls other devices' changes on focus, every two minutes and on reconnect. Offline just queues.
- **No overwriting newer work.** Each change carries `base`, the server's save time of the record as the device last
  saw it. The server refuses a change built on an older version ("stale") and the device takes the server's copy.
- **Records are cleaned on the way in.** `normalizeDeal` / `normalizeSettings` run on load, import and every merge; a
  field they don't copy is dropped.
- **The engine owns the math; AI owns judgment.** `ai.js` hands the model the engine's numbers as facts. Pages call
  `askAI()`, never a model provider.
- **Secrets never reach the browser.** The RentCast key is kept server-side in `server_kv` (sealed with AES-GCM when TOKEN_KEY is set), which
  `/api/all` never reads.

## Stage flow and dashboards

`src/model/flow.js` is the stage flow on a deal (track, next step, what each step records), shown by
`src/ui/components/StageFlow.jsx`. `src/model/insights.js` computes the Leads and Pipeline dashboards (weekly intake,
verdict mix, sources, best openings; funnel, offer win rate, days in stage, closings, open offers), drawn by the
plain-HTML charts in `src/ui/components/charts.jsx` inside the foldable `Insights` band. Both are pure and tested.

## Fast capture and the deal report

`src/model/capture.js` turns a spoken lead into add-bar fields (number words, street suffixes, towns around Wichita,
the source, the rest as a note) and parses the vision model's reading of a photographed list; `worker/capture.js`
serves `/api/capture/voice` (Whisper large v3 turbo, 16 kHz WAV made in the browser) and `/api/capture/scan` (the
vision model; nothing stored). `src/ui/components/Capture.jsx` is the two buttons under the add bar and the review
card. `src/model/report.js` picks what an outside reader sees, for the deal's selected strategy only (no max offers or
other strategies; the CSV keeps everything); `src/ui/components/DealReport.jsx` lays it out for
print (letter, one page, always on white) and the browser's Save as PDF. The financing request is the same kind of
sheet: `src/model/financing.js` (loan types, default amounts, LTC / LTV / DSCR) and
`src/ui/components/FinancingSheet.jsx`. The scope of work for contractors is `src/model/sow.js` (lines, specs from
`SPECS` in `rehab.js`, terms) and `src/ui/components/ScopeOfWork.jsx`, opened from the rehab scope panel; its job
details live on the deal as `workOrder` and line notes as `scope[item].note`. All three print through `PrintSheet`.

## The engine (`src/model/analyze.js`)

Checked by `tests/math.audit.mjs` (part of `npm test`; `npm run audit` prints the worked report): mortgage payments
against published tables, BRRRR, flip and wholesale against DealDesk's engine (`tests/dealdesk-reference.mjs`, copied
verbatim), the user's own deal by hand, and 2,000 random deals for max-offer edges and stress tests that never flatter
a deal. BRRRR differs from DealDesk on purpose: DealDesk always borrows the full LTV; here the refinance returns your
cash and stops, capped at the LTV, so the two agree exactly whenever the cap binds.

1. `resolve(deal, settings)`: every figure the strategies need, and where each came from, in this order:
   what actually happened → typed on the deal → asking price / lookup → your rate → your defaults → built-in defaults.
2. `RUN.brrrr | hold | flip | wholesale(p)`: one strategy at one price. Returns pass/fail, the checks behind it,
   a one-line read, every metric.
3. `maxOffer(id, p)`: the highest price (to $500) that still passes, by bisection (every strategy only gets worse
   as the price rises). Wholesale is exact. When no price works it says which target blocks it.
4. `analyze(deal, settings)`: all four, the best (highest max offer), the verdict (meets criteria / above max offer
   by under 15% / below criteria / pending data), stress tests on the planned or best strategy, and warnings.

## Sync protocol in one paragraph

Collections are listed once in `schema.js` (`COLLECTIONS`, today just `deals`) and once in `worker.js`; they must
agree. `diffState` turns a local change into put/del ops; `coalesce` keeps one op per record in the outbox;
`POST /api/batch` applies up to 100; `GET /api/all?since=` returns pages of what changed (500 a page). Once a day,
and whenever the server refused something, the pull reads everything, which is also when records the server has
never seen are sent up.

## What's deliberately not here

Contacts, campaigns, loans, entities, deadlines, to-dos. Great Plains Properties does leads and deals only.

## Report pictures (0.10.0)

The deal report shows a Google Street View photo of the house (`/api/streetview`, worker/streetview.js, needs the `GOOGLE_MAPS_KEY` secret; the free metadata call checks imagery first, nothing is stored, credited "Street View © Google") beside an OpenStreetMap location map built from tiles (src/model/osm.js, `LocationMap` in DealReport.jsx, credited "© OpenStreetMap contributors"). Coordinates come from the deal's saved place or lookup; if neither, the report looks them up first. A picture that fails to load is dropped before printing. Listing photos from Zillow, Realtor.com or Redfin are never pulled: they belong to the listing's photographer or brokerage.
