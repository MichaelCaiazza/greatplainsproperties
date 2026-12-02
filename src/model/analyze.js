// The underwriting engine. Pure: a deal and your settings in, a full read of the deal out. No React, no fetch.
//
// One idea runs through it: for every strategy, find the most you could pay and still hit your targets (the
// "max offer"). The strategy with the highest max offer is the best use of the property, and the deal works when
// the price is at or under it. That one number makes four very different exits comparable, works on a lead before
// you know the asking price, and is what you actually take into a negotiation.
import { DEFAULTS, ASSUMPTION_KEYS, STRATEGIES, STAGE_DEFS, strategyLabel } from './schema.js'
import { usd, pct } from './fmt.js'

export function monthlyPI(principal, ratePct, years) {
  const n = years * 12
  if (principal <= 0 || n <= 0) return 0
  const r = ratePct / 1200
  return r === 0 ? principal / n : (principal * r) / (1 - Math.pow(1 + r, -n))
}

const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o && o[k] != null).map((k) => [k, o[k]]))

// ---- Inputs ----------------------------------------------------------------------------------------------------
// Every figure the strategies need, and where each came from: 'deal' (typed on this deal), 'asking', 'lookup',
// 'actual' (recorded once it happened), 'rate' (worked out from a rate in your assumptions) or 'default'.
export function resolve(deal, settings = {}) {
  const inp = deal.inputs || {}
  const a = { ...DEFAULTS, ...pick(settings.assumptions, ASSUMPTION_KEYS), ...pick(inp, ASSUMPTION_KEYS) }
  const lk = deal.lookup || {}
  const from = {}
  const take = (key, ...options) => {
    for (const [src, v] of options) if (v != null && Number.isFinite(v)) { from[key] = src; return v }
    from[key] = null
    return null
  }
  // What really happened beats any estimate, so a closed deal shows what it actually does.
  const act = deal.actuals || {}
  const purchase = take('purchase', ['actual', act.purchase], ['deal', inp.purchase], ['asking', deal.asking])
  const arv = take('arv', ['actual', act.arv], ['actual', act.salePrice], ['deal', inp.arv], ['lookup', lk.value?.estimate])
  const rent = take('rent', ['actual', act.rent], ['deal', inp.rent], ['lookup', lk.rent?.estimate])
  const rehab = take('rehab', ['actual', act.rehab], ['deal', inp.rehab])
  const countyTax = lk.property?.propertyTaxes > 0 ? lk.property.propertyTaxes / 12 : null
  const taxesMonthly = take('taxesMonthly', ['deal', inp.taxesMonthly], ['lookup', countyTax], ['rate', arv != null ? (arv * a.taxRatePct) / 1200 : null])
  const insuranceMonthly = take('insuranceMonthly', ['deal', inp.insuranceMonthly], ['rate', arv != null ? (a.insBaseYr + (arv / 1000) * a.insPer1k) / 12 : null])
  for (const k of ASSUMPTION_KEYS) from[k] = inp[k] != null ? 'deal' : settings.assumptions?.[k] != null ? 'settings' : 'default'
  return { p: { ...a, purchase, arv, rent, rehab: rehab ?? 0, taxesMonthly: taxesMonthly ?? 0, insuranceMonthly: insuranceMonthly ?? 0 }, from, rehabGiven: rehab != null }
}

// ---- The four strategies ----------------------------------------------------------------------------------------
// Each takes the resolved figures at one purchase price and returns its numbers, whether it hits your targets
// (pass), the checks behind that, and a one-line read.
const opex = (p) => p.taxesMonthly + p.insuranceMonthly + (p.rent * (p.vacancyPct + p.maintPct + p.capexPct + p.mgmtPct)) / 100
const shortLoanOf = (p) => p.purchase * (1 - p.downPct / 100)
// What it costs to own the place each month while it's empty: taxes, insurance, utilities, and the interest on a
// short-term purchase loan if you used one.
const carryMonthly = (p) => p.taxesMonthly + p.insuranceMonthly + p.utilitiesMonthly + (shortLoanOf(p) * p.shortRate) / 1200

function brrrr(p) {
  const shortLoan = shortLoanOf(p)
  const down = p.purchase - shortLoan
  const closing = (p.purchase * p.closingBuyPct) / 100
  const holding = carryMonthly(p) * p.rehabMonths
  const cashIn = down + closing + p.rehab + holding
  // The refinance borrows what pays off the short-term loan and hands back your cash, never more than the lender's
  // loan-to-value allows. Borrowing past that only buys a bigger payment, so the spare borrowing power is shown
  // instead of taken.
  const maxLoan = (p.arv * p.refiLtv) / 100
  const needed = (shortLoan + cashIn) / (1 - p.refiClosingPct / 100)
  const refiLoan = Math.min(maxLoan, needed)
  const spare = maxLoan - refiLoan
  const refiCosts = (refiLoan * p.refiClosingPct) / 100
  const cashOut = refiLoan - shortLoan - refiCosts
  const cashLeft = cashIn - cashOut
  const payment = monthlyPI(refiLoan, p.loanRate, p.loanTerm)
  const noi = p.rent - opex(p)
  const cashFlow = noi - payment
  const pitia = payment + p.taxesMonthly + p.insuranceMonthly
  const dscr = pitia > 0 ? p.rent / pitia : null
  const coc = cashLeft > 0.5 ? (cashFlow * 12 * 100) / cashLeft : null // null: no cash left in
  const checks = [
    { label: 'Cash flow', ok: cashFlow >= p.cashFlowTarget, text: `${usd(cashFlow)}/mo cash flow · target ${usd(p.cashFlowTarget)}` },
    { label: 'Cash left in', ok: cashLeft <= p.maxCashLeft, text: cashLeft <= 0.5 ? 'All your cash back at the refinance' : `${usd(cashLeft)} left in · max ${usd(p.maxCashLeft)}` },
  ]
  return {
    pass: checks.every((c) => c.ok), checks,
    headline: `${usd(cashFlow)}/mo cash flow after the refinance, ${cashLeft <= 0.5 ? `which returns all ${usd(cashIn)} you put in` : `with ${usd(cashLeft)} of your cash left in the deal`}.`,
    key: { label: 'Cash flow', value: cashFlow, unit: '/mo' },
    metrics: [
      ['Cash in before refinance', usd(cashIn)], ['Refinance loan', `${usd(refiLoan)} · ${Math.round((refiLoan / p.arv) * 100)}% of ARV`], ['Cash back at refinance', usd(cashOut)],
      ['Cash left in', usd(Math.max(0, cashLeft))], ['Payment', `${usd(payment)}/mo`], ['Net operating income', `${usd(noi)}/mo`],
      ['Cash flow', `${usd(cashFlow)}/mo`], ['Cash-on-cash', coc !== null ? pct(coc) : cashFlow > 0 ? 'Infinite (no cash left in)' : '—'], ['DSCR', dscr === null ? '—' : dscr.toFixed(2)],
      ['Equity after refinance', usd(p.arv - refiLoan)],
      ...(spare >= 1000 ? [['More you could borrow', `${usd(spare)} (raises the payment)`]] : []),
    ],
    n: { cashIn, refiLoan, maxLoan, spare, cashOut, cashLeft: Math.max(0, cashLeft), payment, noi, cashFlow, coc, dscr, holding },
  }
}

function hold(p) {
  const loan = (p.purchase * (1 - p.holdDownPct / 100))
  const down = p.purchase - loan
  const closing = (p.purchase * p.closingBuyPct) / 100
  const payment = monthlyPI(loan, p.loanRate, p.loanTerm)
  const holding = p.rehab > 0 ? (p.taxesMonthly + p.insuranceMonthly + p.utilitiesMonthly + payment) * p.rehabMonths : 0
  const cashIn = down + closing + p.rehab + holding
  const noi = p.rent - opex(p)
  const cashFlow = noi - payment
  const coc = cashIn > 0 ? (cashFlow * 12 * 100) / cashIn : null
  const basis = p.purchase + p.rehab
  const capRate = basis > 0 ? (noi * 12 * 100) / basis : null
  const pitia = payment + p.taxesMonthly + p.insuranceMonthly
  const dscr = pitia > 0 ? p.rent / pitia : null
  const checks = [
    { label: 'Cash flow', ok: cashFlow >= p.cashFlowTarget, text: `${usd(cashFlow)}/mo cash flow · target ${usd(p.cashFlowTarget)}` },
    { label: 'Cash-on-cash', ok: coc !== null && coc >= p.cocTarget, text: `${pct(coc)} cash-on-cash · target ${pct(p.cocTarget)}` },
  ]
  return {
    pass: checks.every((c) => c.ok), checks,
    headline: `${usd(cashFlow)}/mo on ${usd(cashIn)} in, ${pct(coc)} cash-on-cash.`,
    key: { label: 'Cash flow', value: cashFlow, unit: '/mo' },
    metrics: [
      ['Down payment', usd(down)], ['Loan', usd(loan)], ['Cash in', usd(cashIn)], ['Payment', `${usd(payment)}/mo`],
      ['Net operating income', `${usd(noi)}/mo`], ['Cash flow', `${usd(cashFlow)}/mo`], ['Cash-on-cash', pct(coc)],
      ['Cap rate', pct(capRate)], ['DSCR', dscr === null ? '—' : dscr.toFixed(2)],
    ],
    n: { cashIn, loan, payment, noi, cashFlow, coc, capRate, dscr },
  }
}

function flip(p) {
  const shortLoan = shortLoanOf(p)
  const down = p.purchase - shortLoan
  const closing = (p.purchase * p.closingBuyPct) / 100
  const months = p.rehabMonths + p.monthsToSell
  const holding = carryMonthly(p) * months
  const selling = (p.arv * p.sellingPct) / 100
  const cashIn = down + closing + p.rehab + holding
  const profit = p.arv - selling - shortLoan - cashIn
  const roi = cashIn > 0 ? (profit * 100) / cashIn : null
  const annualRoi = roi !== null && months > 0 ? (roi * 12) / months : null
  const checks = [{ label: 'Profit', ok: profit >= p.flipProfitTarget, text: `${usd(profit)} profit · target ${usd(p.flipProfitTarget)}` }]
  return {
    pass: checks[0].ok, checks,
    headline: `${usd(profit)} profit over ${months} months, before tax.`,
    key: { label: 'Profit', value: profit, unit: '' },
    metrics: [
      ['Cash in', usd(cashIn)], ['Holding costs', `${usd(holding)} over ${months} mo`], ['Selling costs', usd(selling)],
      ['Profit', usd(profit)], ['Return on cash', pct(roi)], ['Annualized', pct(annualRoi)],
    ],
    n: { cashIn, holding, selling, profit, roi, annualRoi, months },
  }
}

function wholesale(p) {
  const buyerPays = (p.arv * p.buyerPct) / 100 - p.rehab
  const fee = buyerPays - p.purchase
  const checks = [{ label: 'Assignment fee', ok: fee >= p.assignFeeTarget, text: `${usd(fee)} fee · target ${usd(p.assignFeeTarget)}` }]
  return {
    pass: checks[0].ok, checks,
    headline: `About ${usd(fee)} to assign, if a cash buyer pays ${usd(buyerPays)}.`,
    key: { label: 'Fee', value: fee, unit: '' },
    metrics: [['A cash buyer pays', usd(buyerPays)], ['Your contract price', usd(p.purchase)], ['Assignment fee', usd(fee)]],
    n: { buyerPays, fee },
  }
}

export const RUN = { brrrr, hold, flip, wholesale }
const needsRent = (id) => id === 'brrrr' || id === 'hold'

// ---- Max offer -------------------------------------------------------------------------------------------------
// The highest price (rounded down to $500) at which the strategy still passes. Every strategy only gets worse as
// the price goes up, so a bisection finds it. null when no price works; then `blocker` says which check fails even
// at a price of zero (BRRRR cash flow doesn't depend on the price at all, so a rent that's too low blocks it).
export function maxOffer(id, p) {
  const run = RUN[id]
  if (id === 'wholesale') {
    const v = (p.arv * p.buyerPct) / 100 - p.rehab - p.assignFeeTarget
    return v > 0 ? { price: Math.floor(v / 500) * 500 } : { price: null, blocker: 'The rehab leaves no room under what a cash buyer pays.' }
  }
  const at = (price) => run({ ...p, purchase: price })
  const free = at(1) // a near-free house: if even this fails, no price works (1, not 0, so cash-on-cash has a base)
  if (!free.pass) return { price: null, blocker: free.checks.find((c) => !c.ok)?.label || null }
  let lo = 1, hi = Math.max(p.arv * 1.5, 50_000)
  if (at(hi).pass) return { price: Math.floor(hi / 500) * 500 }
  for (let i = 0; i < 48; i++) { const mid = (lo + hi) / 2; if (at(mid).pass) lo = mid; else hi = mid }
  return { price: Math.floor(lo / 500) * 500 }
}

// ---- Stress tests ----------------------------------------------------------------------------------------------
const STRESS = {
  rental: [
    ['Rent 10% lower', (p) => ({ rent: p.rent * 0.9 })],
    ['Vacancy 5 points higher', (p) => ({ vacancyPct: p.vacancyPct + 5 })],
    ['Rate 2 points higher', (p) => ({ loanRate: p.loanRate + 2 })],
    ['Appraisal 10% lower', (p) => ({ arv: p.arv * 0.9 })],
    ['Rehab 20% over', (p) => ({ rehab: p.rehab * 1.2 })],
  ],
  flip: [
    ['Sells for 10% less', (p) => ({ arv: p.arv * 0.9 })],
    ['Rehab 20% over', (p) => ({ rehab: p.rehab * 1.2 })],
    ['Three months longer to sell', (p) => ({ monthsToSell: p.monthsToSell + 3 })],
  ],
  wholesale: [
    ['Buyers pay 5 points less', (p) => ({ buyerPct: p.buyerPct - 5 })],
    ['Buyer sees 20% more rehab', (p) => ({ rehab: p.rehab * 1.2 })],
  ],
}
export function stressTest(id, p) {
  const defs = id === 'flip' ? STRESS.flip : id === 'wholesale' ? STRESS.wholesale : id === 'hold' ? STRESS.rental.filter(([l]) => !l.startsWith('Appraisal')) : STRESS.rental
  // BRRRR has two targets, cash flow and cash left in, and some risks trade one for the other (a low appraisal caps
  // the loan: a smaller payment, but more of your cash stuck), so its rows show both.
  const row = (label, r) => ({
    label, value: r.key.value, unit: r.key.unit, pass: r.pass,
    text: id === 'brrrr' ? `${usd(r.n.cashFlow)}/mo · ${r.n.cashLeft > 0.5 ? `${usd(r.n.cashLeft)} left in` : 'all cash back'}` : r.key.unit === '/mo' ? `${usd(r.key.value)}/mo` : usd(r.key.value),
    n: id === 'brrrr' ? { cashFlow: r.n.cashFlow, cashLeft: r.n.cashLeft } : undefined,
  })
  const rows = defs.map(([label, mod]) => row(label, RUN[id]({ ...p, ...mod(p) })))
  const all = defs.reduce((acc, [, mod]) => ({ ...acc, ...mod(p) }), {})
  rows.push(row('All of them at once', RUN[id]({ ...p, ...all })))
  return rows
}

// ---- Warnings worth a second look ------------------------------------------------------------------------------
export function warningsFor(deal, r) {
  const out = []
  const { p, from } = r
  const lk = deal.lookup || {}
  if (!r.rehabGiven) out.push('No rehab budget yet.')
  const v = lk.value
  if (from.arv === 'lookup' && v?.estimate && v.low && v.high && (v.high - v.low) / v.estimate > 0.5) out.push(`Wide value range: ${usd(v.low, { k: true })}–${usd(v.high, { k: true })}. Check the sale comps.`)
  const yb = lk.property?.yearBuilt
  if (yb && yb < 1960 && p.arv && p.rehab < p.arv * 0.15) out.push(`Built ${yb}, but the rehab is only ${Math.round((p.rehab / p.arv) * 100)}% of ARV. Houses this old often need more: check the roof, wiring, plumbing and sewer line.`)
  if (p.purchase && p.arv && p.purchase + p.rehab > p.arv) out.push('Price plus rehab is over ARV.')
  if (p.purchase && p.rent && (p.rent / (p.purchase + p.rehab)) * 100 < 0.7) out.push('Rent is under 0.7% of price plus rehab.')
  return out
}

// ---- The whole read ----------------------------------------------------------------------------------------------
export const VERDICTS = {
  works: { label: 'Meets criteria', tone: 'good' },
  negotiate: { label: 'Above max offer', tone: 'warn' },
  no: { label: 'Below criteria', tone: 'bad' },
  incomplete: { label: 'Pending data', tone: 'quiet' },
}
const NEGOTIATE_FLOOR = 0.85 // a max offer within 15% of the price is worth an offer

// One strategy's verdict at the deal's price, for a deal analyzed as that strategy.
export function strategyVerdict(s, price) {
  if (!s?.ready || price == null) return 'incomplete'
  if (s.maxOffer == null) return 'no'
  return s.maxOffer >= price ? 'works' : s.maxOffer >= price * NEGOTIATE_FLOOR ? 'negotiate' : 'no'
}

export function analyze(deal, settings = {}) {
  const r = resolve(deal, settings)
  const { p } = r
  const strategies = STRATEGIES.map(({ id }) => {
    const missing = []
    if (p.arv == null) missing.push('after-repair value')
    if (needsRent(id) && p.rent == null) missing.push('rent')
    if (missing.length) return { id, label: strategyLabel(id), ready: false, missing }
    const offer = maxOffer(id, p)
    const at = p.purchase != null ? RUN[id](p) : null
    return {
      id, label: strategyLabel(id), ready: true, missing,
      maxOffer: offer.price, blocker: offer.blocker || null,
      pass: at ? at.pass : null,
      room: offer.price != null && p.purchase != null ? offer.price - p.purchase : null,
      at,
    }
  })
  const ranked = strategies.filter((s) => s.ready && s.maxOffer != null).sort((a, b) => b.maxOffer - a.maxOffer)
  const best = ranked[0] || null
  let verdict = 'incomplete'
  if (strategies.some((s) => s.ready)) {
    if (!best) verdict = 'no'
    else if (p.purchase == null) verdict = 'incomplete'
    else if (best.maxOffer >= p.purchase) verdict = 'works'
    else if (best.maxOffer >= p.purchase * NEGOTIATE_FLOOR) verdict = 'negotiate'
    else verdict = 'no'
  }
  const focusId = deal.strategy && strategies.find((s) => s.id === deal.strategy)?.ready ? deal.strategy : best?.id || null
  const stress = focusId && p.purchase != null ? stressTest(focusId, p) : []
  return {
    p, from: r.from, strategies, best: best?.id || null, verdict, focus: focusId, stress,
    warnings: warningsFor(deal, r),
    summary: STAGE_DEFS[deal.stage]?.done && deal.strategy && strategies.find((s) => s.id === deal.strategy)?.at
      ? `As it turned out: ${strategies.find((s) => s.id === deal.strategy).at.headline}`
      : summaryLine(verdict, best, p),
  }
}

function summaryLine(verdict, best, p) {
  if (verdict === 'incomplete' && best) return `${best.label} could pay up to ${usd(best.maxOffer)}.`
  if (verdict === 'incomplete') return 'ARV and rent needed.'
  if (!best) return 'No strategy meets your criteria at any price.'
  if (verdict === 'works') return `${best.label} meets your criteria with ${usd(best.room)} of margin.`
  return `${best.label} meets your criteria at ${usd(best.maxOffer)} or less.`
}

// ---- Buy box ---------------------------------------------------------------------------------------------------
export function buyBoxChecks(deal, p, box = {}) {
  const out = []
  if (box.maxPrice != null && p.purchase != null) out.push({ ok: p.purchase <= box.maxPrice, text: `Price ${p.purchase <= box.maxPrice ? 'within' : 'over'} ${usd(box.maxPrice, { k: true })}` })
  if (box.maxRehab != null && p.rehab) out.push({ ok: p.rehab <= box.maxRehab, text: `Rehab ${p.rehab <= box.maxRehab ? 'within' : 'over'} ${usd(box.maxRehab, { k: true })}` })
  const beds = deal.lookup?.property?.beds
  if (box.minBeds != null && beds != null) out.push({ ok: beds >= box.minBeds, text: `${beds} bed${beds === 1 ? '' : 's'}` })
  const markets = String(box.markets || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
  if (markets.length && deal.address) {
    const hit = markets.find((m) => deal.address.toLowerCase().includes(m))
    out.push({ ok: !!hit, text: hit ? `In ${hit.replace(/\b\w/g, (c) => c.toUpperCase())}` : 'Outside your markets' })
  }
  return out
}
