// What the Leads and Pipeline dashboards show: intake over time, where the good leads come from, the best openings,
// the funnel with conversion, offer win rate, time spent in each stage and the closings coming up. Pure, so it's tested;
// the charts are src/ui/components/charts.jsx.
import { STAGE_DEFS, stagesFor } from './schema.js'

const DAY = 864e5
const QUALIFIED = (v) => v === 'works' || v === 'negotiate'
const startOfWeek = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime() } // Monday

// rows: [{ d, a }] for every lead ever (live and declined). weeks: how many weeks of intake.
export function leadInsights(rows, now = Date.now(), weeks = 8) {
  const thisWeek = startOfWeek(now)
  const intake = Array.from({ length: weeks }, (_, i) => {
    const start = thisWeek - (weeks - 1 - i) * 7 * DAY
    const inWeek = rows.filter(({ d }) => { const t = Date.parse(d.createdAt); return t >= start && t < start + 7 * DAY })
    return { start, label: new Date(start).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), count: inWeek.length, qualified: inWeek.filter((r) => QUALIFIED(r.a.verdict)).length }
  })
  const live = rows.filter((r) => r.d.stage === 'lead')
  const mix = ['works', 'negotiate', 'no', 'incomplete'].map((v) => ({ id: v, count: live.filter((r) => r.a.verdict === v).length }))
  const bySource = new Map()
  for (const { d, a } of rows) {
    const k = d.source || 'No source'
    const s = bySource.get(k) || { source: k, count: 0, qualified: 0 }
    s.count++; if (QUALIFIED(a.verdict) || d.stage !== 'lead' && d.stage !== 'killed') s.qualified++
    bySource.set(k, s)
  }
  const sources = [...bySource.values()].sort((x, y) => y.count - x.count || y.qualified - x.qualified)
  const best = live
    .map(({ d, a }) => {
      const s = a.strategies.find((x) => x.id === a.best)
      return s && a.p.purchase != null ? { d, a, strategy: a.best, maxOffer: s.maxOffer, room: s.maxOffer - a.p.purchase } : null
    })
    .filter((x) => x && x.room > 0)
    .sort((x, y) => y.room - x.room)
    .slice(0, 3)
  const scored = live.filter((r) => r.a.verdict !== 'incomplete').length
  const recent = intake.slice(-4).reduce((n, w) => n + w.count, 0), before = intake.slice(-8, -4).reduce((n, w) => n + w.count, 0)
  return {
    intake, mix, sources, best,
    qualifiedRate: scored ? (mix[0].count + mix[1].count) / scored : null,
    trend: before ? (recent - before) / before : null, // last 4 weeks vs the 4 before
  }
}

// Has this deal ever been at a stage (or past it on its road)?
function reached(d, stage) {
  if (d.stageHistory.some((h) => h.stage === stage) || d.stage === stage) return true
  const road = stagesFor(d.strategy), i = road.indexOf(stage)
  return i >= 0 && d.stageHistory.some((h) => road.indexOf(h.stage) > i)
}
const FUNNEL = [
  { id: 'lead', label: 'Leads' },
  { id: 'analyzing', label: 'Analyzed' },
  { id: 'offer', label: 'Offers made' },
  { id: 'contract', label: 'Under contract' },
  { id: 'closed', label: 'Closed' },
]
const CLOSED = ['rehab', 'rented', 'refinanced', 'listed', 'owned', 'sold', 'assigned']

// deals: every deal. Returns the funnel, offer results, stage times and what's coming up.
export function pipelineInsights(deals, now = Date.now()) {
  const funnel = FUNNEL.map((f, i) => {
    const count = deals.filter((d) => (f.id === 'closed' ? CLOSED.some((s) => d.stage === s || d.stageHistory.some((h) => h.stage === s)) : reached(d, f.id))).length
    return { ...f, count }
  })
  funnel.forEach((f, i) => { f.rate = i && funnel[i - 1].count ? f.count / funnel[i - 1].count : null })

  const offered = deals.filter((d) => reached(d, 'offer'))
  const won = offered.filter((d) => reached(d, 'contract')).length
  const lost = offered.filter((d) => !reached(d, 'contract') && (d.offer?.status === 'rejected' || d.stage === 'killed' || d.stage === 'analyzing')).length
  const winRate = won + lost ? won / (won + lost) : null

  // Days in each stage: the gap between entering it and the next move (or now, if it's still there).
  const spans = {}
  for (const d of deals) {
    const h = d.stageHistory
    h.forEach((e, i) => {
      if (STAGE_DEFS[e.stage]?.done || STAGE_DEFS[e.stage]?.dead) return
      const end = i + 1 < h.length ? Date.parse(h[i + 1].at) : now
      const days = (end - Date.parse(e.at)) / DAY
      if (Number.isFinite(days) && days >= 0) (spans[e.stage] ||= []).push(days)
    })
  }
  const stageTime = ['lead', 'analyzing', 'offer', 'contract', 'rehab', 'listed', 'rented'].filter((s) => spans[s]?.length)
    .map((s) => ({ id: s, label: STAGE_DEFS[s].label, days: spans[s].reduce((a, b) => a + b, 0) / spans[s].length, n: spans[s].length }))
  const toContract = deals.map((d) => {
    const c = d.stageHistory.find((h) => h.stage === 'contract')
    return c ? (Date.parse(c.at) - Date.parse(d.createdAt)) / DAY : null
  }).filter((x) => x != null && x >= 0)

  const closings = deals.filter((d) => d.stage === 'contract' && d.contract?.closeOn)
    .map((d) => ({ d, closeOn: d.contract.closeOn, days: Math.round((Date.parse(d.contract.closeOn) - startOfDay(now)) / DAY), price: d.contract.price }))
    .sort((x, y) => x.closeOn.localeCompare(y.closeOn))
  const offersOut = deals.filter((d) => d.stage === 'offer' && d.offer?.price != null)
    .map((d) => ({ d, price: d.offer.price, days: Math.max(0, Math.round((startOfDay(now) - Date.parse(d.offer.at || d.updatedAt)) / DAY)) }))
    .sort((x, y) => y.days - x.days)
  return {
    funnel, won, lost, winRate, stageTime, closings, offersOut,
    daysToContract: toContract.length ? toContract.reduce((a, b) => a + b, 0) / toContract.length : null,
    bottleneck: stageTime.filter((s) => s.id !== 'lead').sort((x, y) => y.days - x.days)[0] || null,
  }
}
const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime() }
