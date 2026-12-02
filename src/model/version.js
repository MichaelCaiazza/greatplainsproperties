// The version lives here and only here. Every push to main bumps it: npm run bump -- "what changed" (tools/bump.mjs),
// which also stamps package.json and the service worker (tools/stamp.mjs).
export const VERSION = '0.9.5'

// [version, 'YYYY-MM-DD', one sentence], newest first.
export const CHANGELOG = [
  ['0.9.5', '2026-12-02', 'Stage flow buttons line up: next step, Back and Kill deal are equal-height buttons in one row under a rule.'],
  ['0.9.4', '2026-12-02', 'Redfin and Realtor.com buttons now land on the property’s own page (tested on 107 N Olive St).'],
  ['0.9.3', '2026-12-02', 'Quick links: Redfin opens the property’s own page, Street View opens the street-level view, and a new Realtor.com button.'],
  ['0.9.2', '2026-12-02', 'Deal page columns end level: Notes moves to the shorter column and grows to fill it.'],
  ['0.9.1', '2026-12-02', 'One Analysis card on a deal: strategy picker, verdict, warnings, the strategy’s numbers and the stress test together, with clearer wording.'],
  ['0.9.0', '2026-12-01', 'Insurance now defaults to Kansas average premiums for the dwelling coverage (50 a year plus 1.10 per ,000 of ARV) instead of 0.6% of ARV.'],
  ['0.8.5', '2026-12-01', 'Drive folder button on each property: paste a folder link once and it opens that property’s documents.'],
  ['0.8.4', '2026-12-01', 'Tax and insurance estimators under Numbers, for Kansas: tax from the mill levy (now, at the price, after rehab) and insurance from Kansas average premiums for the coverage.'],
  ['0.8.3', '2026-12-01', 'Decline is now Kill deal (Killed lists on Leads and Pipeline), and the address on a deal sizes to its text with no scrollbar.'],
  ['0.8.2', '2026-12-01', 'Deals declined in the pipeline get their own Declined list on Pipeline, and Restore returns a deal to the stage it was declined at.'],
  ['0.8.1', '2026-12-01', 'UI pass: a Download menu on the deal page (fixes the phone header overflow), prices aligned to the page edge, 36px tap targets on phones, stretched settings fields.'],
  ['0.8.0', '2026-12-01', 'Scope of work: a GPP document for contractors to bid on, built from the rehab scope with the work spelled out, notes, terms and a bid block.'],
  ['0.7.0', '2026-12-01', 'Financing request: a one-page GPP sheet for lenders or investors to quote a loan on a deal, with LTC, LTV, DSCR and a blank lender quote box.'],
  ['0.6.2', '2026-12-01', 'Math audit against DealDesk and by hand; BRRRR stress rows show cash flow and cash left in, and buy & hold drops the appraisal row.'],
  ['0.6.1', '2026-12-01', 'BRRRR refinances only what returns your cash (capped at the LTV), not the full loan-to-value, so cash flow and the stress test add up.'],
  ['0.6.0', '2026-12-01', 'Select a strategy and the deal is analyzed as that strategy; the Deal report covers only the selected strategy for investors.'],
  ['0.5.0', '2026-12-01', 'Say a lead or scan a photographed list to add leads, and a one-page GPP-branded Deal report to print or save as PDF.'],
  ['0.4.0', '2026-12-01', 'Deals move through a stage track with one next-step button that records the offer, contract, closing, rent and sale numbers, and Leads and Pipeline get Insights dashboards.'],
  ['0.3.0', '2026-12-01', '✦ Rehab scope: add photos to a deal and the AI marks each room, item and condition; every line is priced from your cost table (Settings › Rehab costs) with contingency, and What the comps say flags a missing bath or bedroom the comps pay for, ARVs no comp supports, and finishes a rental won’t earn back.'],
  ['0.2.6', '2026-12-01', 'Live on Cloudflare: Workers Builds from GitHub, D1 database, sign-in with Cloudflare Access (verified tokens) as in DealDesk, sync status coloured by state, and the RentCast key saves from Settings without extra setup.'],
  ['0.2.5', '2026-11-28', 'On a phone, Search opens as the same floating popup near the top of the screen over the blurred page, as Signal’s does; tap outside to close.'],
  ['0.2.4', '2026-11-28', 'Search opens as a popup over the blurred page, as Signal’s does, from the sidebar, the phone’s magnifier, Ctrl+F or ⌘F (Ctrl/⌘+K and / too). Fields and the add bar are borderless when focused.'],
  ['0.2.3', '2026-11-28', 'On a phone, the tab bar slides between pages as Signal’s does: the page moves off toward the side you’re leaving and the next comes in from the side of the tab you tapped.'],
  ['0.2.2', '2026-11-27', 'Owned properties get their own section on Pipeline with value, equity, rent and cash flow totals, and an Export CSV report. Standard industry wording on every button and label.'],
  ['0.2.1', '2026-11-27', 'Renamed Great Plains Properties. Add lead opens a card over the blurred page, as Signal’s intake does; Settings has its own pages (General, Connections, Learn); lists without rules; green switches; the ✦ in Signal’s navy; export any deal’s analysis as a CSV spreadsheet.'],
  ['0.2.0', '2026-11-27', 'Smart features marked ✦ (read pasted listings, look up new leads, read deals you pursue, estimate rehab, draft the offer, stale nudges), a welcome tour, Learn, Connections, accent colours, search, keyboard shortcuts, undo and motion.'],
  ['0.1.0', '2026-11-25', 'First build of GPP Deals: leads and deals in one pipeline, every deal underwritten four ways with a max offer for each, address lookup, and ✦ Read this deal.'],
]
