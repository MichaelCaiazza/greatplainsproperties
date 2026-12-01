// Math audit (npm test runs it): the engine against published mortgage tables, DealDesk's engine (copied verbatim),
// hand calculations, and 2,000 random deals checked for max-offer edges and stress tests that never flatter a deal.
// Prints a worked report; any failed check fails the test run.
import { RUN, monthlyPI, maxOffer, stressTest, resolve } from '../src/model/analyze.js'
import { DEFAULTS, normalizeDeal } from '../src/model/schema.js'
import * as DD from './dealdesk-reference.mjs'

let fails = 0
const ok = (cond, msg) => { if (!cond) { fails++; console.log('  ✗ FAIL', msg) } }
const eq = (a, b, msg, tol = 0.01) => ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`)
const $ = (n) => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-US')

// 1. Mortgage payment: known published values (standard amortization tables)
console.log('1. Mortgage payment formula')
for (const [P, r, y, want] of [[100000, 7.25, 30, 682.18], [200000, 6, 30, 1199.10], [150000, 5, 15, 1186.19], [250000, 7, 30, 1663.26]]) {
  const ours = monthlyPI(P, r, y), dd = DD.monthlyPI(P, r, y)
  eq(ours, want, `PI ${P} @${r}% ${y}y`, 0.01); eq(ours, dd, 'matches DealDesk', 1e-9)
  console.log(`  $${P.toLocaleString()} at ${r}% for ${y} yrs → ours ${ours.toFixed(2)} · DealDesk ${dd.toFixed(2)} · published ${want}`)
}

// The deals: yours from today, your example, the old DealDesk test deal, and the demo deals.
const DEALS = [
  ['Your deal (58k / 35.5k rehab / 253k ARV / $1,500 rent)', { purchase: 58000, rehab: 35500, arv: 253000, rent: 1500, taxesMonthly: 295.17, insuranceMonthly: 126.5 }],
  ['Your example (50k / 30k / 250k / $1,500)', { purchase: 50000, rehab: 30000, arv: 250000, rent: 1500, taxesMonthly: 291.67, insuranceMonthly: 125 }],
  ['DealDesk test deal (90k / 30k / 170k / $1,500)', { purchase: 90000, rehab: 30000, arv: 170000, rent: 1500, taxesMonthly: 150, insuranceMonthly: 85 }],
  ['Tight BRRRR (120k / 40k / 190k / $1,650)', { purchase: 120000, rehab: 40000, arv: 190000, rent: 1650, taxesMonthly: 222, insuranceMonthly: 95 }],
  ['Leveraged, 10% down (100k / 20k / 180k / $1,600)', { purchase: 100000, rehab: 20000, arv: 180000, rent: 1600, taxesMonthly: 150, insuranceMonthly: 90, downPct: 10 }],
]

// 2. BRRRR vs DealDesk's runCalc
console.log('\n2. BRRRR vs DealDesk (DealDesk always borrows the full 75% LTV)')
const carry = (p) => p.taxesMonthly + p.insuranceMonthly + p.utilitiesMonthly + (p.purchase * (1 - p.downPct / 100) * p.shortRate) / 1200
for (const [name, x] of DEALS) {
  const p = { ...DEFAULTS, ...x }
  const ours = RUN.brrrr(p).n
  const ddIn = {
    purchasePrice: p.purchase, downPct: p.downPct, closingCostsBuy: p.purchase * p.closingBuyPct / 100, rehabBudget: p.rehab,
    holdingCostMonthly: carry(p), rehabMonths: p.rehabMonths, seasoningMonths: 0, arv: p.arv, refiLtv: p.refiLtv,
    refiClosingCosts: (p.arv * p.refiLtv / 100) * p.refiClosingPct / 100, refiRate: p.loanRate, refiTerm: p.loanTerm, rent: p.rent,
    taxesMonthly: p.taxesMonthly, insuranceMonthly: p.insuranceMonthly, mgmtPct: p.mgmtPct, maintPct: p.maintPct, vacancyPct: p.vacancyPct, capexPct: p.capexPct, targetCashFlow: p.cashFlowTarget,
  }
  const dd = DD.runCalc(ddIn)
  console.log(`  ${name}`)
  eq(ours.cashIn, dd.totalCashInvested, 'cash in'); eq(ours.noi, dd.noiMonthly, 'NOI')
  if (ours.spare < 0.01) {
    eq(ours.refiLoan, dd.refiLoanAmount, 'loan (both at the LTV cap)'); eq(ours.cashFlow, dd.monthlyCashFlow, 'cash flow'); eq(ours.cashLeft, dd.cashLeftInDeal, 'cash left in')
    console.log(`    loan capped at LTV in both → identical: cash flow ${$(ours.cashFlow)}/mo, ${$(ours.cashLeft)} left in`)
  } else {
    // The only difference is the loan size: DealDesk's cash flow = ours minus the payment on the extra it borrows.
    const extra = DD.monthlyPI(dd.refiLoanAmount, p.loanRate, p.loanTerm) - monthlyPI(ours.refiLoan, p.loanRate, p.loanTerm)
    eq(dd.monthlyCashFlow, ours.cashFlow - extra, 'cash flow differs only by the payment on the extra loan')
    console.log(`    cash in ${$(ours.cashIn)} (same) · NOI ${$(ours.noi)}/mo (same)`)
    console.log(`    DealDesk borrows ${$(dd.refiLoanAmount)}: ${$(dd.monthlyCashFlow)}/mo, takes ${$(-dd.cashLeftInDeal)} extra cash out`)
    console.log(`    Ours borrows ${$(ours.refiLoan)} (all cash back, ${$(ours.spare)} unused): ${$(ours.cashFlow)}/mo`)
  }
}

// 3. Flip vs DealDesk's flip exit (same formula, lines 2513–2518)
console.log('\n3. Flip vs DealDesk')
for (const [name, x] of DEALS) {
  const p = { ...DEFAULTS, ...x }
  const o = RUN.flip(p).n
  const months = p.rehabMonths + p.monthsToSell, down = p.purchase * p.downPct / 100
  const ddHolding = carry(p) * months
  const ddCashIn = down + p.purchase * p.closingBuyPct / 100 + p.rehab + ddHolding
  const ddProfit = p.arv - p.arv * p.sellingPct / 100 - (p.purchase - down) - ddCashIn
  eq(o.profit, ddProfit, `${name} profit`); eq(o.cashIn, ddCashIn, 'cash in')
  console.log(`  ${name}: profit ${$(o.profit)} · DealDesk ${$(ddProfit)}`)
}

// 4. Wholesale vs DealDesk's 70% rule (maxOffer70 = ARV × 70% − rehab)
console.log('\n4. Wholesale vs DealDesk 70% rule')
for (const [name, x] of DEALS) {
  const p = { ...DEFAULTS, ...x }
  const o = RUN.wholesale(p).n
  eq(o.buyerPays, p.arv * 0.7 - p.rehab, `${name} buyer price`)
  console.log(`  ${name}: cash buyer pays ${$(o.buyerPays)} = DealDesk 70% max ${$(p.arv * 0.7 - p.rehab)} · fee ${$(o.fee)}`)
}

// 5. Your deal by hand, line by line
console.log('\n5. Your deal by hand')
{
  const p = { ...DEFAULTS, ...DEALS[0][1] }
  const opexM = 295.17 + 126.5 + 1500 * (0.06 + 0.06 + 0.07 + 0.08)
  const noi = 1500 - opexM
  const hold4 = (295.17 + 126.5 + 200) * 4
  const cashIn = 58000 + 58000 * 0.02 + 35500 + hold4
  const loan = Math.min(253000 * 0.75, cashIn / 0.98)
  const pay = (loan * (0.0725 / 12)) / (1 - Math.pow(1 + 0.0725 / 12, -360))
  const b = RUN.brrrr(p).n
  console.log(`  Operating costs: taxes $295 + insurance $127 + vacancy/repairs/capex/mgmt 27% of rent $405 = ${$(opexM)}/mo`)
  console.log(`  NOI $1,500 − ${$(opexM)} = ${$(noi)}/mo (engine ${$(b.noi)})`); eq(b.noi, noi, 'NOI by hand')
  console.log(`  Cash in: $58,000 + $1,160 closing + $35,500 rehab + ${$(hold4)} holding (4 mo) = ${$(cashIn)} (engine ${$(b.cashIn)})`); eq(b.cashIn, cashIn, 'cash in by hand')
  console.log(`  Loan to return it: ${$(cashIn)} ÷ 0.98 = ${$(loan)} (cap $189,750) (engine ${$(b.refiLoan)})`); eq(b.refiLoan, loan, 'loan by hand')
  console.log(`  Payment at 7.25%, 30 yrs: ${$(pay)}/mo → cash flow ${$(noi - pay)}/mo (engine ${$(b.cashFlow)})`); eq(b.cashFlow, noi - pay, 'cash flow by hand')
  const f = RUN.flip(p).n
  const fh = (295.17 + 126.5 + 200) * 7
  const fp = 253000 - 253000 * 0.08 - (58000 + 1160 + 35500 + fh)
  console.log(`  Flip: $253,000 − $20,240 selling − $58,000 − $1,160 − $35,500 − ${$(fh)} holding (7 mo) = ${$(fp)} (engine ${$(f.profit)})`); eq(f.profit, fp, 'flip by hand')
}

// 6. Properties that must hold on any deal (2,000 random deals)
console.log('\n6. 2,000 random deals: max offer and stress-test sanity')
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
const KEY = (id, p) => RUN[id](p).key.value
let checked = 0
for (let i = 0; i < 2000; i++) {
  const arv = 80000 + rnd() * 320000
  const p = { ...DEFAULTS, arv, purchase: arv * (0.25 + rnd() * 0.6), rehab: arv * rnd() * 0.3, rent: arv * (0.005 + rnd() * 0.009), taxesMonthly: arv * 0.014 / 12, insuranceMonthly: arv * 0.006 / 12, downPct: rnd() < 0.3 ? 10 + Math.round(rnd() * 20) : 100 }
  for (const id of ['brrrr', 'hold', 'flip', 'wholesale']) {
    const m = maxOffer(id, p)
    if (m.price != null && m.price > 0) {
      ok(RUN[id]({ ...p, purchase: m.price }).pass, `${id} passes at its max offer (deal ${i})`)
      if (m.price < arv * 1.5 - 1000) ok(!RUN[id]({ ...p, purchase: m.price + 600 }).pass, `${id} fails $600 above its max offer (deal ${i})`)
    }
    const base = RUN[id](p).n
    for (const row of stressTest(id, p)) {
      if (id === 'brrrr') {
        // Two targets: a risk may trade one for the other, but never improves one without costing the other.
        const better = row.n.cashFlow > base.cashFlow + 0.01, worse = row.n.cashFlow < base.cashFlow - 0.01 || row.n.cashLeft > base.cashLeft + 0.01
        ok(!better || worse, `brrrr "${row.label}" improves cash flow for free (deal ${i})`)
      } else ok(row.value <= KEY(id, p) + 0.01, `${id} "${row.label}" never improves the result (deal ${i}: ${row.value} vs ${KEY(id, p)})`)
    }
    checked++
  }
}
console.log(`  ${checked} strategy runs checked`)
console.log(fails ? `\n${fails} FAILURES` : '\nAll checks passed.')
if (fails) process.exit(1)
