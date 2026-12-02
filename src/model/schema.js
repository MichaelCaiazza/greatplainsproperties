// The shape of everything Great Plains Properties stores, and the one place records are cleaned up on the way in (load, import,
// every sync merge). A field a normalizer doesn't copy is dropped, so a new field must be added here.
import { parseNum } from './fmt.js'
import { ROOMS, ITEM_KEYS, ADDITIONS } from './rehab.js'

export const SCHEMA_VERSION = 1
export const COLLECTIONS = ['deals']

// ---- Strategies ------------------------------------------------------------------------------------------------
export const STRATEGIES = [
  { id: 'brrrr', label: 'BRRRR', long: 'Buy, rehab, rent, refinance' },
  { id: 'hold', label: 'Buy & hold', long: 'Finance it, rent it, keep it' },
  { id: 'flip', label: 'Flip', long: 'Rehab and sell' },
  { id: 'wholesale', label: 'Wholesale', long: 'Contract it and assign it' },
]
export const STRATEGY_IDS = STRATEGIES.map((s) => s.id)
export const strategyLabel = (id) => STRATEGIES.find((s) => s.id === id)?.label || ''

// ---- Stages ----------------------------------------------------------------------------------------------------
// Every deal starts the same way. After it's under contract, the road depends on the strategy you chose.
const S = (id, label, phase, extra = {}) => ({ id, label, phase, ...extra })
export const STAGE_DEFS = {
  lead: S('lead', 'Lead', 'Sourcing'),
  analyzing: S('analyzing', 'Analyzing', 'Sourcing'),
  offer: S('offer', 'Offer made', 'Acquiring'),
  contract: S('contract', 'Under contract', 'Acquiring'),
  rehab: S('rehab', 'Rehab', 'Executing'),
  rented: S('rented', 'Rented', 'Executing'),
  refinanced: S('refinanced', 'Refinanced', 'Executing'),
  listed: S('listed', 'Listed', 'Executing'),
  owned: S('owned', 'Owned', 'Done', { done: true }),
  sold: S('sold', 'Sold', 'Done', { done: true }),
  assigned: S('assigned', 'Assigned', 'Done', { done: true }),
  killed: S('killed', 'Killed', 'Done', { dead: true }),
}
export const STAGE_IDS = Object.keys(STAGE_DEFS)
const COMMON = ['lead', 'analyzing', 'offer', 'contract']
const ROADS = {
  brrrr: ['rehab', 'rented', 'refinanced', 'owned'],
  hold: ['rehab', 'rented', 'owned'],
  flip: ['rehab', 'listed', 'sold'],
  wholesale: ['assigned'],
}
// The stages a deal can move through, in order, given its strategy (none chosen yet: the shared start only).
export const stagesFor = (strategy) => [...COMMON, ...(ROADS[strategy] || [])]
export const stageLabel = (id) => STAGE_DEFS[id]?.label || id
export const isOpen = (d) => !STAGE_DEFS[d.stage]?.done && !STAGE_DEFS[d.stage]?.dead
export const isLead = (d) => d.stage === 'lead'
// Where a deal is on its road, 0..1, for the progress line on a card.
export function progressOf(d) {
  if (STAGE_DEFS[d.stage]?.done) return 1
  const road = stagesFor(d.strategy)
  const i = road.indexOf(d.stage)
  return i < 0 ? 0 : i / Math.max(1, road.length - 1)
}

// The number you learn for real at each stage, asked for when a deal moves into it.
export const ACTUALS = [
  { key: 'purchase', label: 'Purchase price', at: 'contract', vs: 'purchase' },
  { key: 'rehab', label: 'Rehab cost', at: 'rented', alt: ['listed', 'refinanced', 'owned'], vs: 'rehab' },
  { key: 'rent', label: 'Rent', at: 'rented', vs: 'rent' },
  { key: 'arv', label: 'Appraised value', at: 'refinanced', vs: 'arv' },
  { key: 'salePrice', label: 'Sale price', at: 'sold', vs: 'arv' },
  { key: 'assignFee', label: 'Assignment fee', at: 'assigned', vs: null },
]
export const actualsFor = (strategy) => ACTUALS.filter((a) => {
  if (a.key === 'arv') return strategy === 'brrrr'
  if (a.key === 'salePrice') return strategy === 'flip'
  if (a.key === 'assignFee') return strategy === 'wholesale'
  if (a.key === 'rent') return strategy === 'brrrr' || strategy === 'hold'
  if (a.key === 'rehab') return strategy !== 'wholesale'
  return true
})

export const SOURCES = ['MLS / agent', 'Wholesaler', 'Driving for dollars', 'Direct mail', 'FSBO', 'Auction', 'Probate', 'Pre-foreclosure', 'Referral', 'Other']

// ---- Assumptions -----------------------------------------------------------------------------------------------
// Everything the analysis needs beyond the four numbers you type for each deal. Set once in Settings; any deal can
// override any of them. `unit` drives the input box; `group` the section it sits in.
export const ASSUMPTIONS = [
  { key: 'closingBuyPct', label: 'Closing costs to buy', unit: '%', def: 2, group: 'Buying' },
  { key: 'downPct', label: 'Down payment', unit: '%', def: 100, group: 'Buying', tip: '100 means you pay cash. Anything less is a short-term (hard money or bridge) loan, interest only, until you refinance or sell.' },
  { key: 'shortRate', label: 'Short-term loan rate', unit: '%', def: 11, group: 'Buying' },
  { key: 'rehabMonths', label: 'Rehab length', unit: 'mo', def: 4, group: 'Buying' },
  { key: 'utilitiesMonthly', label: 'Utilities while vacant', unit: '$/mo', def: 200, group: 'Buying' },
  { key: 'taxRatePct', label: 'Property tax', unit: '%/yr', def: 1.4, group: 'Operating', tip: 'Of the after-repair value. A lookup with the county figure replaces it.' },
  { key: 'insBaseYr', label: 'Insurance base', unit: '$/yr', def: 950, group: 'Operating', tip: 'Insurance = this + the rate per $1,000 of dwelling coverage (the after-repair value). Defaults fit Kansas average premiums (MoneyGeek, Oct 2026): about $3,714 a year at $250k. Replace with a landlord policy quote.' },
  { key: 'insPer1k', label: 'Insurance per $1,000', unit: '$/yr', def: 11.1, group: 'Operating', tip: 'Per $1,000 of dwelling coverage a year, on top of the base. Kansas average: about $11.10.' },
  { key: 'vacancyPct', label: 'Vacancy', unit: '%', def: 6, group: 'Operating' },
  { key: 'maintPct', label: 'Maintenance', unit: '%', def: 6, group: 'Operating' },
  { key: 'capexPct', label: 'Capital reserves', unit: '%', def: 7, group: 'Operating' },
  { key: 'mgmtPct', label: 'Management', unit: '%', def: 8, group: 'Operating' },
  { key: 'refiLtv', label: 'Refinance LTV', unit: '%', def: 75, group: 'Long-term loan' },
  { key: 'loanRate', label: 'Interest rate', unit: '%', def: 7.25, group: 'Long-term loan' },
  { key: 'loanTerm', label: 'Loan term', unit: 'yr', def: 30, group: 'Long-term loan' },
  { key: 'refiClosingPct', label: 'Refinance closing costs', unit: '%', def: 2, group: 'Long-term loan', tip: 'Of the new loan.' },
  { key: 'holdDownPct', label: 'Down payment (hold)', unit: '%', def: 25, group: 'Long-term loan' },
  { key: 'sellingPct', label: 'Selling costs', unit: '%', def: 8, group: 'Selling' },
  { key: 'monthsToSell', label: 'Time to sell', unit: 'mo', def: 3, group: 'Selling' },
  { key: 'buyerPct', label: 'Investor buy price', unit: '% of ARV', def: 70, group: 'Selling', tip: 'For wholesale: what an investor will pay, as a share of ARV, before taking off the rehab.' },
  { key: 'rehabLight', label: 'Light rehab', unit: '$/sqft', def: 15, group: 'Rehab estimates', tip: 'Paint, floors, fixtures. Used by the rehab estimator.' },
  { key: 'rehabMedium', label: 'Medium rehab', unit: '$/sqft', def: 32, group: 'Rehab estimates', tip: 'Kitchen, baths, some systems.' },
  { key: 'rehabHeavy', label: 'Heavy rehab', unit: '$/sqft', def: 55, group: 'Rehab estimates', tip: 'Down to the studs, roof, mechanicals.' },
  { key: 'rehabContingency', label: 'Contingency', unit: '%', def: 10, group: 'Rehab estimates', tip: 'Added to every photo or line-item rehab scope for what you can’t see yet.' },
  { key: 'oldHousePct', label: 'Pre-1960 adjustment', unit: '% more', def: 15, group: 'Rehab estimates', tip: 'Added to any estimate for an older house: wiring, plumbing, sewer.' },
  { key: 'cashFlowTarget', label: 'Min. cash flow', unit: '$/mo', def: 200, group: 'Investment criteria' },
  { key: 'maxCashLeft', label: 'Max. cash left in (BRRRR)', unit: '$', def: 10000, group: 'Investment criteria' },
  { key: 'cocTarget', label: 'Min. cash-on-cash (hold)', unit: '%', def: 8, group: 'Investment criteria' },
  { key: 'flipProfitTarget', label: 'Min. flip profit', unit: '$', def: 25000, group: 'Investment criteria' },
  { key: 'assignFeeTarget', label: 'Min. assignment fee', unit: '$', def: 10000, group: 'Investment criteria' },
]
export const ASSUMPTION_KEYS = ASSUMPTIONS.map((a) => a.key)
export const DEFAULTS = Object.fromEntries(ASSUMPTIONS.map((a) => [a.key, a.def]))
export const assumption = (key) => ASSUMPTIONS.find((a) => a.key === key)

// The four numbers every deal has, plus the two the lookup usually fills.
export const DEAL_INPUTS = [
  { key: 'purchase', label: 'Purchase price', unit: '$', tip: 'Blank uses the asking price.' },
  { key: 'rehab', label: 'Rehab budget', unit: '$' },
  { key: 'arv', label: 'After-repair value', unit: '$', tip: 'Blank uses the lookup’s value estimate.' },
  { key: 'rent', label: 'Rent', unit: '$/mo', tip: 'All units together. Blank uses the lookup’s rent estimate.' },
  { key: 'taxesMonthly', label: 'Property taxes', unit: '$/mo', tip: 'Blank uses the county figure from the lookup, or your tax rate.' },
  { key: 'insuranceMonthly', label: 'Insurance', unit: '$/mo', tip: 'Blank uses your insurance rate.' },
]
export const INPUT_KEYS = [...DEAL_INPUTS.map((f) => f.key), ...ASSUMPTION_KEYS]

// ---- Records ---------------------------------------------------------------------------------------------------
export const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
const str = (v, max = 4000) => (typeof v === 'string' ? v.slice(0, max) : v == null ? '' : String(v).slice(0, max))
const numOrNull = (v) => parseNum(v)
const iso = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null)
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null)
function numbers(src, keys) {
  const out = {}
  const o = obj(src) || {}
  for (const k of keys) { const n = numOrNull(o[k]); if (n !== null) out[k] = n }
  return out
}

// What a pasted listing said about the house; the lookup's county record wins where both have a number.
function facts(f) {
  if (!obj(f)) return null
  const out = {}
  for (const k of ['beds', 'baths', 'sqft', 'yearBuilt']) { const n = numOrNull(f[k]); if (n != null && n > 0) out[k] = n }
  if (['light', 'medium', 'heavy'].includes(f.condition)) out.condition = f.condition
  return Object.keys(out).length ? out : null
}
// The house as best known: the lookup's record, then the listing.
export const houseOf = (d) => ({ ...(d.facts || {}), ...Object.fromEntries(Object.entries(d.lookup?.property || {}).filter(([, v]) => v != null)) })

// Photos on a deal: only what's needed to show and price them. The image itself lives in R2 (worker.js).
function photos(list) {
  if (!Array.isArray(list)) return []
  return list.filter((p) => p && typeof p.id === 'string' && /^[a-z0-9-]{4,40}$/.test(p.id)).slice(0, 60).map((p) => ({
    id: p.id, name: str(p.name, 120), at: iso(p.at) || new Date().toISOString(),
    tags: tagsOf(p.tags), readAt: iso(p.readAt),
  }))
}
function tagsOf(t) {
  if (!obj(t)) return null
  const room = ROOMS.includes(t.room) ? t.room : 'other'
  const items = (Array.isArray(t.items) ? t.items : []).filter((x) => x && ITEM_KEYS.includes(x.item) && ['good', 'refresh', 'replace'].includes(x.condition))
    .slice(0, 12).map((x) => ({ item: x.item, condition: x.condition, note: str(x.note, 120) }))
  const concerns = (Array.isArray(t.concerns) ? t.concerns : []).map((c) => str(c, 120)).filter(Boolean).slice(0, 6)
  return { room, items, concerns }
}
// The offer you made and the contract you signed (src/model/flow.js records them as the deal moves).
const day = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)
function offerOf(o) {
  if (!obj(o) || numOrNull(o.price) == null) return null
  return { price: numOrNull(o.price), at: day(o.at), status: ['open', 'accepted', 'rejected'].includes(o.status) ? o.status : 'open' }
}
function contractOf(c) {
  if (!obj(c)) return null
  return { price: numOrNull(c.price), closeOn: day(c.closeOn), closedOn: day(c.closedOn) }
}
function placeOf(p) {
  if (!obj(p)) return null
  const lat = numOrNull(p.lat), lng = numOrNull(p.lng)
  const ok = lat != null && lng != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
  const site = (v, host) => (typeof v === 'string' && new RegExp(`^https://www\\.${host}/`).test(v) ? v.slice(0, 500) : null)
  return { lat: ok ? lat : null, lng: ok ? lng : null, redfin: site(p.redfin, 'redfin\\.com'), realtor: site(p.realtor, 'realtor\\.com'), for: str(p.for, 300), checked: p.checked === true } // for: the address it was found for; checked: looked up for Realtor.com too
}
// A pasted folder link: https only, so nothing else can sneak into an href.
function linkOf(v) {
  if (typeof v !== 'string') return ''
  const t = v.trim()
  try { const u = new URL(t); return u.protocol === 'https:' ? u.href.slice(0, 1000) : '' } catch { return '' }
}
// The scope of work's details for contractors: how to get in, when to start, how long, whether to show your budget.
function workOrderOf(w) {
  const o = obj(w) || {}
  return { access: str(o.access, 200), start: typeof o.start === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.start) ? o.start : null, weeks: numOrNull(o.weeks), showBudget: o.showBudget === true, notes: str(o.notes, 600) }
}
// Your scope choices: per item a condition, an amount, or (bathrooms) a count, on top of what the photos said.
function picks(p) {
  if (!obj(p)) return {}
  const out = {}
  for (const k of ITEM_KEYS) {
    const v = obj(p[k]); if (!v) continue
    const o = {}
    if (['good', 'refresh', 'replace'].includes(v.condition)) o.condition = v.condition
    const a = numOrNull(v.amount); if (a != null && a >= 0) o.amount = a
    const q = numOrNull(v.qty); if (q != null && q >= 0 && q <= 20) o.qty = q
    if (typeof v.note === 'string' && v.note.trim()) o.note = v.note.slice(0, 300) // for the scope of work
    if (Object.keys(o).length) out[k] = o
  }
  return out
}

export function normalizeDeal(d = {}) {
  const now = new Date().toISOString()
  const strategy = STRATEGY_IDS.includes(d.strategy) ? d.strategy : null
  const stage = STAGE_IDS.includes(d.stage) ? d.stage : 'lead'
  const hist = Array.isArray(d.stageHistory) ? d.stageHistory.filter((h) => h && STAGE_IDS.includes(h.stage) && iso(h.at)).slice(-40) : []
  return {
    id: str(d.id) || uid(),
    address: str(d.address, 300).trim(),
    source: str(d.source, 60),
    stage,
    stageHistory: hist.length ? hist : [{ stage, at: iso(d.createdAt) || now }],
    strategy,
    asking: numOrNull(d.asking),
    inputs: numbers(d.inputs, INPUT_KEYS),
    actuals: numbers(d.actuals, ACTUALS.map((a) => a.key)),
    lookup: obj(d.lookup),
    facts: facts(d.facts),
    photos: photos(d.photos),
    offer: offerOf(d.offer),
    contract: contractOf(d.contract),
    listPrice: numOrNull(d.listPrice),
    scope: picks(d.scope),
    workOrder: workOrderOf(d.workOrder),
    driveUrl: linkOf(d.driveUrl), // this property's documents folder (Google Drive or any https link)
    place: placeOf(d.place), // where it is: coordinates for Street View, its Redfin page (worker/places.js)
    notes: str(d.notes, 20000),
    flagged: !!d.flagged,
    killedReason: str(d.killedReason, 300),
    ai: obj(d.ai) && typeof d.ai.text === 'string' ? { text: d.ai.text.slice(0, 8000), at: iso(d.ai.at), model: str(d.ai.model, 120), sections: obj(d.ai.sections) } : null,
    createdAt: iso(d.createdAt) || now,
    ...(d.updatedAt ? { updatedAt: Number(d.updatedAt) || 0 } : {}),
  }
}

export const THEMES = ['system', 'light', 'dark']
// Accent: the colour of the one filled button, the round +, the stage picker and the tour's highlights.
export const ACCENTS = [['prairie', 'Prairie', '#2F4F4F'], ['copper', 'Copper', '#B5661F'], ['sage', 'Sage', '#4F7A58'], ['slate', 'Slate', '#3E5368'], ['ink', 'Ink', '#1F2928']]
export const ACCENT_IDS = ACCENTS.map((a) => a[0])

// Smart features: [key, label, what it does, on by default]. Settings › Smart features switches each one. Every smart
// feature, AI or not, is marked ✦ wherever it shows (Signal's mark), so you always know the app did it for you.
export const SMART = [
  ['autoLookup', '✦ Automatic property lookup', 'Pulls value, rent and the property record when a lead is added. Uses 3 RentCast calls each.', false],
  ['listingReader', '✦ Listing import', 'Paste a listing into Add lead and the address, price and property details are filled in.', true],
  ['autoRead', '✦ Automatic deal review', 'Runs a deal review when a lead is advanced to the pipeline.', true],
  ['staleNudge', '✦ Stale deal alerts', 'Flags deals with no stage change in a set number of days and counts them on Pipeline.', true],
]
export const SMART_KEYS = SMART.map((f) => f[0])
export const LINKS = [['zillow', 'Zillow'], ['redfin', 'Redfin'], ['realtor', 'Realtor.com'], ['maps', 'Google Maps'], ['streetview', 'Street View']]
// Your changes to the rehab cost table: { item: { refresh?, replace? }, addBath?, addBed? }.
function costOverrides(c) {
  if (!obj(c)) return {}
  const out = {}
  for (const k of ITEM_KEYS) {
    const v = obj(c[k]); if (!v) continue
    const o = {}
    for (const f of ['refresh', 'replace']) { const n = numOrNull(v[f]); if (n != null && n >= 0) o[f] = n }
    if (Object.keys(o).length) out[k] = o
  }
  for (const a of ADDITIONS) { const n = numOrNull(c[a.key]); if (n != null && n >= 0) out[a.key] = n }
  return out
}

export function normalizeSettings(s = {}) {
  const o = obj(s) || {}
  const bb = obj(o.buyBox) || {}
  const sm = obj(o.smart) || {}, lk = obj(o.links) || {}
  return {
    theme: THEMES.includes(o.theme) ? o.theme : 'system',
    accent: ACCENT_IDS.includes(o.accent) ? o.accent : 'prairie',
    tourDone: iso(o.tourDone),
    smart: Object.fromEntries([...SMART.map(([k, , , def]) => [k, typeof sm[k] === 'boolean' ? sm[k] : def]), ['staleDays', Math.min(90, Math.max(3, numOrNull(sm.staleDays) ?? 14))]]),
    links: Object.fromEntries(LINKS.map(([k]) => [k, lk[k] !== false])),
    assumptions: numbers(o.assumptions, ASSUMPTION_KEYS),
    rehabCosts: costOverrides(o.rehabCosts),
    contact: Object.fromEntries(['name', 'company', 'phone', 'email'].map((k) => [k, str(obj(o.contact)?.[k], 120)])), // on reports and financing requests
    buyBox: {
      maxPrice: numOrNull(bb.maxPrice),
      maxRehab: numOrNull(bb.maxRehab),
      minBeds: numOrNull(bb.minBeds),
      markets: str(bb.markets, 400),
    },
    ...(o.updatedAt ? { updatedAt: Number(o.updatedAt) || 0 } : {}),
  }
}

export const emptyState = () => ({ deals: [], settings: normalizeSettings({}), meta: { schemaVersion: SCHEMA_VERSION } })
export function normalizeState(s = {}) {
  return {
    deals: (Array.isArray(s.deals) ? s.deals : []).map(normalizeDeal),
    settings: normalizeSettings(s.settings),
    meta: { schemaVersion: SCHEMA_VERSION, ...(obj(s.meta) || {}) },
  }
}

export function newDeal({ address, asking, source, inputs, facts, notes } = {}) {
  return normalizeDeal({ address, asking, source, inputs, facts, notes, stage: 'lead' })
}

// Move a deal to a stage, keeping the history. Choosing a stage past the shared start without a strategy is allowed
// (the stage itself says which road), and sets the strategy when only one road has that stage.
export function moveStage(d, stage, at = new Date().toISOString()) {
  if (!STAGE_IDS.includes(stage) || d.stage === stage) return d
  let strategy = d.strategy
  if (!strategy) {
    const roads = Object.entries(ROADS).filter(([, r]) => r.includes(stage)).map(([k]) => k)
    if (roads.length === 1) strategy = roads[0]
  }
  return { ...d, stage, strategy, stageHistory: [...d.stageHistory, { stage, at }].slice(-40) }
}
