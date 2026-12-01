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

test('BRRRR matches the original DealDesk engine on a cash purchase', () => {
  // Original runCalc, inlined for the comparison (cash purchase, holding = taxes + insurance + utilities)
  const p = { ...DEFAULTS, purchase: 90000, rehab: 30000, arv: 170000, rent: 1500, taxesMonthly: 150, insuranceMonthly: 85 }
  const r = RUN.brrrr(p)
  const holding = (150 + 85 + p.utilitiesMonthly) * p.rehabMonths
  const cashIn = 90000 + 1800 + 30000 + holding
  const refi = 170000 * 0.75
  const cashOut = refi - 0 - refi * 0.02
  near(r.n.cashLeft, cashIn - cashOut)
  const noi = 1500 - 150 - 85 - 1500 * 0.27
  near(r.n.cashFlow, noi - monthlyPI(refi, 7.25, 30))
})

test('a short-term loan adds interest to holding and is paid off at the refinance', () => {
  const base = { ...DEFAULTS, purchase: 100000, rehab: 20000, arv: 180000, rent: 1600, taxesMonthly: 150, insuranceMonthly: 90 }
  const cash = RUN.brrrr(base)
  const loan = RUN.brrrr({ ...base, downPct: 10 })
  near(loan.n.holding - cash.n.holding, 90000 * 0.11 / 12 * base.rehabMonths)
  near(loan.n.cashOut, cash.n.cashOut - 90000)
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
  assert.match(brief, /- Flip: \$96,000/)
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
