// The deal report: one clean page in the GPP brand to hand to a lender, partner or buyer. Only what an outside
// reader needs: the property, the key numbers, the plan, how all four strategies price it, the rehab scope and the
// comps. No internal verdicts or notes. Pure; src/ui/components/DealReport.jsx lays it out for print / Save as PDF.
import { STRATEGIES, strategyLabel, houseOf } from './schema.js'
import { CONDITIONS } from './rehab.js'

const COND = Object.fromEntries(CONDITIONS)

export function reportData(deal, a, { scope = null, now = new Date() } = {}) {
  const [street, ...rest] = String(deal.address || 'Untitled property').split(',').map((x) => x.trim())
  const house = houseOf(deal)
  const facts = [
    house.beds != null && `${house.beds} bed`, house.baths != null && `${house.baths} bath`,
    house.sqft != null && `${Number(house.sqft).toLocaleString('en-US')} sq ft`, house.yearBuilt && `Built ${house.yearBuilt}`,
  ].filter(Boolean)
  const plan = deal.strategy || a.focus || a.best
  const planS = a.strategies.find((s) => s.id === plan)
  const best = a.strategies.find((s) => s.id === a.best)
  const price = a.p.purchase ?? deal.asking ?? null

  const figures = [
    { label: deal.stage === 'lead' || deal.stage === 'analyzing' ? 'Asking price' : 'Purchase price', value: price, unit: '$' },
    { label: 'Rehab budget', value: a.p.rehab ?? null, unit: '$' },
    { label: 'After-repair value', value: a.p.arv ?? null, unit: '$' },
    { label: 'Market rent', value: a.p.rent ?? null, unit: '$/mo' },
  ].filter((f) => f.value != null)

  const strategies = STRATEGIES.map(({ id, label }) => {
    const s = a.strategies.find((x) => x.id === id)
    return {
      id, label, plan: id === plan, best: id === a.best,
      ready: !!s?.ready,
      maxOffer: s?.ready ? s.maxOffer : null,
      result: s?.at?.headline || (s?.ready ? (s.maxOffer == null ? 'No price meets the targets' : '') : 'Needs more numbers'),
      meets: s?.at ? !!s.at.pass : null,
    }
  })

  const metrics = (planS?.at?.metrics || []).slice(0, 8).map(([label, value]) => ({ label, value }))

  const lines = (scope?.lines || []).filter((l) => l.amount > 0).map((l) => ({ label: l.label, condition: COND[l.condition] || '', amount: l.amount }))
  const rehab = lines.length ? { lines, subtotal: scope.subtotal, contingency: scope.contingency, total: scope.total } : null

  // Fewer comps beside a rehab scope, so the report stays on one page.
  const comps = (deal.lookup?.value?.comps || []).filter((c) => c?.price).slice(0, lines.length ? 4 : 6).map((c) => ({
    address: String(c.address || '').split(',')[0], price: c.price,
    bedBath: [c.beds, c.baths].every((x) => x != null) ? `${c.beds} / ${c.baths}` : '',
    sqft: c.sqft || null, perSqft: c.sqft ? Math.round(c.price / c.sqft) : null,
    distance: c.distance != null ? `${Number(c.distance).toFixed(1)} mi` : '', date: c.date || null,
  }))

  return {
    street, place: rest.join(', '), facts,
    date: now.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
    figures,
    plan: planS ? { label: strategyLabel(plan), maxOffer: planS.maxOffer, headline: planS.at?.headline || null, chosen: !!deal.strategy } : null,
    best: best ? { label: best.label, maxOffer: best.maxOffer } : null,
    strategies, metrics, rehab, comps,
    valueRange: deal.lookup?.value?.low != null && deal.lookup?.value?.high != null ? [deal.lookup.value.low, deal.lookup.value.high] : null,
    fileName: `${street.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'deal'}-deal-summary`,
  }
}
