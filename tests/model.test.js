import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, resolve, monthlyPI, RUN, maxOffer, buyBoxChecks } from '../src/model/analyze.js'
import { normalizeDeal, normalizeSettings, moveStage, stagesFor, DEFAULTS, progressOf } from '../src/model/schema.js'
import { parseNum, usd } from '../src/model/fmt.js'
import { stampChanges, diffState, mergeRemote, coalesce, serverNewer, localOnly } from '../src/model/sync.js'
import { parseRead, dealBrief } from '../src/model/ai.js'

const near = (a, b, tol = 0.5) => assert.ok(Math.abs(a - b) <= tol, `${a} not within ${tol} of ${b}`)
const deal = (o = {}) => normalizeDeal({ address: '123 Elm St, Wichita, KS', asking: 90000, inputs: { rehab: 30000, arv: 170000, rent: 1500 }, ...o })

test('fmt: numbers people type', () => {
  assert.equal(parseNum('125,000'), 125000)
  assert.equal(parseNum('$125k'), 125000)
  assert.equal(parseNum('1.2m'), 1200000)
  assert.equal(parseNum('7.25%'), 7.25)
  assert.equal(parseNum(''), null)
  assert.equal(parseNum('abc'), null)
  assert.equal(usd(-4200), '-$4,200')
  assert.equal(usd(125000, { k: true }), '$125k')
  assert.equal(usd(null), '—')
})

test('monthlyPI matches the standard amortization formula', () => {
  near(monthlyPI(100000, 6, 30), 599.55, 0.01)
  near(monthlyPI(120000, 0, 30), 333.33, 0.01)
  assert.equal(monthlyPI(0, 7, 30), 0)
})

test('BRRRR: the refinance returns your cash and stops there, capped by the lender\'s LTV', () => {
  // Cash purchase, holding = taxes + insurance + utilities.
  const p = { ...DEFAULTS, purchase: 90000, rehab: 30000, arv: 170000, rent: 1500, taxesMonthly: 150, insuranceMonthly: 85 }
  const holding = (150 + 85 + p.utilitiesMonthly) * p.rehabMonths
  const cashIn = 90000 + 1800 + 30000 + holding
  const noi = 1500 - 150 - 85 - 1500 * 0.27
  // The cash-back loan fits under 75% of ARV: borrow exactly that, nothing left in, payment on the smaller loan.
  const r = RUN.brrrr(p)
  const need = cashIn / 0.98
  near(r.n.refiLoan, need); near(r.n.cashLeft, 0); near(r.n.spare, 170000 * 0.75 - need)
  near(r.n.cashFlow, noi - monthlyPI(need, 7.25, 30))
  // A low appraisal caps the loan at 75% of ARV: cash stays in, and the payment is on the capped loan.
  const low = RUN.brrrr({ ...p, arv: 140000 })
  const cap = 140000 * 0.75
  near(low.n.refiLoan, cap); near(low.n.cashLeft, cashIn - (cap - cap * 0.02)); near(low.n.spare, 0)
  // More rehab means more to borrow back, so a lower cash flow; never a better one.
  assert.ok(RUN.brrrr({ ...p, rehab: 36000 }).n.cashFlow < r.n.cashFlow)
})
test('a short-term loan adds interest to holding and is paid off at the refinance', () => {
  const base = { ...DEFAULTS, purchase: 100000, rehab: 20000, arv: 180000, rent: 1600, taxesMonthly: 150, insuranceMonthly: 90 }
  const cash = RUN.brrrr(base)
  const loan = RUN.brrrr({ ...base, downPct: 10 })
  near(loan.n.holding - cash.n.holding, 90000 * 0.11 / 12 * base.rehabMonths)
  near(loan.n.refiLoan - cash.n.refiLoan, (90000 + (loan.n.cashIn - cash.n.cashIn)) / 0.98) // the refinance also pays off the short-term loan
  near(loan.n.cashLeft, 0)
})

test('max offer is the highest price that still passes, for every strategy', () => {
  const { p } = resolve(deal(), {})
  for (const id of ['brrrr', 'hold', 'flip', 'wholesale']) {
    const m = maxOffer(id, p)
    if (m.price == null) continue
    assert.equal(RUN[id]({ ...p, purchase: m.price }).pass, true, `${id} passes at its max offer`)
    assert.equal(RUN[id]({ ...p, purchase: m.price + 1000 }).pass, false, `${id} fails above it`)
  }
})

test('wholesale max offer is exact: buyers pay 70% of ARV less rehab, less your fee', () => {
  const { p } = resolve(deal(), {})
  assert.equal(maxOffer('wholesale', p).price, 79000)
})

test('BRRRR with rent too low has no max offer and says why', () => {
  const { p } = resolve(deal({ inputs: { rehab: 30000, arv: 170000, rent: 900 } }), {})
  const m = maxOffer('brrrr', p)
  assert.equal(m.price, null)
  assert.equal(m.blocker, 'Cash flow')
})

test('analyze: the best strategy is the one that can pay the most; verdicts follow the price', () => {
  const a = analyze(deal(), {})
  const offers = a.strategies.filter((s) => s.maxOffer != null).map((s) => s.maxOffer)
  assert.equal(a.strategies.find((s) => s.id === a.best).maxOffer, Math.max(...offers))
  const top = Math.max(...offers)
  assert.equal(analyze(deal({ asking: top }), {}).verdict, 'works')
  assert.equal(analyze(deal({ asking: top / 0.9 }), {}).verdict, 'negotiate')
  assert.equal(analyze(deal({ asking: top * 2 }), {}).verdict, 'no')
})

test('analyze works on a lead with no price: max offers, verdict incomplete', () => {
  const a = analyze(deal({ asking: null }), {})
  assert.equal(a.verdict, 'incomplete')
  assert.ok(a.strategies.some((s) => s.maxOffer > 0))
  assert.match(a.summary, /could pay up to/)
})

test('lookup fills ARV, rent and county taxes when the deal leaves them blank', () => {
  const d = normalizeDeal({ asking: 80000, inputs: { rehab: 10000 }, lookup: { value: { estimate: 150000, low: 140000, high: 160000 }, rent: { estimate: 1400 }, property: { propertyTaxes: 1800 } } })
  const r = resolve(d, {})
  assert.equal(r.p.arv, 150000); assert.equal(r.from.arv, 'lookup')
  assert.equal(r.p.rent, 1400)
  assert.equal(r.p.taxesMonthly, 150); assert.equal(r.from.taxesMonthly, 'lookup')
  assert.equal(r.from.purchase, 'asking')
})

test('a deal overrides your assumptions, which override the defaults', () => {
  const settings = normalizeSettings({ assumptions: { vacancyPct: 8, loanRate: 6.5 } })
  const r = resolve(deal({ inputs: { rehab: 1, arv: 1, rent: 1, loanRate: 8 } }), settings)
  assert.equal(r.p.vacancyPct, 8); assert.equal(r.from.vacancyPct, 'settings')
  assert.equal(r.p.loanRate, 8); assert.equal(r.from.loanRate, 'deal')
  assert.equal(r.p.maintPct, DEFAULTS.maintPct); assert.equal(r.from.maintPct, 'default')
})

test('missing numbers: strategies say what they need', () => {
  const a = analyze(normalizeDeal({ asking: 50000 }), {})
  assert.equal(a.verdict, 'incomplete')
  assert.deepEqual(a.strategies.find((s) => s.id === 'brrrr').missing, ['after-repair value', 'rent'])
  assert.deepEqual(a.strategies.find((s) => s.id === 'flip').missing, ['after-repair value'])
})

test('stress tests run on the chosen strategy, ending with everything at once', () => {
  const a = analyze(deal({ strategy: 'flip' }), {})
  assert.equal(a.focus, 'flip')
  assert.equal(a.stress.at(-1).label, 'All of them at once')
  assert.ok(a.stress.at(-1).value < a.strategies.find((s) => s.id === 'flip').at.n.profit)
})

test('warnings: no rehab, old house, shaky value', () => {
  const d = normalizeDeal({ asking: 90000, inputs: { arv: 170000, rent: 1500 }, lookup: { property: { yearBuilt: 1925 }, value: { estimate: 170000, low: 100000, high: 220000 } } })
  const w = analyze(d, {}).warnings.join(' ')
  assert.match(w, /No rehab budget/)
  assert.match(w, /Built 1925/)
  const d2 = normalizeDeal({ asking: 90000, inputs: { rehab: 5000, rent: 1500 }, lookup: { value: { estimate: 170000, low: 100000, high: 220000 } } })
  assert.match(analyze(d2, {}).warnings.join(' '), /Wide value range/)
})

test('buy box', () => {
  const d = deal()
  const { p } = resolve(d, {})
  const c = buyBoxChecks(d, p, { maxPrice: 80000, markets: 'wichita, derby' })
  assert.deepEqual(c.map((x) => x.ok), [false, true])
})

test('stages: the road depends on the strategy, and picking a strategy-only stage sets it', () => {
  assert.deepEqual(stagesFor('wholesale'), ['lead', 'analyzing', 'offer', 'contract', 'assigned'])
  assert.deepEqual(stagesFor(null), ['lead', 'analyzing', 'offer', 'contract'])
  const d = moveStage(deal(), 'listed', '2026-11-25T00:00:00.000Z')
  assert.equal(d.strategy, 'flip')
  assert.equal(d.stageHistory.at(-1).stage, 'listed')
  assert.equal(moveStage(deal(), 'rented').strategy, null) // BRRRR and buy & hold both rent: no guess
  assert.equal(progressOf(normalizeDeal({ stage: 'sold' })), 1)
})

test('normalizeDeal keeps only known fields and cleans numbers', () => {
  const d = normalizeDeal({ id: 'x', asking: '125,000', inputs: { arv: '$170k', junk: 5 }, stage: 'nope', evil: 1 })
  assert.equal(d.asking, 125000)
  assert.deepEqual(d.inputs, { arv: 170000 })
  assert.equal(d.stage, 'lead')
  assert.equal('evil' in d, false)
})

test('sync: stamp, diff, merge, coalesce', () => {
  const a = normalizeDeal({ id: 'a' }), b = normalizeDeal({ id: 'b' })
  const prev = { deals: [a, b], settings: normalizeSettings({}) }
  const next = { ...prev, deals: [{ ...a, notes: 'hi' }] }
  const stamped = stampChanges(prev, next, 99)
  assert.equal(stamped.deals[0].updatedAt, 99)
  const ops = diffState(prev, stamped)
  assert.deepEqual(ops.map((o) => `${o.op}:${o.id}`).sort(), ['del:b', 'put:a'])
  assert.equal(coalesce([{ col: 'deals', id: 'a', op: 'put' }], [{ col: 'deals', id: 'a', op: 'del' }]).length, 1)
  // newer server copy wins, unless a local change is queued
  const remote = { deals: [{ ...a, notes: 'server', updatedAt: 200 }], deleted: [], settings: {} }
  assert.equal(mergeRemote(stamped, remote).deals[0].notes, 'server')
  assert.equal(mergeRemote(stamped, remote, new Set(['deals|a'])).deals, undefined)
  const v = {}
  assert.equal(serverNewer(v, remote).size, 0)
  assert.equal(serverNewer(v, { deals: [{ id: 'a', updatedAt: 300 }] }).has('deals|a'), true)
  assert.equal(localOnly(stamped, { deals: [], deleted: [] }).length, 2) // the deal and settings
})

test('ai: the brief carries the engine numbers; replies parse with or without fences', () => {
  const d = deal()
  const brief = dealBrief(d, analyze(d, {}))
  assert.match(brief, /Max offer by strategy/)
  assert.match(brief, /- Flip: \$95,000/)
  const r = parseRead('Sure!\n```json\n{"take":"Solid.","risks":["Roof"],"verify":["Sewer scope"],"next":"Offer $85k"}\n```')
  assert.deepEqual(r, { take: 'Solid.', risks: ['Roof'], verify: ['Sewer scope'], next: 'Offer $85k' })
  assert.equal(parseRead('just words').take, 'just words')
})

test('actuals beat estimates once they happen', () => {
  const d = deal({ actuals: { purchase: 85000, rent: 1650 } })
  const r = resolve(d, {})
  assert.equal(r.p.purchase, 85000); assert.equal(r.from.purchase, 'actual')
  assert.equal(r.p.rent, 1650)
  assert.equal(r.p.arv, 170000); assert.equal(r.from.arv, 'deal')
})

test('a closed deal reads as how it turned out', () => {
  const a = analyze(deal({ stage: 'owned', strategy: 'hold', actuals: { purchase: 85000 } }), {})
  assert.match(a.summary, /^As it turned out: /)
})

import { rehabEstimate, isStale, readListing, parseListingReply, offerDraft, LINK_URL } from '../src/model/smart.js'

test('smart: rehab estimate from size, level and age', () => {
  assert.deepEqual(rehabEstimate({ sqft: 1200, yearBuilt: 1975 }, 'medium'), { amount: 38500, basis: '1,200 sq ft × $32' })
  assert.equal(rehabEstimate({ sqft: 1000, yearBuilt: 1940 }, 'light').amount, 17500) // 15,000 + 15%, up to $500
  assert.equal(rehabEstimate({}, 'heavy'), null)
})

test('smart: stale means a working deal that has not moved', () => {
  const now = Date.parse('2026-11-27T12:00:00Z')
  const at = (days) => new Date(now - days * 86400_000).toISOString()
  assert.equal(isStale(normalizeDeal({ stage: 'offer', stageHistory: [{ stage: 'offer', at: at(20) }] }), 14, now), true)
  assert.equal(isStale(normalizeDeal({ stage: 'offer', stageHistory: [{ stage: 'offer', at: at(3) }] }), 14, now), false)
  assert.equal(isStale(normalizeDeal({ stage: 'lead', stageHistory: [{ stage: 'lead', at: at(60) }] }), 14, now), false)
  assert.equal(isStale(normalizeDeal({ stage: 'owned', stageHistory: [{ stage: 'owned', at: at(60) }] }), 14, now), false)
})

test('smart: reads a pasted listing without AI', () => {
  const r = readListing('Investor special! 1427 N Sample Ave, Wichita, KS 67203\n$79,000 · 3 bd · 1 ba · 1,150 sqft · Built in 1956. Needs work, sold as-is.')
  assert.deepEqual(r, { address: '1427 N Sample Ave, Wichita, KS 67203', asking: 79000, beds: 3, baths: 1, sqft: 1150, yearBuilt: 1956, condition: 'medium' })
  assert.deepEqual(readListing('nothing useful here'), {})
})

test('smart: AI listing reply is checked before use', () => {
  assert.deepEqual(parseListingReply('```json\n{"address":"12 Oak St, Derby, KS","asking":"95,000","beds":2,"condition":"heavy","sqft":null}\n```'), { address: '12 Oak St, Derby, KS', asking: 95000, beds: 2, condition: 'heavy' })
  assert.deepEqual(parseListingReply('{"address":"somewhere nice"}'), {})
  assert.deepEqual(parseListingReply('no json'), {})
})

test('smart: the offer draft uses the plan’s max offer', () => {
  const d = deal({ strategy: 'flip' })
  const a = analyze(d, {})
  const text = offerDraft(d, a)
  assert.match(text, /^Subject: Offer on 123 Elm St/)
  assert.ok(text.includes(usd(a.strategies.find((s) => s.id === 'flip').maxOffer)))
  assert.match(LINK_URL.maps('1 Main St, Wichita'), /query=1%20Main%20St%2C%20Wichita/)
})

test('settings: smart switches and accent normalize with defaults', () => {
  const s = normalizeSettings({ accent: 'neon', smart: { autoLookup: true, staleDays: 1 } })
  assert.equal(s.accent, 'prairie')
  assert.equal(s.smart.autoLookup, true)
  assert.equal(s.smart.autoRead, true)
  assert.equal(s.smart.staleDays, 3)
  assert.equal(s.links.zillow, true)
})

test('listing facts are kept on a deal, and the lookup record wins', async () => {
  const { normalizeDeal, houseOf } = await import('../src/model/schema.js')
  const d = normalizeDeal({ address: '1 A St', facts: { beds: 3, sqft: '1,240', condition: 'medium', junk: 9 } })
  assert.deepEqual(d.facts, { beds: 3, sqft: 1240, condition: 'medium' })
  assert.equal(normalizeDeal({ facts: { condition: 'gutted' } }).facts, null)
  assert.equal(houseOf({ ...d, lookup: { property: { sqft: 1300, beds: null } } }).sqft, 1300)
  assert.equal(houseOf({ ...d, lookup: { property: { sqft: 1300, beds: null } } }).beds, 3)
})

test('a deal exports as CSV with every strategy and the numbers behind it', async () => {
  const { dealCsv, cell, csvName } = await import('../src/model/csv.js')
  const d = normalizeDeal({ address: '12 Oak St, Wichita, KS', asking: 90000, inputs: { arv: 170000, rent: 1400, rehab: 30000 }, notes: 'Seller said "soon", motivated' })
  const csv = dealCsv(d, analyze(d, normalizeSettings({})), normalizeSettings({}), new Date('2026-11-27T12:00:00Z'))
  const lines = csv.replace(/^﻿/, '').trim().split('\r\n')
  assert.equal(lines[0], 'Section,Item,Value,Unit,Note')
  for (const s of ['Strategy: BRRRR', 'Strategy: Buy & hold', 'Strategy: Flip', 'Strategy: Wholesale']) assert.ok(lines.some((l) => l.startsWith(s + ',Max offer,')), s)
  assert.ok(lines.includes('Numbers,After-repair value,170000,USD,Typed on this deal'))
  assert.ok(lines.includes('Numbers,Purchase price,90000,USD,Asking price'))
  assert.ok(csv.includes('"Seller said ""soon"", motivated"'))
  assert.equal(cell('=SUM(A1)'), `"'=SUM(A1)"`)
  assert.equal(cell(-500), '-500')
  assert.equal(csvName(d), '12-oak-st-analysis.csv')
})

test('owned properties export as a portfolio CSV with totals', async () => {
  const { portfolioCsv, ownedRows } = await import('../src/model/csv.js')
  const s = normalizeSettings({})
  const mk = (id, strategy, extra) => { const d = normalizeDeal({ id, address: `${id} Main St, Wichita, KS`, strategy, stage: 'owned', inputs: { arv: 160000, rent: 1500, rehab: 25000 }, asking: 85000, stageHistory: [{ stage: 'contract', at: '2026-03-01T00:00:00Z' }, { stage: 'owned', at: '2026-08-01T00:00:00Z' }], ...extra }); return { d, a: analyze(d, s) } }
  const items = [mk('1', 'brrrr', { actuals: { rent: 1600 } }), mk('2', 'hold')]
  const rows = ownedRows(items)
  assert.equal(rows[0].rent, 1600)
  assert.match(rows[0].basis, /rent actual/)
  assert.equal(rows[0].equity, 160000 - rows[0].loan)
  const lines = portfolioCsv(items, new Date('2026-11-27T12:00:00Z')).replace(/^﻿/, '').trim().split('\r\n')
  assert.equal(lines.length, 4)
  assert.ok(lines[0].startsWith('Address,Strategy,Under contract,Owned since,Purchase price'))
  assert.ok(lines[3].startsWith('Total (2 properties),,,As of 2026-11-27,170000,50000,220000,320000'))
})

test('the version and the newest changelog entry agree, and the changelog runs newest first', async () => {
  const { VERSION, CHANGELOG } = await import('../src/model/version.js')
  assert.equal(CHANGELOG[0][0], VERSION)
  const n = (v) => v.split('.').reduce((t, x) => t * 1000 + Number(x), 0)
  for (let i = 1; i < CHANGELOG.length; i++) assert.ok(n(CHANGELOG[i - 1][0]) > n(CHANGELOG[i][0]), CHANGELOG[i][0])
})

// ---- Rehab scope and comp advice ----
import { buildScope, compAdvice, parsePhotoTags, fromPhotos, costTable } from '../src/model/rehab.js'
const tagged = (id, room, items, concerns = []) => ({ id, tags: { room, items: items.map(([item, condition, note = '']) => ({ item, condition, note })), concerns } })

test('photo tags become a priced line-item scope: worst condition wins, your picks win over photos', () => {
  const photos = [
    tagged('p1', 'kitchen', [['cabinets', 'refresh', 'worn doors'], ['counters', 'replace', 'laminate burned'], ['flooring', 'refresh']]),
    tagged('p2', 'kitchen', [['cabinets', 'replace', 'water damage under sink']], ['Water stain under sink']),
    tagged('p3', 'bathroom', [['bath', 'replace', 'cracked tub']]),
    tagged('p4', 'bathroom', [['bath', 'replace']]),
    tagged('p5', 'exterior', [['roof', 'good']]),
  ]
  const house = { sqft: 1200, baths: 1 }
  const s = buildScope({ photos, house, contingencyPct: 10 })
  const line = (k) => s.lines.find((l) => l.key === k)
  assert.equal(line('cabinets').condition, 'replace')
  assert.deepEqual(line('cabinets').photos, ['p2'])
  assert.equal(line('cabinets').amount, 9000)
  assert.equal(line('flooring').amount, Math.round(1.5 * 1200))
  assert.equal(line('bath').qty, 1, 'capped at the house’s bathroom count')
  assert.equal(line('roof').amount, 0)
  assert.deepEqual(s.concerns, ['Water stain under sink'])
  assert.equal(s.contingency, Math.round(s.subtotal * 0.1))
  assert.equal(s.total % 500, 0)
  assert.ok(s.total >= s.subtotal + s.contingency)
  // Your picks: a condition and an amount override the photos; an item with no photo can be added.
  const mine = buildScope({ photos, house, picks: { cabinets: { condition: 'refresh' }, counters: { amount: 2200 }, hvac: { condition: 'replace' } }, contingencyPct: 0 })
  assert.equal(mine.lines.find((l) => l.key === 'cabinets').amount, 2500)
  assert.equal(mine.lines.find((l) => l.key === 'counters').amount, 2200)
  assert.equal(mine.lines.find((l) => l.key === 'hvac').from, 'you')
  // Your cost table changes the prices.
  assert.equal(buildScope({ photos, house, costs: { cabinets: { replace: 12000 } } }).lines.find((l) => l.key === 'cabinets').amount, 12000)
  // No size: per-sq-ft lines can't be priced, and it says so.
  assert.equal(buildScope({ photos, house: {} }).missingSize, true)
  assert.equal(fromPhotos(photos).bathPhotos, 2)
  assert.equal(costTable({ addBath: 20000 }).adds.addBath, 20000)
})

test('the model’s photo reply is read strictly: unknown rooms, items and conditions are dropped', () => {
  const t = parsePhotoTags('Sure! {"room":"kitchen","items":[{"item":"cabinets","condition":"replace","note":"old"},{"item":"spaceship","condition":"replace"},{"item":"paint","condition":"awful"}],"concerns":["mold near window"]}')
  assert.equal(t.room, 'kitchen')
  assert.deepEqual(t.items.map((x) => x.item), ['cabinets'])
  assert.deepEqual(t.concerns, ['mold near window'])
  assert.equal(parsePhotoTags('no json here'), null)
  assert.equal(parsePhotoTags('{"room":"attic"}').room, 'other')
})

test('comp advice: a missing bath the comps pay for, rental-grade over cosmetic replacement, an ARV above every comp', () => {
  const comps = [
    { price: 150000, beds: 3, baths: 2, sqft: 1200 }, { price: 156000, beds: 3, baths: 2, sqft: 1200 },
    { price: 120000, beds: 3, baths: 1, sqft: 1200 }, { price: 118000, beds: 3, baths: 1, sqft: 1200 },
    { price: 152000, beds: 3, baths: 2, sqft: 1250 },
  ]
  const house = { sqft: 1200, beds: 3, baths: 1 }
  const scope = buildScope({ photos: [tagged('a', 'kitchen', [['cabinets', 'replace'], ['paint', 'good']])], house })
  const adv = compAdvice({ comps, house, scope, arv: 140000, strategy: 'hold' })
  const bath = adv.find((a) => a.title.startsWith('Add a bathroom'))
  assert.equal(bath.kind, 'do')
  assert.ok(bath.lift > 15000)
  assert.ok(adv.some((a) => a.kind === 'skip' && a.title.startsWith('Kitchen cabinets: refresh')))
  assert.ok(adv.some((a) => a.kind === 'skip' && a.title.startsWith('Interior paint: leave it')))
  assert.equal(compAdvice({ comps, house, scope, arv: 200000, strategy: 'flip' })[0].kind, 'warn')
  assert.equal(compAdvice({ comps: comps.slice(0, 2), house, scope, arv: 140000 })[0].kind, 'info')
})

// ---- Stage flow ----
import { stepsFor, applyStep, jumpTo, road, dealStatusLine } from '../src/model/flow.js'
test('the stage flow: one verb per stage, each step records what became known', () => {
  const now = Date.parse('2026-12-01T15:00:00Z')
  const s = normalizeSettings({})
  let d = normalizeDeal({ address: '9 Elm St', asking: 90000, inputs: { arv: 170000, rent: 1450, rehab: 30000 } })
  const step = (id, values) => {
    const a = analyze(d, s)
    const st = stepsFor(d, a, now)
    const pick = [st.primary, ...st.secondary].find((x) => x?.id === id)
    assert.ok(pick, `${id} offered at ${d.stage}`)
    d = { ...d, ...applyStep(d, pick, values, now) }
    return pick
  }
  assert.deepEqual(road(d).slice(-1), ['…'])
  assert.equal(step('analyze').verb, 'Advance to Analyzing'); assert.equal(d.stage, 'analyzing')
  const off = step('offer', {})
  assert.equal(off.fields[0].def % 500, 0, 'offer defaults to the max offer, rounded')
  assert.equal(d.offer.price, off.fields[0].def); assert.equal(d.stage, 'offer')
  step('revise', { offerPrice: 80000 }); assert.equal(d.offer.price, 80000); assert.equal(d.stage, 'offer')
  assert.match(dealStatusLine(d, now), /Offer \$80,000, 11% under asking/)
  step('accept', { contractPrice: 78000, closeOn: '2026-12-20', strategy: 'brrrr' })
  assert.equal(d.stage, 'contract'); assert.equal(d.strategy, 'brrrr'); assert.equal(d.inputs.purchase, 78000); assert.equal(d.offer.status, 'accepted')
  assert.match(dealStatusLine(d, now), /Closing Dec 20 · in 19 days/)
  assert.ok(!road(d).includes('…'))
  step('close', {}); assert.equal(d.stage, 'rehab'); assert.equal(d.actuals.purchase, 78000); assert.equal(d.contract.closedOn, '2026-12-01')
  step('rent', { rentActual: 1500, rehabCost: 33000 }); assert.equal(d.actuals.rent, 1500); assert.equal(d.actuals.rehab, 33000)
  step('refi', { appraisal: 175000 }); assert.equal(d.actuals.arv, 175000)
  step('own'); assert.equal(d.stage, 'owned')
  assert.equal(stepsFor(d, analyze(d, s), now).primary, null)
  assert.deepEqual(d.stageHistory.map((h) => h.stage), ['lead', 'analyzing', 'offer', 'offer', 'contract', 'rehab', 'rented', 'refinanced', 'owned'].filter((x, i, arr) => !(x === 'offer' && arr[i - 1] === 'offer')))
  // Rejected goes back to Analyzing and keeps the offer; back a stage; jumping; flips and wholesale take their own road.
  let r = normalizeDeal({ address: '1 A', stage: 'offer', offer: { price: 70000, at: '2026-11-30' } })
  r = { ...r, ...applyStep(r, stepsFor(r, analyze(r, s), now).secondary.find((x) => x.id === 'rejected'), {}, now) }
  assert.equal(r.stage, 'analyzing'); assert.equal(r.offer.status, 'rejected')
  assert.equal(stepsFor(r, analyze(r, s), now).back.to, 'lead')
  assert.equal(jumpTo(r, 'contract', now).stage, 'contract')
  const f = normalizeDeal({ address: '2 B', stage: 'rehab', strategy: 'flip' })
  assert.equal(stepsFor(f, analyze(f, s), now).primary.verb, 'List for sale')
  const w = normalizeDeal({ address: '3 C', stage: 'contract', strategy: 'wholesale' })
  assert.equal(stepsFor(w, analyze(w, s), now).primary.verb, 'Assign contract')
  const k = normalizeDeal({ address: '4 D', stage: 'killed', killedReason: 'no' })
  const back = { ...k, ...applyStep(k, stepsFor(k, analyze(k, s), now).primary, {}, now) }
  assert.equal(back.stage, 'lead'); assert.equal(back.killedReason, '')
})

// ---- Dashboards ----
import { leadInsights, pipelineInsights } from '../src/model/insights.js'
test('dashboard numbers: intake by week, sources, best room, funnel, win rate, stage time, closings', () => {
  const now = Date.parse('2026-12-02T15:00:00')
  const s = normalizeSettings({})
  const ago = (days) => new Date(now - days * 864e5).toISOString()
  const mk = (o) => normalizeDeal({ inputs: { arv: 170000, rent: 1450, rehab: 30000 }, ...o })
  const leads = [
    mk({ address: 'A', asking: 60000, source: 'Driving for dollars', createdAt: ago(1) }),
    mk({ address: 'B', asking: 200000, source: 'MLS', createdAt: ago(2) }),
    mk({ address: 'C', source: 'MLS', createdAt: ago(20) }),
  ].map((d) => ({ d, a: analyze(d, s) }))
  const li = leadInsights(leads, now)
  assert.equal(li.intake.length, 8)
  assert.equal(li.intake[7].count, 2, 'this week (Mon–) has two')
  assert.equal(li.sources[0].source, 'MLS'); assert.equal(li.sources[0].count, 2)
  assert.equal(li.best.length, 1); assert.equal(li.best[0].d.address, 'A'); assert.ok(li.best[0].room > 0)
  assert.equal(li.qualifiedRate, 0.5)

  const h = (...st) => st.map(([stage, days]) => ({ stage, at: ago(days) }))
  const deals = [
    normalizeDeal({ address: 'W', createdAt: ago(40), stage: 'contract', stageHistory: h(['lead', 40], ['analyzing', 30], ['offer', 20], ['contract', 10]), contract: { price: 80000, closeOn: '2026-12-09' } }),
    normalizeDeal({ address: 'L', createdAt: ago(30), stage: 'analyzing', stageHistory: h(['lead', 30], ['analyzing', 25], ['offer', 15], ['analyzing', 5]), offer: { price: 70000, at: '2026-11-17', status: 'rejected' } }),
    normalizeDeal({ address: 'O', createdAt: ago(9), stage: 'offer', stageHistory: h(['lead', 9], ['analyzing', 8], ['offer', 3]), offer: { price: 65000, at: '2026-11-29' } }),
    normalizeDeal({ address: 'X', createdAt: ago(5), stageHistory: h(['lead', 5]) }),
  ]
  const pi = pipelineInsights(deals, now)
  assert.deepEqual(pi.funnel.map((f) => f.count), [4, 3, 3, 1, 0])
  assert.equal(pi.funnel[3].rate, 1 / 3)
  assert.equal(pi.won, 1); assert.equal(pi.lost, 1); assert.equal(pi.winRate, 0.5)
  assert.equal(Math.round(pi.daysToContract), 30)
  assert.equal(pi.closings[0].days, 7)
  assert.equal(pi.offersOut[0].d.address, 'O'); assert.equal(pi.offersOut[0].days, 3)
  assert.equal(pi.bottleneck.id, 'contract', 'still under contract after 10 days')
})

// ---- Fast capture ----
import { spokenLead, parseScanReply, wordsToNumbers } from '../src/model/capture.js'
test('a spoken lead fills the add bar; a scanned list parses safely', () => {
  assert.deepEqual(spokenLead('1427 North Sample Avenue Wichita, asking seventy nine thousand. Needs a roof, saw it driving for dollars.'),
    { address: '1427 N Sample Ave, Wichita, KS', asking: 79000, source: 'Driving for dollars', notes: 'Needs a roof, saw it driving for dollars' })
  const b = spokenLead('Okay, 3315 East Placeholder Street in Wichita, the owner wants a hundred and five thousand, vacant, boarded windows.')
  assert.equal(b.address, '3315 E Placeholder St, Wichita, KS'); assert.equal(b.asking, 105000); assert.equal(b.notes, 'Vacant, boarded windows')
  assert.equal(spokenLead('622 S Sample St Andover 79k wholesaler deal').source, 'Wholesaler')
  assert.deepEqual(spokenLead(''), {})
  assert.equal(wordsToNumbers('asking 1.2 million'), 'asking $1,200,000')
  assert.deepEqual(parseScanReply('nope'), [])
  const got = parseScanReply('{"properties":[{"address":"12 Elm St, Derby KS","asking":"85k","sqft":"1,100"},{"address":"12 Elm St, Derby KS"},{"address":"Call today"}],}')
  assert.equal(got.length, 1); assert.equal(got[0].asking, 85000); assert.equal(got[0].sqft, 1100)
})

// ---- Deal report ----
import { reportData } from '../src/model/report.js'
test('the deal report covers only the selected strategy; no max offers, other strategies or notes', () => {
  const s = normalizeSettings({})
  const d = normalizeDeal({ address: '1427 N Sample Ave, Wichita, KS 67203', asking: 79000, strategy: 'flip', stage: 'contract', notes: 'Seller is desperate',
    facts: { beds: 3, baths: 1.5, sqft: 1210, yearBuilt: 1956 }, inputs: { arv: 170000, rent: 1450, rehab: 30000 },
    lookup: { value: { estimate: 170000, low: 150000, high: 190000, comps: [{ address: '1418 N Sample Ave, Wichita, KS', price: 176000, beds: 3, baths: 1.5, sqft: 1210, distance: 0.31, date: '2026-09-18' }] },
      rent: { estimate: 1450, low: 1300, high: 1600, comps: [{ address: '1440 N Sample Ave, Wichita, KS', price: 1500, beds: 3, baths: 1, sqft: 1180, distance: 0.22 }] } } })
  const a = analyze(d, s)
  const r = reportData(d, a, { now: new Date('2026-12-01T12:00:00') })
  assert.equal(r.strategy.id, 'flip'); assert.equal(r.street, '1427 N Sample Ave'); assert.equal(r.place, 'Wichita, KS 67203')
  assert.deepEqual(r.facts, ['3 bed', '1.5 bath', '1,210 sq ft', 'Built 1956'])
  assert.deepEqual(r.figures.map((f) => f.label), ['Purchase price', 'Rehab budget', 'After-repair value'])
  assert.equal(r.result.label, 'Projected profit'); assert.ok(r.metrics.some((m) => m.label === 'Profit'))
  assert.ok(r.stress.length > 1, 'the flip stress test')
  assert.equal(r.comps.kind, 'sale'); assert.equal(r.comps.list[0].perSqft, 145)
  assert.equal(r.fileName, '1427-n-sample-ave-flip-summary')
  const text = JSON.stringify(r)
  assert.ok(!/desperate|BRRRR|Wholesale|maxOffer|[Mm]ax offer/.test(text), 'nothing about other strategies, max offers or notes')
  // Buy & hold: rent, cash flow and rental comps instead.
  const h = { ...d, strategy: 'hold' }
  const rh = reportData(h, analyze(h, s))
  assert.deepEqual(rh.figures.map((f) => f.label), ['Purchase price', 'Rehab budget', 'Market rent'])
  assert.equal(rh.result.label, 'Monthly cash flow'); assert.equal(rh.comps.kind, 'rent'); assert.equal(rh.comps.list[0].price, 1500)
})

// ---- Financing request ----
import { defaultRequests, financingData } from '../src/model/financing.js'
test('the financing request asks for the right loan for the plan, with LTC, LTV and DSCR', () => {
  const s = normalizeSettings({})
  const d = normalizeDeal({ address: '1427 N Sample Ave, Wichita, KS 67203', asking: 58000, facts: { beds: 3, baths: 1, sqft: 2054, yearBuilt: 1904 }, inputs: { rehab: 35500, arv: 253000, rent: 1500 } })
  const a = analyze(d, s)
  // Flip: 90% of price + all the rehab, capped at 70% of ARV → 52,200 + 35,500 = 87,700 → 87,500 rounded
  assert.deepEqual(defaultRequests(d, a, 'flip'), [{ type: 'flip', amount: 87500 }])
  const f = financingData(d, a, { strategy: 'flip', contact: { name: 'M. C.', phone: '555' } })
  const row = (l, k) => l.rows.find(([x]) => x === k)[1]
  near(row(f.loans[0], 'Loan-to-cost'), (87500 / 93500) * 100, 0.01)
  near(row(f.loans[0], 'Loan-to-ARV'), (87500 / 253000) * 100, 0.01)
  assert.equal(row(f.loans[0], 'Toward rehab (draws)'), 35500)
  assert.equal(f.borrower.company, 'Great Plains Properties LLC'); assert.equal(f.fileName, '1427-n-sample-ave-financing-request')
  assert.equal(f.deal.find((x) => x.label === 'Total project cost').value, 58000 + 1160 + 35500)
  // BRRRR: a bridge loan, then the DSCR refinance the engine sized (rounded to $500)
  const b = defaultRequests(d, a, 'brrrr')
  assert.deepEqual(b.map((x) => x.type), ['bridge', 'dscr-refi'])
  assert.equal(b[1].amount, Math.round(a.strategies.find((x) => x.id === 'brrrr').at.n.refiLoan / 500) * 500)
  const fb = financingData(d, a, { strategy: 'brrrr' })
  const dscr = row(fb.loans[1], 'DSCR (rent ÷ PITIA)')
  near(dscr, 1500 / (monthlyPI(b[1].amount, 7.25, 30) + a.p.taxesMonthly + a.p.insuranceMonthly), 0.0001)
  // Hold: 75% of the price on a 30-year rental loan; wholesale isn't financed.
  assert.deepEqual(defaultRequests(d, a, 'hold'), [{ type: 'dscr-purchase', amount: 43500 }])
  assert.deepEqual(defaultRequests(d, a, 'wholesale'), [])
})

// ---- Scope of work ----
import { sowData } from '../src/model/sow.js'
import { ITEM_KEYS, SPECS } from '../src/model/rehab.js'
test('the scope of work spells out each line for contractors, grouped by area, budget hidden by default', () => {
  const d = normalizeDeal({ address: '1427 N Sample Ave, Wichita, KS', facts: { beds: 3, baths: 2, sqft: 1200 },
    scope: { roof: { condition: 'replace', note: 'Check decking at the back' }, paint: { condition: 'refresh' }, bath: { condition: 'replace', qty: 2 }, hvac: { condition: 'good' } },
    workOrder: { access: 'Lockbox 1234', weeks: 6, start: '2027-01-04' } })
  const scope = buildScope({ picks: d.scope, house: { sqft: 1200, baths: 2 } })
  const s = sowData(d, scope, { contact: { name: 'M. C.' } })
  assert.equal(s.count, 3, 'good items are left out')
  assert.deepEqual(s.groups.map((g) => g.id), ['envelope', 'bath', 'interior'])
  const roof = s.groups[0].lines[0]
  assert.equal(roof.work, 'Replace'); assert.match(roof.spec, /Tear off to deck/); assert.equal(roof.note, 'Check decking at the back')
  assert.equal(roof.qty, 'About 1,200 sq ft of living area')
  assert.equal(s.groups[1].lines[0].qty, '2 bathrooms')
  assert.equal(s.showBudget, false); assert.equal(s.access, 'Lockbox 1234'); assert.equal(s.weeks, 6)
  assert.equal(s.budget, scope.lines.reduce((t, l) => t + l.amount, 0))
  assert.equal(s.fileName, '1427-n-sample-ave-scope-of-work')
  // Notes survive normalizing; every cost item has a spec for both kinds of work.
  assert.equal(normalizeDeal(d).scope.roof.note, 'Check decking at the back')
  for (const k of ITEM_KEYS) for (const c of ['refresh', 'replace']) assert.ok(SPECS[k]?.[c], `${k} ${c} has a spec`)
})

test('a deal declined in the pipeline restores to the stage it was declined at', () => {
  const s = normalizeSettings({})
  const d = normalizeDeal({ address: '5 E', stage: 'killed', killedReason: 'seller backed out', stageHistory: [{ stage: 'lead', at: '2026-11-01T00:00:00Z' }, { stage: 'analyzing', at: '2026-11-02T00:00:00Z' }, { stage: 'offer', at: '2026-11-05T00:00:00Z' }, { stage: 'killed', at: '2026-11-09T00:00:00Z' }] })
  const st = stepsFor(d, analyze(d, s)).primary
  assert.equal(st.verb, 'Restore to Offer made'); assert.equal(st.to, 'offer')
  const back = { ...d, ...applyStep(d, st, {}) }
  assert.equal(back.stage, 'offer'); assert.equal(back.killedReason, '')
})

// ---- Tax and insurance estimators ----
import { taxEstimate, insuranceEstimate, countyRate, rateFromMills } from '../src/model/estimators.js'
test('Kansas tax and insurance estimators', () => {
  near(rateFromMills(125), 1.4375, 1e-9) // 11.5% × 125 mills
  // County record with the assessed value (11.5% of market): $1,150 bill on a $9,200 assessment = 125 mills
  const c = countyRate({ propertyTaxes: 1150, taxAssessment: 9200 })
  near(c.mills, 125, 1e-9); near(c.appraised, 80000, 1e-6); near(c.ratePct, 1.4375, 1e-9)
  // …or with the appraised value: $1,150 on $80,000 = 1.4375%
  near(countyRate({ propertyTaxes: 1150, taxAssessment: 80000 }).ratePct, 1.4375, 1e-9)
  const t = taxEstimate({ property: { propertyTaxes: 1150, taxAssessment: 9200 }, purchase: 58000, arv: 253000 })
  assert.deepEqual(t.rows.map((r) => [r.id, r.monthly]), [['county', 96], ['purchase', 69], ['arv', 303]])
  assert.equal(taxEstimate({ purchase: 100000, arv: 200000, mills: 100 }).rows.find((r) => r.id === 'arv').monthly, 192) // 200k × 1.15% ÷ 12
  assert.equal(taxEstimate({ arv: 200000 }).rateFrom, 'your default rate')
  // Insurance on the Kansas averages: $100k → ~$2,057, $250k → ~$3,714, $500k → ~$6,504 a year
  for (const [cov, yr] of [[100000, 2057], [250000, 3714], [500000, 6504]]) assert.ok(Math.abs(insuranceEstimate({ coverage: cov }).yearly - yr) <= 15, `${cov}`)
  assert.equal(insuranceEstimate({ coverage: null }), null)
})

test('a property keeps an https folder link and nothing else', () => {
  assert.equal(normalizeDeal({ driveUrl: ' https://drive.google.com/drive/folders/abc123 ' }).driveUrl, 'https://drive.google.com/drive/folders/abc123')
  for (const bad of ['javascript:alert(1)', 'http://drive.google.com/x', 'drive.google.com/x', 42, null]) assert.equal(normalizeDeal({ driveUrl: bad }).driveUrl, '')
})

// ---- Quick links ----
import { splitAddress, needsPlace } from '../src/model/smart.js'
test('quick links: Redfin and Realtor.com land on the property, Street View at its coordinates', () => {
  const a = '107 N Olive St, Leon, KS 67074'
  assert.deepEqual(splitAddress(a), { street: '107 N Olive St', city: 'Leon', state: 'KS', zip: '67074' })
  // Redfin: DuckDuckGo's jump to the first site:redfin.com result (checked: lands on /home/114706501)
  assert.equal(LINK_URL.redfin(a), 'https://duckduckgo.com/?q=%5Csite%3Aredfin.com%20107%20N%20Olive%20St%2C%20Leon%2C%20KS%2067074')
  // Realtor.com: its own page once the Worker found the ID (checked: M8480552848), the jump until then
  assert.equal(LINK_URL.realtor(a, { realtor: 'https://www.realtor.com/realestateandhomes-detail/M8480552848' }), 'https://www.realtor.com/realestateandhomes-detail/M8480552848')
  assert.match(LINK_URL.realtor(a, null), /^https:\/\/duckduckgo\.com\/\?q=%5Csite%3Arealtor\.com/)
  assert.equal(LINK_URL.streetview(a, { lat: 37.69, lng: -96.78 }), 'https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=37.69,-96.78')
  assert.match(LINK_URL.streetview(a, {}), /maps\/search/)
  assert.equal(needsPlace('streetview', { lat: 1, lng: 2 }), false); assert.equal(needsPlace('realtor', {}), true); assert.equal(needsPlace('redfin', {}), false)
  // Only that site's links and real coordinates are kept on the deal.
  assert.deepEqual(normalizeDeal({ place: { lat: 37.69, lng: -96.78, redfin: 'javascript:x', realtor: 'https://evil.com/x', for: a } }).place, { lat: 37.69, lng: -96.78, redfin: null, realtor: null, for: a, checked: false })
  assert.equal(normalizeDeal({ place: { lat: 200, lng: 5 } }).place.lat, null)
})

import { worldPixel, tilesAround } from '../src/model/osm.js'
test('location map: tile math puts the point at the centre', () => {
  const p = worldPixel(0, 0, 1)
  assert.equal(p.x, 256); assert.ok(Math.abs(p.y - 256) < 1e-9)
  const tiles = tilesAround(37.6914, -96.7808, 15, 360, 140) // Leon, KS
  assert.ok(tiles.length >= 6 && tiles.length <= 12)
  for (const t of tiles) assert.ok(t.dx > -256 - 360 && t.dx <= 360 && t.dy > -256 - 140 && t.dy <= 140 && /^https:\/\/tile\.openstreetmap\.org\/15\/\d+\/\d+\.png$/.test(t.src))
  assert.ok(tiles.some((t) => t.dx <= 0 && t.dx > -256 && t.dy <= 0 && t.dy > -256)) // one tile holds the point
  assert.deepEqual(tilesAround(NaN, 1, 15, 10, 10), [])
})
