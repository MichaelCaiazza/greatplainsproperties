# Data model

Source of truth: `src/model/schema.js`. Two things are stored: deals, and one settings record.

## Deal (`deals`)

| Field | Type | Notes |
|---|---|---|
| `id` | string | base-36 time + random |
| `address` | string | |
| `source` | string | one of `SOURCES` or empty |
| `stage` | string | see Stages |
| `stageHistory` | `[{ stage, at }]` | last 40 moves |
| `strategy` | `brrrr` · `hold` · `flip` · `wholesale` · null | the plan; decides the stages after contract |
| `asking` | number · null | |
| `inputs` | `{ key: number }` | numbers typed on this deal: `purchase, rehab, arv, rent, taxesMonthly, insuranceMonthly` and any assumption key (overrides your default for this deal only). Absent = use the next source |
| `actuals` | `{ purchase, rehab, rent, arv, salePrice, assignFee }` | what really happened; beats every estimate |
| `lookup` | object · null | `/api/lookup` result: `property`, `value`, `rent` (each with `estimate, low, high, comps`) |
| `facts` | `{ beds, baths, sqft, yearBuilt, condition }` · null | what a pasted listing said; `condition` is `light` · `medium` · `heavy`. The lookup's `property` wins where both have a number (`houseOf`) |
| `photos` | `[{ id, name, at, tags, readAt }]` | property photos; the images are in R2 at `<email>/<deal id>/<photo id>`. `tags` is what the vision model saw: `{ room, items: [{ item, condition, note }], concerns }`, items and conditions from the fixed vocabulary in `src/model/rehab.js` |
| `scope` | `{ item: { condition?, amount?, qty? } }` | your rehab scope changes on top of the photos (yours win) |
| `notes`, `killedReason` | string | |
| `flagged` | boolean | |
| `ai` | `{ text, at, model, sections: { take, risks[], verify[], next } }` · null | last ✦ Read this deal |
| `createdAt` | ISO string | |
| `updatedAt` | ms | stamped by the store on change, by the server on save |

Numbers are numbers (not strings); blank is `null` / absent.

## Stages

Shared: `lead` → `analyzing` → `offer` → `contract`. Then by strategy:
BRRRR `rehab, rented, refinanced, owned` · buy & hold `rehab, rented, owned` · flip `rehab, listed, sold` ·
wholesale `assigned`. `killed` is open from anywhere. `owned`, `sold`, `assigned` are done.
Moving into a stage only one road has (e.g. `listed`) sets the strategy.

Deals move by steps (`src/model/flow.js`): `stepsFor(deal, analysis)` gives the one next step (a verb and the fields
it asks for), `applyStep` returns the patch: the stage plus what became known. Fields the steps fill:
`offer { price, at, status: open|accepted|rejected }`, `contract { price, closeOn, closedOn }` (dates `YYYY-MM-DD`),
`listPrice`, `inputs.purchase` (the contract price) and `actuals` (purchase, rehab, rent, appraisal, sale, fee).
The dashboards read these through `src/model/insights.js`.

`workOrder { access, start, weeks, showBudget, notes }` holds the scope of work's job details; each `scope[item]` can
carry a `note` printed under that line.

## Settings (`settings`, id `main`)

`theme` (`system` · `light` · `dark`), `accent` (one of `ACCENTS`: `prairie, copper, sage, slate, ink`), `tourDone` (ISO · absent until
the tour is finished or skipped), `smart` (`autoLookup, listingReader, autoRead, staleNudge` booleans and `staleDays` 3–90),
`links` (`zillow, redfin, maps, streetview` booleans: which quick links show on a deal), `rehabCosts` (your changes to
the rehab cost table: `{ item: { refresh?, replace? }, addBath?, addBed? }`), `assumptions` (only the ones you changed; see `ASSUMPTIONS` for keys,
units and built-in defaults), `buyBox` (`maxPrice, maxRehab, minBeds, markets`).

## Server tables (`schema.sql`)

- `records(user_email, col, id, data, updated_at, deleted)`: deals and settings; deletes are tombstones.
- `server_kv(user_email, key, value, updated_at)`: `rentcast_key` (sealed), `rentcast_usage` (`{ month, calls }`),
  `cache:<address>` (lookups, 30 days). Never sent to the browser.

## Export file

`{ kind: 'gpp-deals-export', schemaVersion, exportedAt, deals, settings }`.
