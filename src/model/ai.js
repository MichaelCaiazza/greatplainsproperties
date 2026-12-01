// AI, pure parts: what we tell the model about a deal, and reading back what it says. The request itself goes
// through askAI() (src/storage/api.js) to the Worker's /api/ai, which picks the model. Pages never call a model
// provider directly.
//
// The model never does the math. The engine's numbers are handed over as facts, and the model's job is judgment:
// what a seasoned investor would worry about, what to ask the seller, what to do next.
import { usd, pct } from './fmt.js'
import { stageLabel, strategyLabel } from './schema.js'
import { VERDICTS } from './analyze.js'

export function dealBrief(deal, a) {
  const p = a.p, lk = deal.lookup || {}, pr = lk.property || {}
  const lines = [
    `Address: ${deal.address || 'unknown'}`,
    `Stage: ${stageLabel(deal.stage)}${deal.strategy ? `, planned as ${strategyLabel(deal.strategy)}` : ''}`,
    deal.source ? `Lead source: ${deal.source}` : '',
    `Price: ${usd(p.purchase)}${a.from.purchase === 'asking' ? ' (asking)' : ''}`,
    `Rehab budget: ${usd(p.rehab)}`,
    `After-repair value: ${usd(p.arv)}${a.from.arv === 'lookup' ? ' (automated estimate)' : ''}`,
    `Rent: ${usd(p.rent)}/mo${a.from.rent === 'lookup' ? ' (automated estimate)' : ''}`,
    pr.beds != null ? `Property: ${pr.beds} bd / ${pr.baths ?? '?'} ba, ${pr.sqft ?? '?'} sq ft, built ${pr.yearBuilt ?? 'unknown'}, ${pr.propertyType || 'type unknown'}` : '',
    pr.lastSalePrice ? `Last sold: ${usd(pr.lastSalePrice)} on ${String(pr.lastSaleDate || '').slice(0, 10)}` : '',
    pr.ownerOccupied === false ? 'Owner does not live there (absentee).' : '',
    lk.value?.low ? `Value range from comps: ${usd(lk.value.low)} to ${usd(lk.value.high)}` : '',
    lk.rent?.low ? `Rent range from comps: ${usd(lk.rent.low)} to ${usd(lk.rent.high)}` : '',
    '',
    `Engine verdict: ${VERDICTS[a.verdict].label}. ${a.summary}`,
    'Max offer by strategy (highest price that still hits the investor\'s targets):',
    ...a.strategies.map((s) => `- ${s.label}: ${!s.ready ? `needs ${s.missing.join(' and ')}` : s.maxOffer == null ? `no price works (${s.blocker || 'targets missed'})` : `${usd(s.maxOffer)}${s.at ? `; at the current price: ${s.at.headline}` : ''}`}`),
    a.stress.length ? `Stress tests for ${strategyLabel(a.focus)}: ${a.stress.map((t) => `${t.label} → ${usd(t.value)}${t.unit} (${t.pass ? 'still passes' : 'fails'})`).join('; ')}` : '',
    a.warnings.length ? `Flags: ${a.warnings.join(' ')}` : '',
    `Targets: cash flow ${usd(p.cashFlowTarget)}/mo, BRRRR cash left at most ${usd(p.maxCashLeft)}, buy & hold cash-on-cash ${pct(p.cocTarget)}, flip profit ${usd(p.flipProfitTarget)}, assignment fee ${usd(p.assignFeeTarget)}.`,
    deal.notes ? `\nInvestor's notes:\n${deal.notes.slice(0, 3000)}` : '',
  ]
  return lines.filter((l) => l !== '').join('\n')
}

const SYSTEM = `You are a seasoned real-estate investor reviewing a deal for a small investor in the American Midwest who does BRRRR, buy & hold, flips and wholesale.
The numbers below come from an underwriting engine and are correct; never recalculate them or invent new figures.
Your job is judgment: what the numbers don't show, the real risks, what to verify, and the next move.
Be specific to this property. Plain words, short sentences, no hype, no disclaimers.
Reply with JSON only, in this shape:
{"take": "one or two sentences: your honest overall read",
 "risks": ["up to 4 specific risks, most serious first"],
 "verify": ["up to 4 things to check or ask the seller before offering"],
 "next": "the single next step"}`

export function readDealRequest(deal, analysis) {
  return { system: SYSTEM, messages: [{ role: 'user', content: dealBrief(deal, analysis) }], max_tokens: 700 }
}

// The model's reply as sections. Models sometimes wrap JSON in prose or code fences; take the first {...} block.
// Anything unreadable comes back as plain text under `take`.
export function parseRead(text) {
  const raw = String(text || '').trim()
  const m = raw.match(/\{[\s\S]*\}/)
  if (m) {
    try {
      const j = JSON.parse(m[0])
      const list = (v) => (Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean).slice(0, 6) : [])
      return { take: String(j.take || '').trim(), risks: list(j.risks), verify: list(j.verify), next: String(j.next || '').trim() }
    } catch {}
  }
  return { take: raw.replace(/```\w*|```/g, '').trim(), risks: [], verify: [], next: '' }
}
