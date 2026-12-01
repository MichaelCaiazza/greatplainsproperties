// Fast capture: a lead said out loud ("1427 North Sample Avenue, Wichita, asking 79 thousand, needs a roof") and a
// photographed list, mailer or flyer read into several leads. Pure; the Worker transcribes and reads the photo
// (worker/capture.js), the add bar shows what came back (src/ui/components/Capture.jsx).
import { readListing } from './smart.js'
import { parseNum } from './fmt.js'
import { SOURCES } from './schema.js'

// Towns around Wichita, so a spoken address without commas still gets its city (and Kansas).
const TOWNS = ['Wichita', 'Andover', 'Derby', 'Haysville', 'Park City', 'Bel Aire', 'Maize', 'Goddard', 'Valley Center', 'Augusta', 'El Dorado',
  'Newton', 'Hutchinson', 'Mulvane', 'Rose Hill', 'Clearwater', 'Cheney', 'Kechi', 'Towanda', 'Wellington', 'Winfield', 'Colwich', 'Bentley', 'Sedgwick', 'Halstead']
const ONES = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 }
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 }
const SUFFIX = { avenue: 'Ave', street: 'St', road: 'Rd', drive: 'Dr', lane: 'Ln', court: 'Ct', boulevard: 'Blvd', place: 'Pl', terrace: 'Ter', circle: 'Cir', parkway: 'Pkwy', highway: 'Hwy' }
const DIR = { north: 'N', south: 'S', east: 'E', west: 'W' }
const SPOKEN_SOURCE = [
  [/driving for dollars|drove by|driving by/i, 'Driving for dollars'], [/\bmls\b|realtor|agent listing|listed with an agent/i, 'MLS / agent'],
  [/wholesaler|wholesale deal/i, 'Wholesaler'], [/direct mail|mailer|letter came back/i, 'Direct mail'], [/\bfsbo\b|for sale by owner/i, 'FSBO'],
  [/auction/i, 'Auction'], [/probate/i, 'Probate'], [/pre.?foreclosure|foreclosure/i, 'Pre-foreclosure'], [/referr(al|ed)/i, 'Referral'],
]

// "seventy nine thousand", "a hundred and five thousand", "79 thousand", "1.2 million" → numbers in digits
export function wordsToNumbers(text) {
  let t = String(text || '').replace(/(\d)-(\d)/g, '$1$2')
  t = t.replace(/\b((?:(?:a|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|and)[\s-]+)*(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred))\b/gi, (m) => {
    let n = 0, cur = 0
    for (const w of m.toLowerCase().split(/[\s-]+/)) {
      if (w === 'and') continue
      if (w === 'a') { cur = cur || 1; continue }
      if (w in ONES) cur += ONES[w]
      else if (w in TENS) cur += TENS[w]
      else if (w === 'hundred') cur = (cur || 1) * 100
    }
    n += cur
    return String(n)
  })
  // "79 thousand" → $79,000 · "1.2 million" → $1,200,000
  t = t.replace(/\$?\b(\d+(?:\.\d+)?)\s*(thousand|grand|k)\b/gi, (_, d) => `$${Math.round(parseFloat(d) * 1000).toLocaleString('en-US')}`)
  t = t.replace(/\$?\b(\d+(?:\.\d+)?)\s*million\b/gi, (_, d) => `$${Math.round(parseFloat(d) * 1e6).toLocaleString('en-US')}`)
  return t
}

// A spoken lead → { address?, asking?, source?, notes?, beds?, baths?, sqft?, condition? }
export function spokenLead(text) {
  const raw = String(text || '').trim()
  if (!raw) return {}
  let t = wordsToNumbers(raw)
  // "asking 79,000" / "priced at 79000" / "for 79,000": a bare amount after a price word becomes a dollar amount
  t = t.replace(/\b(asking|ask|asks|price|priced at|listed at|list price|wants|for)\s+(?:is\s+|of\s+|about\s+|around\s+)?(\d{2,3},\d{3}|\d{5,7})\b/gi, (_, w, d) => `${w} $${d}`)
  t = t.replace(/\b(\d+)\s+(north|south|east|west)\b/gi, (_, n, d) => `${n} ${DIR[d.toLowerCase()]}`)
  t = t.replace(/\b(avenue|street|road|drive|lane|court|boulevard|place|terrace|circle|parkway|highway)\b/gi, (w) => SUFFIX[w.toLowerCase()])
  // A known town right after the street gets the commas speech leaves out.
  const town = TOWNS.find((c) => new RegExp(`\\b(St|Ave|Rd|Dr|Ln|Ct|Blvd|Pl|Ter|Cir|Pkwy|Hwy)\\.?,?\\s+(?:in\\s+)?${c}\\b`, 'i').test(t))
  if (town) t = t.replace(new RegExp(`\\b(St|Ave|Rd|Dr|Ln|Ct|Blvd|Pl|Ter|Cir|Pkwy|Hwy)\\.?,?\\s+(?:in\\s+)?${town}\\b(?:,?\\s*(?:Kansas|KS)\\b)?`, 'i'), `$1, ${town}, KS`)
  const got = readListing(t)
  const out = { ...got }
  if (got.address) out.address = got.address.replace(/\b(\w)/g, (c) => c.toUpperCase()).replace(/, Ks\b/, ', KS')
  for (const [re, src] of SPOKEN_SOURCE) if (re.test(raw)) { out.source = src; break }
  if (out.source && !SOURCES.includes(out.source)) delete out.source
  // Whatever's left after the address and price is the note.
  let rest = t
  const m = rest.match(/\d{1,6}\s+(?:[NSEW]\.?\s+)?[A-Za-z0-9.' ]{2,40}?\s(?:St|Ave|Rd|Dr|Ln|Ct|Blvd|Pl|Way|Ter|Cir|Pkwy|Hwy)\.?(?:,\s*[A-Za-z .]+?,\s*KS)?/)
  if (m) rest = rest.replace(m[0], '')
  rest = rest.replace(/(?:\b(?:(?:the\s+)?(?:owner|seller)\s+)?(?:is\s+)?(?:asking|ask|asks|price|priced at|listed at|list price|wants|for)\s*(?:is\s+|of\s+|about\s+|around\s+)?)?\$\s?[\d,]+(?:\.\d+)?/gi, '')
  rest = rest.replace(/^(?:\s*(?:okay|ok|so|um|uh|alright|all right|new lead|lead)\b[\s,.:]*)+/i, '')
  rest = rest.replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, '').replace(/\s*[,.;]\s*[,.;]+/g, '.').replace(/\s{2,}/g, ' ')
  if (rest.length >= 4) out.notes = rest.charAt(0).toUpperCase() + rest.slice(1)
  return out
}

// ---- A photographed list, mailer or flyer ----
export function scanPrompt() {
  return `This photo shows one or more properties for sale: a printed list, a wholesaler's email, a mailer, a flyer or a sign. ` +
    `List every property you can read. Reply with JSON only, no other text: ` +
    `{"properties": [{"address": "street, city, state zip as written", "asking": number or null, "beds": number or null, "baths": number or null, "sqft": number or null, "notes": "a few words: condition, ARV or rent if stated, tenant, anything notable"}]}. ` +
    `Copy addresses exactly as written; never invent or complete one. Skip anything without a street address. If there are none, reply {"properties": []}.`
}

export function parseScanReply(text) {
  const s = String(text || '')
  const m = s.match(/\{[\s\S]*\}/) || s.match(/\[[\s\S]*\]/)
  if (!m) return []
  let data
  try { data = JSON.parse(m[0]) } catch {
    try { data = JSON.parse(m[0].replace(/,\s*([}\]])/g, '$1')) } catch { return [] }
  }
  const list = Array.isArray(data) ? data : Array.isArray(data?.properties) ? data.properties : []
  const n = (v) => { const x = typeof v === 'number' ? v : parseNum(v); return Number.isFinite(x) && x > 0 ? x : null }
  const seen = new Set()
  return list.map((p) => ({
    address: String(p?.address || '').replace(/\s+/g, ' ').trim(),
    asking: (() => { const x = n(p?.asking); return x != null && x >= 1000 ? x : null })(),
    beds: n(p?.beds), baths: n(p?.baths), sqft: (() => { const x = n(p?.sqft); return x != null && x >= 200 && x < 20000 ? x : null })(),
    notes: String(p?.notes || '').trim().slice(0, 300),
  }))
    .filter((p) => /^\d{1,6}\s+\S/.test(p.address))
    .filter((p) => { const k = p.address.toLowerCase().replace(/[^a-z0-9]/g, ''); if (seen.has(k)) return false; seen.add(k); return true })
    .slice(0, 40)
}

// ---- Audio in the browser: a recording → 16 kHz mono WAV in base64 for Whisper ----
export function encodeWav(samples, rate = 16000) {
  const n = samples.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf)
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)) }
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true)
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) { const x = Math.max(-1, Math.min(1, samples[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true) }
  return new Uint8Array(buf)
}
export function toBase64(bytes) {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
