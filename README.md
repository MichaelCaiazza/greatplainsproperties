# Great Plains Properties

The lead-and-analysis pipeline for Great Plains Properties. Leads come in, each one is underwritten four ways
(BRRRR, buy & hold, flip, wholesale), and the good ones move through to keys. Current version: see `src/model/version.js`. The Worker and database are
named `greatplainsproperties`; it deploys from GitHub on every push (SETUP.md).

It replaces DealDesk with a fresh, lean build. The old DealDesk (`dealdesk-app`) keeps running untouched on its own
Worker and database.

## What it does

- **Leads.** Type an address, the asking price and where it came from. One tap looks the address up (RentCast:
  value, rent, taxes, the house itself, comps). The list sorts itself into Qualified, Pending data and Below criteria.
- **Every deal, four ways.** For each strategy Great Plains Properties finds the **max offer**: the most you could pay and still
  hit your targets. The strategy that can pay the most is the best use of the property, and the deal *works*
  when the price is at or under it. Works on a lead before you even know the asking price.
- **Pipeline.** Analyzing → Offer made → Under contract, then the road your strategy takes: rehab, rented,
  refinanced, owned (BRRRR) · rehab, rented, owned (buy & hold) · rehab, listed, sold (flip) · assigned (wholesale).
  Drag cards on a computer.
- **What actually happened.** Once it's yours, record the real purchase, rehab, rent, appraisal or sale. Actuals
  replace estimates everywhere, and each one shows how far off the projection was.
- **✦ Smart features.** Anything marked ✦ works for you, and each switches on or off in Settings: paste a whole
  listing into Add a lead and it fills itself in; new leads look themselves up; a deal you pursue gets read; rehab
  estimates from the size and age of the house; an offer email drafted at your max offer; stale deals flagged.
- **✦ Rehab scope from photos.** Add photos to a deal; the AI marks each one's room, the items in it and their
  condition. Every line is priced from your own cost table (Settings › Rehab costs), never by the AI, plus contingency.
  **What the comps say** flags a missing bath or bedroom the comps pay for, an ARV no comp supports, finishes a rental
  won't earn back, and what a flip has to win on.
- **Owned properties.** Rentals you own (BRRRR or buy & hold) sit in their own section on Pipeline with total value,
  equity, rent and cash flow, and Export CSV downloads a portfolio report, one row per property, actuals where recorded.
- **Export a deal.** CSV on any deal downloads its whole analysis as a spreadsheet: every number and where it came
  from, all four strategies with each check and metric, the stress test, buy box, actuals, lookup and notes.
- **Learn and the tour.** A one-minute tour opens the first time (replay it from Learn). Learn holds the method,
  each strategy's math with your own targets, the stages, gestures and keys (`N` add, Ctrl+F or ⌘F search, `?` Learn).
- **✦ Read this deal.** AI reads the engine's numbers (it never does the math) and gives the risks, what to check
  before you offer, and the next move.

## Try it

`gpp-deals-preview.html` (made with `npm run preview:file`) is the whole app in one file, opening with sample deals.
Open it in any browser. Nothing leaves that browser; lookup and ✦ AI need the deployed app. The preview is a separate
build: the real app never contains the sample data.

## Run locally

```
npm install
npm run dev        # http://localhost:5173, this device only, starts empty
npm test           # the engine, sync and the Worker (30 tests)
npm run build      # into dist/
```

## Deploy

See **SETUP.md**: Cloudflare Worker + D1 + Workers AI, behind Cloudflare Access (as DealDesk). About 15 minutes.

## Project layout

```
src/model      pure logic, no React: schema.js (records, stages, assumptions), analyze.js (the engine),
               smart.js (listing reader, rehab estimate, offer draft, stale, links), sync.js,
               ai.js (what the AI is told, reading its reply), fmt.js, version.js,
               demo.js (sample deals, preview build only)
src/state      store.jsx: one reducer, saved to the device, synced
src/storage    local.js (this device), cloud.js (sync), api.js (lookup, keys, AI)
src/ui         pages/ (Leads, Pipeline, Deal, Settings, Connections, Learn, SignIn), components/ (ui.jsx,
               deal.jsx, Swipe, Search, Tour, UndoBar), nav.js (routes, back), undo.js
src/styles.css the one stylesheet, built on tokens
worker.js      the API; worker/ access.js (Cloudflare Access sign-in), lookup.js (RentCast), sign.js (encryption)
schema.sql     two tables: records, server_kv
public/        brand marks, app icons, manifest, service worker
docs/brand/    the full Great Plains Properties brand kit and guide
tools/         stamp.mjs (version), single-file.mjs (the preview)
tests/         node --test
PROJECT-DOCUMENTATION/  architecture, data model, conventions, brand
```
