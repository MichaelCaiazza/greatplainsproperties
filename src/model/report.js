// The deal report: one clean page in the GPP brand to hand to an investor, lender or partner, about ONE strategy (the
// one selected on the deal). Only what an outside reader needs: the property, the numbers that strategy runs on, its
// return, what happens if things go worse, the rehab scope and the comps. No max offers, other strategies, internal
// verdicts or notes (the CSV export keeps everything). Pure; src/ui/components/DealReport.jsx lays it out.
import { strategyLabel, houseOf, STRATEGIES } from './schema.js'
import { CONDITIONS } from './rehab.js'
import { usd } from './fmt.js'

const COND = Object.fromEntries(CONDITIONS)
const RENTAL = (id) => id === 'brrrr' || id === 'hold'
// The one number each strategy is judged by, for the band at the top.
const HEADLINE = {
  brrrr: (n) => ({ label: 'Monthly cash flow', value: `${usd(n.cashFlow)}/mo`, sub: n.cashLeft <= 0 ? 'All cash back at refinance' : `${usd(n.cashLeft)} left in the deal` }),
  hold: (n) => ({ label: 'Monthly cash flow', value: `${usd(n.cashFlow)}/mo`, sub: n.coc != null ? `${n.coc.toFixed(1)}% cash-on-cash` : '' }),
  flip: (n) => ({ label: 'Projected profit', value: usd(n.profit), sub: n.roi != null ? `${Math.round(n.roi)}% return on cash in ${n.months} months` : '' }),
  wholesale: (n) => ({ label: 'Assignment fee', value: usd(n.fee), sub: `Cash buyer pays ${usd(n.buyerPays)}` }),
}

export function reportData(deal, a, { scope = null, strategy = deal.strategy, now = new Date() } = {}) {
  const id = STRATEGIES.some((s) => s.id === strategy) ? strategy : a.best
  const s = a.strategies.find((x) => x.id === id)
  const [street, ...rest] = String(deal.address || 'Untitled property').split(',').map((x) => x.trim())
  const house = houseOf(deal)
  const facts = [
    house.beds != null && `${house.beds} bed`, house.baths != null && `${house.baths} bath`,
    house.sqft != null && `${Number(house.sqft).toLocaleString('en-US')} sq ft`, house.yearBuilt && `Built ${house.yearBuilt}`,
  ].filter(Boolean)
  const p = a.p
  const early = deal.stage === 'lead' || deal.stage === 'analyzing'
  const figures = [
    { label: id === 'wholesale' ? 'Contract price' : early ? 'Asking price' : 'Purchase price', value: p.purchase ?? deal.asking ?? null },
    { label: 'Rehab budget', value: p.rehab ?? null },
    id !== 'hold' && { label: 'After-repair value', value: p.arv ?? null },
    RENTAL(id) && { label: 'Market rent', value: p.rent ?? null, unit: '/mo' },
  ].filter((f) => f && f.value != null).map((f) => ({ label: f.label, value: f.unit === '/mo' ? `${usd(f.value)}/mo` : usd(f.value) }))

  const ready = !!s?.at
  const metrics = ready ? s.at.metrics.map(([label, value]) => ({ label, value })) : []
  const stress = ready && a.focus === id ? a.stress.map((t) => ({ label: t.label, value: t.unit === '/mo' ? `${usd(t.value)}/mo` : usd(t.value), holds: t.pass })) : []

  const lines = (scope?.lines || []).filter((l) => l.amount > 0).map((l) => ({ label: l.label, condition: COND[l.condition] || '', amount: l.amount }))
  const rehab = lines.length ? { lines, subtotal: scope.subtotal, contingency: scope.contingency, total: scope.total } : null

  // Sold comps back a flip, a refinance or a cash buyer; rent comps back a buy & hold.
  const rentComps = id === 'hold'
  const src = rentComps ? deal.lookup?.rent : deal.lookup?.value
  const comps = (src?.comps || []).filter((c) => c?.price).slice(0, lines.length ? 4 : 6).map((c) => ({
    address: String(c.address || '').split(',')[0], price: c.price,
    bedBath: [c.beds, c.baths].every((x) => x != null) ? `${c.beds} / ${c.baths}` : '',
    sqft: c.sqft || null, perSqft: c.sqft && !rentComps ? Math.round(c.price / c.sqft) : null,
    distance: c.distance != null ? `${Number(c.distance).toFixed(1)} mi` : '', date: c.date || null,
  }))
  const range = src?.low != null && src?.high != null ? `${rentComps ? 'Rent' : 'Value'} range ${usd(src.low)} – ${usd(src.high)}${rentComps ? '/mo' : ''}` : null

  return {
    strategy: { id, label: strategyLabel(id), long: STRATEGIES.find((x) => x.id === id)?.long || '' },
    street, place: rest.join(', '), facts,
    date: now.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
    figures, ready,
    headline: ready ? s.at.headline : `Needs ${(s?.missing || ['more numbers']).join(' and ')} to run the numbers.`,
    result: ready ? HEADLINE[id](s.at.n) : null,
    metrics, stress, rehab,
    comps: { kind: rentComps ? 'rent' : 'sale', list: comps, range },
    fileName: `${street.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'deal'}-${id}-summary`,
  }
}
