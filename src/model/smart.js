// Smart features, pure parts: the rehab estimator, stale deals, reading a pasted listing, the offer draft, and the
// quick links for an address. The AI ones each have a plain rule-based version that runs first (and on its own when
// there's no AI, as in the preview); the AI refines it.
import { DEFAULTS, STAGE_DEFS } from './schema.js'
import { usd, parseNum, daysSince } from './fmt.js'

// ---- Rehab estimate ---------------------------------------------------------------------------------------------
export const REHAB_LEVELS = [['light', 'Light', 'rehabLight'], ['medium', 'Medium', 'rehabMedium'], ['heavy', 'Heavy', 'rehabHeavy']]
// Square feet × your $/sqft for the level, plus your older-house allowance for a house built before 1960, rounded up
// to $500. null without a size.
export function rehabEstimate({ sqft, yearBuilt } = {}, level, a = DEFAULTS) {
  const row = REHAB_LEVELS.find((l) => l[0] === level)
  if (!row || !(sqft > 0)) return null
  const rate = a[row[2]] ?? DEFAULTS[row[2]]
  const old = yearBuilt && yearBuilt < 1960 ? (a.oldHousePct ?? DEFAULTS.oldHousePct) : 0
  const amount = Math.ceil((sqft * rate * (1 + old / 100)) / 500) * 500
  return { amount, basis: `${sqft.toLocaleString('en-US')} sq ft × $${rate}${old ? ` + ${old}% for ${yearBuilt}` : ''}` }
}

// ---- Stale deals ------------------------------------------------------------------------------------------------
const lastMove = (d) => d.stageHistory?.at(-1)?.at || d.createdAt
// A deal you're working (not a lead, not closed or killed) that hasn't changed stage in `days`.
export function isStale(d, days = 14, now = Date.now()) {
  const st = STAGE_DEFS[d.stage]
  if (!st || d.stage === 'lead' || st.done || st.dead) return false
  return (daysSince(lastMove(d), now) ?? 0) >= days
}

// ---- Reading a pasted listing -----------------------------------------------------------------------------------
const STREET = /(\d{1,6}\s+(?:[NSEW]\.?\s+)?[A-Za-z0-9.' ]{2,40}?\s(?:St|Street|Ave|Avenue|Rd|Road|Dr|Drive|Ln|Lane|Ct|Court|Blvd|Boulevard|Pl|Place|Way|Ter|Terrace|Cir|Circle|Pkwy|Parkway|Hwy|Highway)\.?)(?:\s*,?\s*(?:#|Apt|Unit)\s*\w+)?(?:\s*,\s*([A-Za-z .]{2,30}))?(?:\s*,\s*([A-Z]{2})\b)?(?:\s+(\d{5}))?/
const num = (re, t) => { const m = t.match(re); return m ? parseNum(m[1]) : null }
// The plain reader: an address, a price and the house's basics from listing text, whatever site it came from.
export function readListing(text) {
  const t = String(text || '').replace(/ /g, ' ')
  const out = {}
  const m = t.match(STREET)
  if (m) out.address = [m[1].replace(/\s+/g, ' ').trim(), m[2]?.trim(), [m[3], m[4]].filter(Boolean).join(' ')].filter(Boolean).join(', ')
  const prices = [...t.matchAll(/\$\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?\s?[kKmM])\b/g)].map((x) => parseNum(x[1])).filter((n) => n >= 10000 && n < 20_000_000)
  if (prices.length) out.asking = prices[0]
  const beds = num(/(\d+(?:\.\d)?)\s*(?:bd|bds|beds?|bedrooms?)\b/i, t); if (beds != null) out.beds = beds
  const baths = num(/(\d+(?:\.\d)?)\s*(?:ba|baths?|bathrooms?)\b/i, t); if (baths != null) out.baths = baths
  const sqft = num(/(\d{1,2},?\d{3}|\d{3,4})\s*(?:sq\.?\s?ft|sqft|square feet|sf)\b/i, t); if (sqft != null) out.sqft = sqft
  const yb = num(/(?:built(?:\s+in)?|year built:?)\s*((?:18|19|20)\d{2})/i, t); if (yb != null) out.yearBuilt = yb
  const words = t.toLowerCase()
  const cond = /(gut|tear.?down|fire damage|foundation|major repair|needs everything|shell)/.test(words) ? 'heavy'
    : /(tlc|fixer|handyman|investor special|needs work|as.is|cosmetic)/.test(words) ? (/(cosmetic)/.test(words) ? 'light' : 'medium') : null
  if (cond) out.condition = cond
  return out
}
export const looksLikeListing = (text) => { const t = String(text || ''); return t.length > 60 || /\n/.test(t) || /\$\s?\d/.test(t) }

export function listingRequest(text) {
  return {
    system: `You read real-estate listings. Reply with JSON only: {"address": "street, city, state zip", "asking": number or null, "beds": number or null, "baths": number or null, "sqft": number or null, "yearBuilt": number or null, "condition": "light" | "medium" | "heavy" | null, "notes": "one or two short lines worth knowing: condition, tenants, access, motivation"}. condition is the rehab it likely needs. Use null for anything the text doesn't say. Never guess an address.`,
    messages: [{ role: 'user', content: String(text).slice(0, 6000) }], max_tokens: 300,
  }
}
export function parseListingReply(reply) {
  const m = String(reply || '').match(/\{[\s\S]*\}/)
  if (!m) return {}
  try {
    const j = JSON.parse(m[0]), out = {}
    if (typeof j.address === 'string' && /\d/.test(j.address)) out.address = j.address.trim().slice(0, 200)
    for (const k of ['asking', 'beds', 'baths', 'sqft', 'yearBuilt']) { const n = parseNum(j[k]); if (n != null && n > 0) out[k] = n }
    if (['light', 'medium', 'heavy'].includes(j.condition)) out.condition = j.condition
    if (typeof j.notes === 'string' && j.notes.trim()) out.notes = j.notes.trim().slice(0, 500)
    return out
  } catch { return {} }
}

// ---- Offer draft -----------------------------------------------------------------------------------------------
// The plain draft: a short, firm offer at the max offer for the plan (or the best strategy), ready to edit.
export function offerDraft(deal, a, { name = '', company = 'Great Plains Properties LLC' } = {}) {
  const sid = deal.strategy || a.best
  const s = a.strategies.find((x) => x.id === sid)
  const price = s?.maxOffer
  const street = String(deal.address || 'the property').split(',')[0]
  if (price == null) return null
  const cash = sid !== 'hold'
  return [
    `Subject: Offer on ${street}`,
    '',
    'Hi,',
    '',
    `Thank you for the time on ${street}. ${company} would like to offer ${usd(price)}${cash ? ', cash' : ''}, closing in ${cash ? '21' : '30'} days or on your timeline, with the property sold as-is.`,
    '',
    `The number reflects the work the house needs${a.p.rehab ? ` (about ${usd(a.p.rehab)} by our estimate)` : ''} and what similar homes nearby have sold for after repairs. We're ready to sign a purchase agreement this week and put down earnest money.`,
    '',
    'Happy to talk it through.',
    '',
    name || 'Michael',
    company,
  ].join('\n')
}
export function offerRequest(deal, a, draft) {
  return {
    system: 'You write short, professional real-estate offer emails for a small investor. Keep every number exactly as given. Plain, warm, confident; no pressure tactics, no exclamation marks. Under 160 words. Reply with the email only, starting with "Subject:".',
    messages: [{ role: 'user', content: `Improve this offer email for ${deal.address}. Seller context from my notes: ${String(deal.notes || 'none').slice(0, 800)}\n\n${draft}` }],
    max_tokens: 400,
  }
}

// ---- Quick links ----------------------------------------------------------------------------------------------
const q = (s) => encodeURIComponent(String(s || '').trim())
// "107 N Olive St, Leon, KS 67074" → { street, city, state, zip }
export function splitAddress(a) {
  const m = String(a || '').trim().match(/^(.+?),\s*([^,]+?),\s*([A-Za-z]{2})\.?(?:\s+(\d{5}))?(?:-\d{4})?(?:,\s*(?:USA|United States))?$/)
  return m ? { street: m[1].trim(), city: m[2].trim(), state: m[3].toUpperCase(), zip: m[4] || null } : null
}
const dash = (s) => String(s).trim().replace(/[#.,]/g, '').replace(/\s+/g, '-')
// Where each quick link goes. place: { lat, lng, redfin } once known (worker/places.js), else a sensible fallback.
export const LINK_URL = {
  zillow: (a) => `https://www.zillow.com/homes/${q(a).replace(/%20/g, '-')}_rb/`,
  redfin: (a, place) => place?.redfin || `https://www.google.com/search?q=${q(`site:redfin.com ${a}`)}`,
  realtor: (a) => {
    const p = splitAddress(a)
    if (p?.zip) return `https://www.realtor.com/realestateandhomes-detail/${dash(p.street)}_${dash(p.city)}_${p.state}_${p.zip}`
    if (p) return `https://www.realtor.com/realestateandhomes-search/${dash(p.city)}_${p.state}`
    return `https://www.google.com/search?q=${q(`site:realtor.com ${a}`)}`
  },
  maps: (a) => `https://www.google.com/maps/search/?api=1&query=${q(a)}`,
  streetview: (a, place) => (place?.lat != null && place?.lng != null
    ? `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${place.lat},${place.lng}`
    : `https://www.google.com/maps/search/?api=1&query=${q(a)}`),
}
// Which links still need the Worker to find the place first.
export const needsPlace = (k, place) => (k === 'redfin' && !place?.redfin) || (k === 'streetview' && (place?.lat == null || place?.lng == null))
