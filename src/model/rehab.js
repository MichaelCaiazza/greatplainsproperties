// Rehab scope: from photo tags (or your own picks) to a line-item budget, priced from your cost table. Then comp
// advice: what's worth doing and what isn't, from the RentCast comps. Pure functions; the AI only tags photos
// (room, item, condition). Every dollar here comes from the cost table and the house's size, never from the AI.

// What a photo can be of. The AI must pick one of these.
export const ROOMS = ['kitchen', 'bathroom', 'bedroom', 'living', 'dining', 'basement', 'laundry', 'garage', 'exterior', 'roof', 'yard', 'mechanical', 'other']

// Conditions, worst last. good: leave it. refresh: clean up, paint, repair, swap fixtures. replace: new.
export const CONDITIONS = [['good', 'Good'], ['refresh', 'Refresh'], ['replace', 'Replace']]
const RANK = { good: 0, refresh: 1, replace: 2 }

// The cost table: what each item costs to refresh or replace, in Wichita-area dollars as a starting point. Units:
//   sqft   × the house's square footage      each  × how many (bathrooms)      flat  once for the house
// `cosmetic` items don't change what a rental earns; `system` items can't be judged well from photos.
export const COST_ITEMS = [
  { key: 'paint', label: 'Interior paint', unit: 'sqft', refresh: 1.75, replace: 3, cosmetic: true },
  { key: 'flooring', label: 'Flooring', unit: 'sqft', refresh: 1.5, replace: 4.5, cosmetic: true },
  { key: 'trim', label: 'Doors and trim', unit: 'sqft', refresh: 0.6, replace: 1.75, cosmetic: true },
  { key: 'lighting', label: 'Lighting and fixtures', unit: 'flat', refresh: 400, replace: 1500, cosmetic: true },
  { key: 'cabinets', label: 'Kitchen cabinets', unit: 'flat', refresh: 2500, replace: 9000, cosmetic: true },
  { key: 'counters', label: 'Kitchen counters', unit: 'flat', refresh: 600, replace: 3000, cosmetic: true },
  { key: 'appliances', label: 'Kitchen appliances', unit: 'flat', refresh: 300, replace: 3500 },
  { key: 'bath', label: 'Bathroom', unit: 'each', refresh: 2500, replace: 9000 },
  { key: 'windows', label: 'Windows', unit: 'sqft', refresh: 0.4, replace: 4.5 },
  { key: 'siding', label: 'Siding and exterior paint', unit: 'sqft', refresh: 2, replace: 6.5 },
  { key: 'roof', label: 'Roof', unit: 'sqft', refresh: 1.2, replace: 7, system: true },
  { key: 'hvac', label: 'Heating and air', unit: 'flat', refresh: 600, replace: 8500, system: true },
  { key: 'waterHeater', label: 'Water heater', unit: 'flat', refresh: 200, replace: 1700, system: true },
  { key: 'electrical', label: 'Electrical', unit: 'flat', refresh: 800, replace: 4500, system: true },
  { key: 'plumbing', label: 'Plumbing', unit: 'flat', refresh: 800, replace: 6000, system: true },
  { key: 'foundation', label: 'Foundation', unit: 'flat', refresh: 1500, replace: 12000, system: true },
  { key: 'garage', label: 'Garage', unit: 'flat', refresh: 500, replace: 4000, cosmetic: true },
  { key: 'yard', label: 'Yard and landscaping', unit: 'flat', refresh: 500, replace: 3000, cosmetic: true },
  { key: 'cleanout', label: 'Cleanout and debris', unit: 'flat', refresh: 500, replace: 2000 },
]
export const ITEM_KEYS = COST_ITEMS.map((x) => x.key)
// What adding a bathroom or a bedroom costs, for the comp advice. Also editable in the cost table.
export const ADDITIONS = [
  { key: 'addBath', label: 'Add a bathroom', cost: 15000 },
  { key: 'addBed', label: 'Add a bedroom', cost: 10000 },
]
// Never judged from photos alone: always on the walkthrough list.
export const VERIFY = ['Roof age and condition', 'Foundation and drainage', 'Electrical panel and wiring', 'Plumbing supply and drains', 'Sewer line (scope it)', 'Furnace and A/C age']

// Your cost table: defaults with your changes. overrides: { key: { refresh?, replace? } | number for additions }.
export function costTable(overrides = {}) {
  const items = COST_ITEMS.map((x) => {
    const o = overrides[x.key] || {}
    return { ...x, refresh: num(o.refresh, x.refresh), replace: num(o.replace, x.replace) }
  })
  const adds = Object.fromEntries(ADDITIONS.map((a) => [a.key, num(overrides[a.key], a.cost)]))
  return { items, adds }
}
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d)

// From the photos' tags to one condition per item: the worst seen. A bathroom counts once per photo of a bathroom
// with that problem, up to the house's number of baths.
export function fromPhotos(photos = []) {
  const seen = {}
  let bathPhotos = 0
  for (const p of photos) {
    const t = p?.tags
    if (!t || !Array.isArray(t.items)) continue
    let bathHere = false
    for (const it of t.items) {
      if (!ITEM_KEYS.includes(it.item) || !(it.condition in RANK)) continue
      const cur = seen[it.item]
      if (!cur || RANK[it.condition] > RANK[cur.condition]) seen[it.item] = { condition: it.condition, notes: [], photos: [] }
      if (seen[it.item].condition === it.condition) {
        if (!seen[it.item].photos.includes(p.id)) seen[it.item].photos.push(p.id)
        if (it.note && !seen[it.item].notes.includes(it.note)) seen[it.item].notes.push(it.note)
      }
      if (it.item === 'bath' && it.condition !== 'good') bathHere = true
    }
    if (bathHere) bathPhotos++
  }
  return { seen, bathPhotos }
}

// The scope: every item with a condition (from photos, or picked by you; yours wins), priced.
// picks: { key: { condition?, amount?, qty? } } — your changes on top of the photos.
export function buildScope({ photos = [], picks = {}, house = {}, costs = {}, contingencyPct = 10 }) {
  const { items } = costTable(costs)
  const { seen, bathPhotos } = fromPhotos(photos)
  const sqft = Number(house.sqft) || null
  const baths = Math.max(1, Math.ceil(Number(house.baths) || 1))
  const lines = []
  for (const x of items) {
    const pick = picks[x.key] || {}
    const condition = pick.condition || seen[x.key]?.condition || null
    if (!condition) continue
    const qty = x.unit === 'sqft' ? sqft : x.unit === 'each' ? num(pick.qty, Math.min(baths, Math.max(1, bathPhotos))) : 1
    const unitCost = condition === 'good' ? 0 : x[condition]
    const priced = qty != null ? Math.round(unitCost * qty) : null
    const amount = typeof pick.amount === 'number' ? pick.amount : priced
    lines.push({
      key: x.key, label: x.label, unit: x.unit, condition, qty, unitCost, amount, priced, overridden: typeof pick.amount === 'number',
      from: pick.condition ? 'you' : 'photos', notes: seen[x.key]?.notes || [], photos: seen[x.key]?.photos || [], cosmetic: !!x.cosmetic, system: !!x.system,
    })
  }
  const subtotal = lines.reduce((t, l) => t + (l.amount || 0), 0)
  const contingency = Math.round(subtotal * (Number(contingencyPct) || 0) / 100)
  const total = Math.ceil((subtotal + contingency) / 500) * 500
  const missingSize = lines.some((l) => l.unit === 'sqft' && l.qty == null)
  const concerns = [...new Set(photos.flatMap((p) => p?.tags?.concerns || []))].slice(0, 12)
  return { lines, subtotal, contingency, contingencyPct: Number(contingencyPct) || 0, total: lines.length ? total : 0, missingSize, concerns, verify: VERIFY }
}

// ---- Comp advice -----------------------------------------------------------------------------------------------------
const median = (xs) => { const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }
const ppsf = (c) => (c.price > 0 && c.sqft > 0 ? c.price / c.sqft : null)
const round500 = (n) => Math.round(n / 500) * 500

// → [{ kind: 'do' | 'skip' | 'warn' | 'info', title, why, cost?, lift? }], best first.
// comps: the lookup's sold comps ({ price, beds, baths, sqft }). strategy: the plan (or best strategy).
export function compAdvice({ comps = [], house = {}, scope, arv, strategy, costs = {} }) {
  const out = []
  const sqft = Number(house.sqft) || null
  const usable = comps.filter((c) => ppsf(c) != null)
  if (usable.length < 3) return [{ kind: 'info', title: 'Not enough comps to compare', why: `Comp advice needs at least 3 sold comps with a price and size; this lookup has ${usable.length}. Look the address up to get them.` }]
  const { adds, items } = costTable(costs)
  const cost = (k, cond) => items.find((x) => x.key === k)?.[cond] ?? 0
  const pp = usable.map(ppsf)
  const medPp = median(pp), topPp = Math.max(...pp)

  // Missing a bathroom or bedroom the comps have.
  const gap = (field, addKey, label) => {
    const mine = Number(house[field])
    if (!Number.isFinite(mine) || !sqft) return
    const typical = median(usable.map((c) => Number(c[field])))
    if (typical == null || typical <= mine) return
    const more = usable.filter((c) => Number(c[field]) > mine).map(ppsf)
    const same = usable.filter((c) => Number(c[field]) <= mine).map(ppsf)
    const c = adds[addKey]
    if (more.length >= 2 && same.length >= 2) {
      const lift = round500((median(more) - median(same)) * sqft)
      out.push(lift > c
        ? { kind: 'do', title: `${label}: comps have it`, why: `Most comps have ${typical} ${field === 'baths' ? 'baths' : 'bedrooms'}; this has ${mine}. Comps with more sold for about $${Math.round(median(more))}/sq ft against $${Math.round(median(same))} for the rest.`, cost: c, lift }
        : { kind: 'skip', title: `${label}: not paid back here`, why: `Comps with more ${field === 'baths' ? 'baths' : 'bedrooms'} don’t sell for enough more to cover it.`, cost: c, lift: Math.max(0, lift) })
    } else {
      out.push({ kind: 'info', title: `${label}?`, why: `Most comps have ${typical} ${field === 'baths' ? 'baths' : 'bedrooms'}; this has ${mine}. Too few comps on each side to put a number on it.`, cost: c })
    }
  }
  gap('baths', 'addBath', 'Add a bathroom')
  gap('beds', 'addBed', 'Add a bedroom')

  // The ARV against what the comps support.
  if (arv && sqft) {
    const myPp = arv / sqft
    if (myPp > topPp * 1.02) out.push({ kind: 'warn', title: 'ARV is above every comp', why: `$${Math.round(myPp)}/sq ft against a top comp of $${Math.round(topPp)}. No amount of rehab is likely to get there; budget to $${Math.round(medPp)}–${Math.round(topPp)}/sq ft.` })
    else if (myPp > medPp * 1.1 && strategy === 'flip') out.push({ kind: 'info', title: 'Selling at the top of the comps', why: `The ARV needs a top-of-street finish: $${Math.round(myPp)}/sq ft against a median of $${Math.round(medPp)}. Kitchen and baths have to show it.` })
  }

  const lines = scope?.lines || []
  const rental = strategy === 'brrrr' || strategy === 'hold'
  // Rentals: cosmetic replacements a tenant won't pay for.
  if (rental) {
    for (const l of lines.filter((x) => x.condition === 'replace' && x.cosmetic)) {
      const save = Math.round((cost(l.key, 'replace') - cost(l.key, 'refresh')) * (l.unit === 'sqft' ? sqft || 0 : 1))
      if (save >= 500) out.push({ kind: 'skip', title: `${l.label}: refresh, don’t replace`, why: 'Rent won’t rise for a nicer finish here; rental-grade and durable is enough.', cost: -save })
    }
  }
  // Flips: refreshes that leave the selling rooms behind the comps.
  if (strategy === 'flip' && arv && sqft && arv / sqft >= medPp) {
    for (const l of lines.filter((x) => x.condition === 'refresh' && ['cabinets', 'counters', 'bath'].includes(x.key))) {
      out.push({ kind: 'do', title: `${l.label}: replace for the sale`, why: 'You’re selling at or above the comps’ median, where buyers compare kitchens and baths first.', cost: Math.round((cost(l.key, 'replace') - cost(l.key, 'refresh')) * (l.qty || 1)) })
    }
  }
  // Anything over the comps' ceiling.
  if (sqft && lines.length && arv) {
    const total = scope.total
    const allIn = total / sqft
    if (rental && allIn > 45) out.push({ kind: 'warn', title: 'Heavy for a rental', why: `$${Math.round(allIn)}/sq ft of rehab. Rentals rarely earn that back in rent; check what’s cosmetic.` })
  }
  for (const l of lines.filter((x) => x.condition === 'good')) out.push({ kind: 'skip', title: `${l.label}: leave it`, why: 'Photos show it in good shape.' })
  const order = { warn: 0, do: 1, skip: 2, info: 3 }
  return out.sort((a, b) => order[a.kind] - order[b.kind] || (b.lift || 0) - (a.lift || 0))
}

// What the vision model is asked, for one photo. It answers in JSON with the vocabulary above.
export function photoPrompt() {
  return `You are inspecting one photo of a house a real estate investor may buy and renovate.
Answer ONLY with JSON, no other text:
{"room": one of ${JSON.stringify(ROOMS)},
 "items": [{"item": one of ${JSON.stringify(ITEM_KEYS)}, "condition": "good" | "refresh" | "replace", "note": "under 12 words"}],
 "concerns": ["anything risky you can see, under 12 words each"]}
Rules: list only items visible in this photo. "refresh" = clean, paint, repair or swap fixtures. "replace" = worn out, damaged or badly dated.
"bath" is the bathroom as a whole. Use "roof", "siding", "windows" for exterior photos. Water stains, cracks, mold, sagging, exposed wiring go in concerns. Do not guess costs.`
}

// Read the model's reply; anything outside the vocabulary is dropped.
export function parsePhotoTags(text) {
  const m = String(text || '').match(/\{[\s\S]*\}/)
  if (!m) return null
  let j
  try { j = JSON.parse(m[0]) } catch { return null }
  const room = ROOMS.includes(j.room) ? j.room : 'other'
  const items = (Array.isArray(j.items) ? j.items : [])
    .filter((x) => x && ITEM_KEYS.includes(x.item) && x.condition in RANK)
    .map((x) => ({ item: x.item, condition: x.condition, note: String(x.note || '').slice(0, 120) }))
    .slice(0, 12)
  const concerns = (Array.isArray(j.concerns) ? j.concerns : []).map((c) => String(c).slice(0, 120)).filter(Boolean).slice(0, 6)
  return { room, items, concerns }
}

// ---- Scope of work: what each line means to a contractor ----
// Where each item sits on the scope, and the work spelled out for a refresh and a replace.
export const AREAS = [
  ['site', 'Site and exterior'], ['envelope', 'Roof, siding and windows'], ['kitchen', 'Kitchen'], ['bath', 'Bathrooms'],
  ['interior', 'Interior finishes'], ['systems', 'Mechanical, electrical and plumbing'], ['structure', 'Structure'],
]
export const SPECS = {
  cleanout: { area: 'site', refresh: 'Remove debris and personal items; broom-clean throughout.', replace: 'Full cleanout of house, garage and yard, including large items; dumpster and haul-off included.' },
  yard: { area: 'site', refresh: 'Mow, trim, edge and clear beds; remove overgrowth from the house.', replace: 'Regrade and reseed or sod; new mulch beds; remove dead trees and shrubs.' },
  garage: { area: 'site', refresh: 'Clean out, patch and paint; tune up door and opener.', replace: 'New garage door and opener; repair framing and slab as needed.' },
  roof: { area: 'envelope', refresh: 'Repair leaks, replace damaged shingles and flashing; clean gutters.', replace: 'Tear off to deck, replace damaged decking, new underlayment, architectural shingles, drip edge, flashing and vents; new gutters as needed.' },
  siding: { area: 'envelope', refresh: 'Scrape, repair damaged boards, caulk, prime and paint exterior and trim.', replace: 'Remove and replace siding with wrap and trim; paint to match.' },
  windows: { area: 'envelope', refresh: 'Repair or reglaze broken panes; replace screens; free stuck sashes.', replace: 'Replace windows with vinyl double-pane units; trim and caulk inside and out.' },
  cabinets: { area: 'kitchen', refresh: 'Clean, repair, paint cabinet boxes and doors; new hinges and hardware.', replace: 'Remove and install new shaker-style cabinets per the existing layout; new hardware.' },
  counters: { area: 'kitchen', refresh: 'Repair or resurface existing counters; new backsplash caulk.', replace: 'New counters (quartz or granite level-3, owner to confirm) with undermount sink and tile backsplash.' },
  appliances: { area: 'kitchen', refresh: 'Clean and test existing appliances; replace failed parts.', replace: 'Supply and install new stainless range, refrigerator, dishwasher and microwave hood.' },
  bath: { area: 'bath', refresh: 'Reglaze or deep-clean tub and tile, new vanity top and faucet, toilet, mirror, lighting and accessories; recaulk.', replace: 'Gut to studs; new tub or shower with tile surround, vanity, toilet, fixtures, exhaust fan, tile floor and lighting.' },
  paint: { area: 'interior', refresh: 'Patch and paint walls throughout, one color; ceilings where stained.', replace: 'Repair drywall, prime and paint walls, ceilings, doors and trim throughout.' },
  flooring: { area: 'interior', refresh: 'Clean and repair existing floors; refinish hardwood where present.', replace: 'Remove existing floors; install LVP throughout living areas and carpet in bedrooms, with transitions and base shoe.' },
  trim: { area: 'interior', refresh: 'Repair and adjust doors; patch and paint trim; new knobs and stops.', replace: 'Replace interior doors, casing and baseboard; new hardware.' },
  lighting: { area: 'interior', refresh: 'Replace broken fixtures, outlets, switches and covers; bulbs throughout.', replace: 'New light fixtures, ceiling fans in bedrooms, and new outlets, switches and covers throughout.' },
  hvac: { area: 'systems', refresh: 'Service furnace and AC: clean, new filter, test and repair.', replace: 'Replace furnace and condenser with matched system; new thermostat; inspect ductwork.' },
  waterHeater: { area: 'systems', refresh: 'Flush, test and repair water heater; verify relief valve and venting.', replace: 'Replace water heater to code, with expansion tank and pan as required.' },
  electrical: { area: 'systems', refresh: 'Correct visible hazards; GFCI where required; smoke and CO detectors.', replace: 'Upgrade panel and service as needed; replace unsafe wiring; bring to code.' },
  plumbing: { area: 'systems', refresh: 'Repair leaks; replace shutoffs and supply lines; clear drains.', replace: 'Replace supply and drain lines as needed (PEX); new main shutoff; pressure test.' },
  foundation: { area: 'structure', refresh: 'Seal cracks, correct grading and downspouts away from the house.', replace: 'Structural repair per engineer’s recommendation (piering, wall bracing).' },
}
