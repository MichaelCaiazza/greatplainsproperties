// The scope of work: the rehab scope turned into a document contractors can bid on. Every line says what to do
// (the spec for a refresh or a replace), roughly how much, and any note of yours, grouped by area of the house, with
// standard job terms and a bid block to fill in. Your budget per line shows only if you choose (contractors
// usually bid without seeing it). Pure; laid out by src/ui/components/ScopeOfWork.jsx.
import { houseOf } from './schema.js'
import { AREAS, SPECS, CONDITIONS } from './rehab.js'

const COND = Object.fromEntries(CONDITIONS)

export const TERMS = [
  'Contractor supplies all labor, materials, tools and equipment unless a line says otherwise. The owner selects colors and finishes.',
  'All work to code. Contractor pulls the permits the work needs; permit costs are included in the bid.',
  'Contractor is licensed and insured, with a certificate of insurance provided before work starts.',
  'Site is left broom-clean daily. Debris removal and dumpster are included in the bid.',
  'Any change to this scope or price is agreed in writing before the work is done.',
  'Payment in draws for completed, inspected work, each with a lien waiver. No payment up front for labor.',
  'Quantities are estimates from the property records; contractor confirms measurements at the walkthrough.',
]

function qtyText(l, house) {
  if (l.unit === 'sqft') return house.sqft ? `About ${Number(house.sqft).toLocaleString('en-US')} sq ft of living area` : 'Measure on site'
  if (l.unit === 'each') return `${l.qty} ${l.qty === 1 ? 'bathroom' : 'bathrooms'}`
  return ''
}

export function sowData(deal, scope, { contact = {}, now = new Date() } = {}) {
  const [street, ...rest] = String(deal.address || 'Untitled property').split(',').map((x) => x.trim())
  const house = houseOf(deal)
  const wo = deal.workOrder || {}
  const lines = (scope?.lines || []).filter((l) => l.condition && l.condition !== 'good')
  let n = 0
  const groups = AREAS.map(([id, label]) => ({
    id, label,
    lines: lines.filter((l) => (SPECS[l.key]?.area || 'interior') === id).map((l) => ({
      n: ++n, key: l.key, label: l.label, work: COND[l.condition], spec: SPECS[l.key]?.[l.condition] || '',
      qty: qtyText(l, house), note: deal.scope?.[l.key]?.note || '', budget: l.amount ?? null,
    })),
  })).filter((g) => g.lines.length)
  const budget = lines.reduce((t, l) => t + (l.amount || 0), 0)
  return {
    street, place: rest.join(', '),
    facts: [house.beds != null && `${house.beds} bed`, house.baths != null && `${house.baths} bath`, house.sqft != null && `${Number(house.sqft).toLocaleString('en-US')} sq ft`, house.yearBuilt && `Built ${house.yearBuilt}`].filter(Boolean),
    date: now.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
    owner: { company: contact.company || 'Great Plains Properties LLC', name: contact.name || '', phone: contact.phone || '', email: contact.email || '' },
    access: wo.access || '', start: wo.start || null, weeks: wo.weeks ?? null, notes: wo.notes || '',
    showBudget: !!wo.showBudget, budget,
    groups, count: n,
    terms: TERMS,
    fileName: `${street.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'property'}-scope-of-work`,
  }
}
