// One deal's analysis as a CSV spreadsheet: the deal, every number behind it and where it came from, all four
// strategies (max offer, room, each check and every metric), the stress test, buy box, warnings, actuals, the lookup
// and notes. Five columns, so it sorts and filters in Excel, Google Sheets or Numbers. Values that are amounts stay
// plain numbers (unit in its own column) so they can be added up.
import { DEAL_INPUTS, ASSUMPTIONS, ACTUALS, stageLabel, strategyLabel } from './schema.js'
import { VERDICTS, buyBoxChecks } from './analyze.js'

const SOURCE = { deal: 'Typed on this deal', asking: 'Asking price', lookup: 'Lookup', actual: 'Actual', rate: 'Worked out from your rate', settings: 'Your default', default: 'Built-in default' }
const UNIT = (u = '') => (u === '$' ? 'USD' : u === '$/mo' ? 'USD per month' : u === '$/sqft' ? 'USD per sq ft' : u)
const round = (n) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n * 100) / 100 : n)

export function cell(v) {
  if (v == null) return ''
  const s = String(typeof v === 'number' ? round(v) : v)
  // Text a spreadsheet would run as a formula gets a leading apostrophe; negative amounts like -$32/mo are left alone.
  const formula = typeof v !== 'number' && /^[=+@]|^-(?![$\d])/.test(s)
  const out = (formula ? "'" : '') + s
  return /[",\n\r]/.test(out) || formula ? `"${out.replace(/"/g, '""')}"` : out
}

export function dealCsv(deal, a, settings = {}, now = new Date()) {
  const rows = [['Section', 'Item', 'Value', 'Unit', 'Note']]
  const add = (section, item, value, unit = '', note = '') => rows.push([section, item, value, unit, note])
  const best = a.strategies.find((s) => s.id === a.best)

  add('Deal', 'Address', deal.address)
  add('Deal', 'Stage', stageLabel(deal.stage))
  add('Deal', 'Selected strategy', deal.strategy ? strategyLabel(deal.strategy) : 'None selected')
  add('Deal', 'Source', deal.source || '')
  add('Deal', 'Verdict', VERDICTS[a.verdict].label)
  add('Deal', 'Summary', a.summary)
  add('Deal', 'Best strategy', best ? best.label : '')
  add('Deal', 'Best max offer', best?.maxOffer ?? '', best ? 'USD' : '')
  add('Deal', 'Added', deal.createdAt.slice(0, 10))
  add('Deal', 'Exported', now.toISOString().slice(0, 10))

  add('Numbers', 'Asking price', deal.asking, 'USD')
  for (const f of DEAL_INPUTS) add('Numbers', f.label, a.p[f.key], UNIT(f.unit), SOURCE[a.from[f.key]] || 'Not set')

  for (const s of a.strategies) {
    const sec = `Strategy: ${s.label}`
    if (!s.ready) { add(sec, 'Status', 'Not enough numbers', '', `Needs ${s.missing.join(' and ')}`); continue }
    add(sec, 'Max offer', s.maxOffer ?? 'None', s.maxOffer != null ? 'USD' : '', s.maxOffer == null && s.blocker ? `No price meets: ${s.blocker}` : a.best === s.id ? 'Best' : '')
    if (s.room != null) add(sec, s.room >= 0 ? 'Room under max offer' : 'Over max offer', Math.abs(s.room), 'USD')
    if (s.at) {
      add(sec, 'Meets criteria at this price', s.at.pass ? 'Yes' : 'No')
      add(sec, 'Result', s.at.headline)
      for (const c of s.at.checks) add(sec, `Check: ${c.label}`, c.ok ? 'Pass' : 'Miss', '', c.text)
      for (const [k, v] of s.at.metrics) add(sec, k, v)
    }
  }

  if (a.stress.length) {
    for (const t of a.stress) add(`Stress test: ${strategyLabel(a.focus)}`, t.label, t.value, t.unit === '/mo' ? 'USD per month' : 'USD', `${t.pass ? 'Holds' : 'Misses'}${t.n ? ` · ${t.text}` : ''}`)
  }
  for (const c of buyBoxChecks(deal, a.p, settings.buyBox || {})) add('Buy box', c.text, c.ok ? 'Inside' : 'Outside')
  for (const w of a.warnings) add('Warnings', w, '')

  for (const x of ACTUALS) if (deal.actuals?.[x.key] != null) add('Actuals', x.label, deal.actuals[x.key], x.key === 'rent' ? 'USD per month' : 'USD')

  const lk = deal.lookup
  if (lk?.value?.estimate != null) add('Lookup', 'Value estimate', lk.value.estimate, 'USD', [lk.value.low, lk.value.high].every((n) => n != null) ? `Range ${lk.value.low} to ${lk.value.high}` : '')
  if (lk?.rent?.estimate != null) add('Lookup', 'Rent estimate', lk.rent.estimate, 'USD per month', [lk.rent.low, lk.rent.high].every((n) => n != null) ? `Range ${lk.rent.low} to ${lk.rent.high}` : '')
  const pr = { ...(deal.facts || {}), ...Object.fromEntries(Object.entries(lk?.property || {}).filter(([, v]) => v != null)) }
  for (const [k, l, u] of [['beds', 'Bedrooms'], ['baths', 'Bathrooms'], ['sqft', 'Square feet', 'sq ft'], ['yearBuilt', 'Year built'], ['propertyTaxes', 'County taxes', 'USD per year']]) if (pr[k] != null) add('House', l, pr[k], u || '')

  for (const x of ASSUMPTIONS) add('Assumptions', x.label, a.p[x.key], UNIT(x.unit), SOURCE[a.from[x.key]])

  if (deal.ai?.sections?.take) add('Deal review', 'Summary', deal.ai.sections.take)
  for (const r of deal.ai?.sections?.risks || []) add('Deal review', 'Risk', r)
  for (const r of deal.ai?.sections?.verify || []) add('Deal review', 'Due diligence', r)
  if (deal.notes) add('Notes', 'Notes', deal.notes)

  return '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}

export const csvName = (deal) => `${String(deal.address || 'deal').split(',')[0].toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'deal'}-analysis.csv`

// ---- Owned properties report --------------------------------------------------------------------------------------
// One row per property you own (BRRRR or buy & hold at Owned): what you paid, what's in it, what it's worth, the loan,
// equity, rent and cash flow. Actuals are used wherever recorded; the Basis column says which figures are actual.
const FIGS = [['purchase', 'purchase'], ['rehab', 'rehab'], ['rent', 'rent'], ['arv', 'value']]
const at = (d, stage) => d.stageHistory.find((h) => h.stage === stage)?.at?.slice(0, 10) || ''

export function ownedRows(items) {
  return items.map(({ d, a }) => {
    const s = a.strategies.find((x) => x.id === d.strategy) || a.strategies.find((x) => x.id === a.focus)
    const n = s?.at?.n || {}
    const loan = d.strategy === 'brrrr' ? n.refiLoan : n.loan
    const invested = d.strategy === 'brrrr' ? n.cashLeft : n.cashIn
    const value = a.p.arv
    return {
      address: d.address, strategy: strategyLabel(d.strategy || a.focus), acquired: at(d, 'contract'), owned: at(d, 'owned'),
      purchase: a.p.purchase, rehab: a.p.rehab, allIn: (a.p.purchase || 0) + (a.p.rehab || 0), value, loan: loan ?? null,
      equity: value != null && loan != null ? value - loan : null, invested: invested ?? null, rent: a.p.rent, payment: n.payment ?? null,
      noi: n.noi ?? null, cashFlow: n.cashFlow ?? null, annualCashFlow: n.cashFlow != null ? n.cashFlow * 12 : null,
      coc: n.coc ?? null, dscr: n.dscr ?? null,
      basis: FIGS.map(([k, l]) => `${l} ${a.from[k] === 'actual' ? 'actual' : 'estimated'}`).join('; '),
      source: d.source, notes: d.notes,
    }
  })
}

export function portfolioCsv(items, now = new Date()) {
  const cols = [['address', 'Address'], ['strategy', 'Strategy'], ['acquired', 'Under contract'], ['owned', 'Owned since'],
    ['purchase', 'Purchase price'], ['rehab', 'Rehab'], ['allIn', 'All-in cost'], ['value', 'Current value'], ['loan', 'Loan amount'],
    ['equity', 'Equity'], ['invested', 'Cash left in deal'], ['rent', 'Monthly rent'], ['payment', 'Monthly payment'], ['noi', 'Monthly NOI'],
    ['cashFlow', 'Monthly cash flow'], ['annualCashFlow', 'Annual cash flow'], ['coc', 'Cash-on-cash %'], ['dscr', 'DSCR'],
    ['basis', 'Basis'], ['source', 'Lead source'], ['notes', 'Notes']]
  const rows = ownedRows(items)
  const sum = (k) => rows.reduce((t, r) => t + (typeof r[k] === 'number' ? r[k] : 0), 0)
  const total = Object.fromEntries(cols.map(([k]) => [k, '']))
  Object.assign(total, { address: `Total (${rows.length} properties)`, owned: `As of ${now.toISOString().slice(0, 10)}` })
  for (const k of ['purchase', 'rehab', 'allIn', 'value', 'loan', 'equity', 'invested', 'rent', 'payment', 'noi', 'cashFlow', 'annualCashFlow']) total[k] = sum(k)
  const lines = [cols.map(([, l]) => l), ...rows.map((r) => cols.map(([k]) => r[k])), cols.map(([k]) => total[k])]
  return '﻿' + lines.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}
