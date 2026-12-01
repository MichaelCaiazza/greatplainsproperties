// The financing request: a one-page sheet a lender or private investor can quote a loan from. What they underwrite
// (the property, the price, the rehab, the value after repairs, the rent and carrying costs), the loan being asked
// for with its loan-to-cost, loan-to-value and DSCR, the exit, and a blank box for their quote. Pure; laid out by
// src/ui/components/FinancingSheet.jsx.
import { houseOf, strategyLabel } from './schema.js'
import { monthlyPI } from './analyze.js'
import { CONDITIONS } from './rehab.js'

const COND = Object.fromEntries(CONDITIONS)
const r500 = (n) => (n == null ? null : Math.round(n / 500) * 500)
const pctOf = (a, b) => (a != null && b ? (a / b) * 100 : null)

// The loan kinds a deal can ask for. Short-term: purchase plus rehab, paid off by a sale or a refinance.
// Long-term: a 30-year rental loan, judged on the rent (DSCR).
export const LOAN_TYPES = [
  { id: 'flip', label: 'Fix-and-flip loan', term: 'Short-term, 12 months', short: true },
  { id: 'bridge', label: 'Purchase and rehab bridge loan', term: 'Short-term, 12 months, paid off by a refinance', short: true },
  { id: 'dscr-refi', label: 'DSCR cash-out refinance', term: '30-year, after rehab', short: false },
  { id: 'dscr-purchase', label: 'DSCR rental purchase loan', term: '30-year', short: false },
]

// What to ask for by default, by strategy. Short-term: 90% of the price plus all of the rehab, no more than 70% of the
// after-repair value (common lender limits; edit them on the sheet). Long-term: your assumptions.
export function defaultRequests(deal, a, strategy = deal.strategy || a.best) {
  const p = a.p
  const price = p.purchase ?? deal.asking ?? null
  const short = price != null && p.arv != null ? r500(Math.min(price * 0.9 + (p.rehab || 0), p.arv * 0.7)) : null
  const brrrr = a.strategies.find((s) => s.id === 'brrrr')?.at?.n
  switch (strategy) {
    case 'flip': return [{ type: 'flip', amount: short }]
    case 'brrrr': return [{ type: 'bridge', amount: short }, { type: 'dscr-refi', amount: r500(brrrr?.refiLoan ?? (p.arv != null ? (p.arv * p.refiLtv) / 100 : null)) }]
    case 'hold': return [{ type: 'dscr-purchase', amount: price != null ? r500(price * (1 - p.holdDownPct / 100)) : null }]
    default: return []
  }
}

export function financingData(deal, a, { requests, contact = {}, strategy = deal.strategy || a.best, scope = null, now = new Date() } = {}) {
  const p = a.p
  const [street, ...rest] = String(deal.address || 'Untitled property').split(',').map((x) => x.trim())
  const house = houseOf(deal)
  const price = p.purchase ?? deal.asking ?? null
  const closing = price != null ? (price * p.closingBuyPct) / 100 : null
  const cost = price != null ? price + (closing || 0) + (p.rehab || 0) : null
  const pitiaAt = (loan) => monthlyPI(loan, p.loanRate, p.loanTerm) + p.taxesMonthly + p.insuranceMonthly

  const loans = (requests || defaultRequests(deal, a, strategy)).filter((r) => r.amount > 0).map((r) => {
    const t = LOAN_TYPES.find((x) => x.id === r.type) || LOAN_TYPES[0]
    const out = { type: t.id, label: t.label, term: t.term, amount: r.amount, short: t.short, rows: [] }
    if (t.short) {
      out.rows = [
        ['Loan-to-cost', pctOf(r.amount, (price || 0) + (p.rehab || 0))],
        ['Loan-to-ARV', pctOf(r.amount, p.arv)],
        ['Toward purchase', Math.max(0, r.amount - (p.rehab || 0))],
        ['Toward rehab (draws)', Math.min(r.amount, p.rehab || 0)],
        ['Borrower cash at closing', price != null ? Math.max(0, price + (closing || 0) - Math.max(0, r.amount - (p.rehab || 0))) : null],
      ]
    } else {
      const pitia = pitiaAt(r.amount)
      out.rows = [
        [t.id === 'dscr-refi' ? 'Loan-to-ARV' : 'Loan-to-price', pctOf(r.amount, t.id === 'dscr-refi' ? p.arv : price)],
        ['Market rent', p.rent],
        ['Estimated PITIA', pitia],
        ['DSCR (rent ÷ PITIA)', p.rent != null && pitia > 0 ? p.rent / pitia : null],
      ]
      out.rateNote = `PITIA uses ${p.loanRate}% for ${p.loanTerm} years as a placeholder until quoted.`
    }
    return out
  })

  const scopeLines = (scope?.lines || []).filter((l) => l.amount > 0)
  const exit = {
    flip: `Renovate and sell at about the after-repair value, roughly ${p.rehabMonths + p.monthsToSell} months after closing.`,
    brrrr: `Renovate (about ${p.rehabMonths} months), rent, then refinance into a 30-year DSCR loan that pays off the short-term loan.`,
    hold: 'Long-term rental, held and managed.',
    wholesale: 'Assign the purchase contract to a cash buyer.',
  }[strategy]

  return {
    street, place: rest.join(', '),
    facts: [house.beds != null && `${house.beds} bed`, house.baths != null && `${house.baths} bath`, house.sqft != null && `${Number(house.sqft).toLocaleString('en-US')} sq ft`, house.yearBuilt && `Built ${house.yearBuilt}`, 'Single-family'].filter(Boolean),
    date: now.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
    borrower: { company: contact.company || 'Great Plains Properties LLC', name: contact.name || '', phone: contact.phone || '', email: contact.email || '' },
    strategy: strategyLabel(strategy),
    deal: [
      ['Purchase price', price, deal.stage === 'contract' ? 'under contract' : deal.stage === 'lead' || deal.stage === 'analyzing' ? 'asking' : ''],
      ['Closing costs (est.)', closing, ''],
      ['Rehab budget', p.rehab || null, scopeLines.length ? `${scopeLines.length}-item scope` : ''],
      ['Total project cost', cost, ''],
      ['After-repair value', p.arv, deal.lookup?.value?.comps?.length ? `${deal.lookup.value.comps.length} sold comps` : ''],
      ['Market rent', p.rent, p.rent != null ? 'per month' : ''],
      ['Property taxes', p.taxesMonthly || null, 'per month'],
      ['Insurance', p.insuranceMonthly || null, 'per month'],
    ].filter(([, v]) => v != null).map(([label, value, note]) => ({ label, value, note, monthly: note === 'per month' })),
    loans,
    closeOn: deal.contract?.closeOn || null,
    rehabMonths: p.rehabMonths,
    exit,
    scope: scopeLines.slice(0, 10).map((l) => ({ label: l.label, condition: COND[l.condition] || '', amount: l.amount })),
    scopeTotal: scope?.total || null,
    fileName: `${street.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'deal'}-financing-request`,
  }
}
