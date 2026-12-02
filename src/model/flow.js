// The stage flow on a deal: where it is on its road, the one next step (with a verb), and the numbers each step
// records. Taking a step returns a patch for the deal: the new stage plus what became known, so the deal fills itself
// in as it moves. Pure; the deal page shows it (src/ui/components/StageFlow.jsx).
import { STAGE_DEFS, stagesFor, moveStage, strategyLabel, STRATEGIES } from './schema.js'

const today = (now) => new Date(now).toISOString().slice(0, 10)
const plusDays = (now, n) => new Date(new Date(now).getTime() + n * 864e5).toISOString().slice(0, 10)
const round500 = (n) => (n == null ? null : Math.round(n / 500) * 500)
const maxOf = (a, id) => a?.strategies?.find((s) => s.id === id)?.maxOffer ?? null

// The road this deal is on. Before a strategy is chosen, the stages after the contract aren't known yet.
export function road(deal) {
  const r = stagesFor(deal.strategy)
  return deal.strategy ? r : [...r.slice(0, 4), '…']
}

// A field a step asks for. kind: money · date · strategy.
const F = (key, label, kind, def, hint) => ({ key, label, kind, def, hint })

// → { primary, secondary: [], back } for the deal's stage. Each step: { id, verb, to, title, fields, note? }.
export function stepsFor(deal, a, now = Date.now()) {
  const plan = deal.strategy || a?.best || null
  const arv = a?.p?.arv ?? null, rent = a?.p?.rent ?? null
  const r = stagesFor(deal.strategy)
  const i = r.indexOf(deal.stage)
  const back = i > 0 ? { id: 'back', verb: `Back to ${STAGE_DEFS[r[i - 1]].label}`, to: r[i - 1], fields: [] } : null
  const s = (id, verb, to, fields = [], title = verb, note) => ({ id, verb, to, fields, title, note })
  switch (deal.stage) {
    case 'lead': return { primary: s('analyze', 'Advance to Analyzing', 'analyzing'), secondary: [], back: null }
    case 'analyzing': {
      const def = round500(maxOf(a, plan)) ?? deal.asking
      return { primary: s('offer', 'Make offer', 'offer', [F('offerPrice', 'Offer price', 'money', def, plan ? `Max offer for ${strategyLabel(plan)}` : null), F('offerDate', 'Date', 'date', today(now))], 'Make an offer'), secondary: [], back }
    }
    case 'offer': return {
      primary: s('accept', 'Offer accepted', 'contract', [
        F('contractPrice', 'Contract price', 'money', deal.offer?.price ?? deal.asking),
        F('closeOn', 'Closing date', 'date', plusDays(now, 30)),
        F('strategy', 'Strategy', 'strategy', plan, 'Sets the stages after the contract'),
      ], 'Offer accepted'),
      secondary: [
        s('revise', 'Revise offer', 'offer', [F('offerPrice', 'New offer price', 'money', deal.offer?.price ?? null), F('offerDate', 'Date', 'date', today(now))]),
        s('rejected', 'Offer rejected', 'analyzing', [], 'Offer rejected', 'Back to Analyzing. The offer stays in the history.'),
      ],
      back,
    }
    case 'contract': return deal.strategy === 'wholesale'
      ? { primary: s('assign', 'Assign contract', 'assigned', [F('assignFee', 'Assignment fee', 'money', null)]), secondary: [], back }
      : { primary: s('close', 'Close on purchase', 'rehab', [F('purchase', 'Purchase price', 'money', deal.contract?.price ?? deal.inputs.purchase ?? deal.asking), F('closedOn', 'Closed on', 'date', today(now))], 'Close on the purchase'), secondary: [], back }
    case 'rehab': return deal.strategy === 'flip'
      ? { primary: s('list', 'List for sale', 'listed', [F('listPrice', 'List price', 'money', round500(arv)), F('rehabCost', 'Rehab cost, actual', 'money', deal.inputs.rehab ?? null)]), secondary: [], back }
      : { primary: s('rent', 'Mark rented', 'rented', [F('rentActual', 'Rent', 'money', rent, 'per month'), F('rehabCost', 'Rehab cost, actual', 'money', deal.inputs.rehab ?? null)]), secondary: [], back }
    case 'rented': return deal.strategy === 'brrrr'
      ? { primary: s('refi', 'Refinanced', 'refinanced', [F('appraisal', 'Appraised value', 'money', round500(arv))]), secondary: [], back }
      : { primary: s('own', 'Mark owned', 'owned'), secondary: [], back }
    case 'refinanced': return { primary: s('own', 'Mark owned', 'owned'), secondary: [], back }
    case 'listed': return { primary: s('sold', 'Sold', 'sold', [F('salePrice', 'Sale price', 'money', deal.listPrice ?? round500(arv))]), secondary: [], back }
    case 'killed': { // back to where it was declined
      const was = [...(deal.stageHistory || [])].reverse().find((h) => h.stage !== 'killed' && STAGE_DEFS[h.stage])?.stage || 'lead'
      return { primary: s('restore', `Restore to ${was === 'lead' ? 'Leads' : STAGE_DEFS[was].label}`, was), secondary: [], back: null }
    }
    default: return { primary: null, secondary: [], back }
  }
}

// Take a step: → a patch for deal/update. values: what the person entered (blank fields fall back to defaults).
export function applyStep(deal, step, values = {}, now = Date.now()) {
  const v = Object.fromEntries(step.fields.map((f) => [f.key, values[f.key] ?? f.def ?? null]))
  const at = new Date(now).toISOString()
  let d = { ...deal, inputs: { ...deal.inputs }, actuals: { ...deal.actuals } }
  const money = (k) => (typeof v[k] === 'number' && v[k] >= 0 ? v[k] : null)
  switch (step.id) {
    case 'offer': case 'revise':
      if (money('offerPrice') != null) d.offer = { price: money('offerPrice'), at: v.offerDate || today(now), status: 'open' }
      break
    case 'accept':
      if (STRATEGIES.some((x) => x.id === v.strategy)) d.strategy = v.strategy
      if (money('contractPrice') != null) d.inputs.purchase = money('contractPrice')
      d.contract = { price: money('contractPrice'), closeOn: v.closeOn || null, closedOn: null }
      if (d.offer) d.offer = { ...d.offer, status: 'accepted' }
      break
    case 'rejected': if (d.offer) d.offer = { ...d.offer, status: 'rejected' }; break
    case 'close':
      if (money('purchase') != null) d.actuals.purchase = money('purchase')
      d.contract = { ...(d.contract || { price: null, closeOn: null }), closedOn: v.closedOn || today(now) }
      break
    case 'assign': if (money('assignFee') != null) d.actuals.assignFee = money('assignFee'); break
    case 'list': if (money('listPrice') != null) d.listPrice = money('listPrice'); if (money('rehabCost') != null) d.actuals.rehab = money('rehabCost'); break
    case 'rent': if (money('rentActual') != null) d.actuals.rent = money('rentActual'); if (money('rehabCost') != null) d.actuals.rehab = money('rehabCost'); break
    case 'refi': if (money('appraisal') != null) d.actuals.arv = money('appraisal'); break
    case 'sold': if (money('salePrice') != null) d.actuals.salePrice = money('salePrice'); break
    case 'restore': d.killedReason = ''; break
  }
  if (step.to !== deal.stage) d = moveStage(d, step.to, at)
  const keys = ['stage', 'stageHistory', 'strategy', 'inputs', 'actuals', 'offer', 'contract', 'listPrice', 'killedReason']
  return Object.fromEntries(keys.filter((k) => d[k] !== deal[k]).map((k) => [k, d[k]]))
}

// Jump straight to a stage on the road (clicking the track): the stage only, no numbers.
export function jumpTo(deal, stage, now = Date.now()) {
  const d = moveStage(deal, stage, new Date(now).toISOString())
  return { stage: d.stage, stageHistory: d.stageHistory, strategy: d.strategy }
}

// One line under the track: the offer, the contract, the closing.
export function dealStatusLine(deal, now = Date.now()) {
  const out = []
  if (deal.offer?.price != null && ['offer', 'analyzing'].includes(deal.stage)) {
    const off = deal.asking ? Math.round((1 - deal.offer.price / deal.asking) * 100) : null
    out.push(`${deal.offer.status === 'rejected' ? 'Rejected offer' : 'Offer'} $${deal.offer.price.toLocaleString('en-US')}${off != null && off > 0 ? `, ${off}% under asking` : ''}`)
  }
  if (deal.contract?.closeOn && deal.stage === 'contract') {
    const days = Math.round((Date.parse(deal.contract.closeOn) - Date.parse(today(now))) / 864e5) // calendar days
    out.push(`Closing ${new Date(deal.contract.closeOn + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} · ${days < 0 ? `${-days} days past` : days === 0 ? 'today' : `in ${days} days`}`)
  }
  if (deal.listPrice != null && deal.stage === 'listed') out.push(`Listed at $${deal.listPrice.toLocaleString('en-US')}`)
  return out.join(' · ')
}
