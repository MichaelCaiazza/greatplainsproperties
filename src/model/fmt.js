// Numbers in and out. Stored values are plain numbers (or null for "not given"); these turn them into text and back.

// "$125,000", "-$4,200", "—" for nothing. `k` shortens to "$125k" for tight spots (cards, the board).
export function usd(n, { k = false } = {}) {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—'
  const sign = n < 0 ? '-' : ''
  const a = Math.abs(n)
  if (k && a >= 1000) {
    const v = a >= 1_000_000 ? `${trim(a / 1_000_000, 2)}M` : `${trim(a / 1000, a >= 100_000 ? 0 : 1)}k`
    return `${sign}$${v}`
  }
  return `${sign}$${Math.round(a).toLocaleString('en-US')}`
}
const trim = (v, d) => String(Number(v.toFixed(d)))

export function pct(n, d = 1) {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—'
  return `${Number(n.toFixed(d)).toLocaleString('en-US')}%`
}

export function ratio(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—'
  return n.toFixed(2)
}

// What someone typed into a number box: "125,000", "$125k", "7.25%", "1.2m". Blank or unreadable → null.
export function parseNum(v) {
  if (v === null || v === undefined) return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  let s = String(v).trim().toLowerCase().replace(/[$,%\s]/g, '')
  if (!s) return null
  let mult = 1
  if (s.endsWith('k')) { mult = 1000; s = s.slice(0, -1) } else if (s.endsWith('m')) { mult = 1_000_000; s = s.slice(0, -1) }
  if (!/^-?\d*\.?\d+$/.test(s)) return null
  return parseFloat(s) * mult
}

// A number as it should sit in an input box while you edit it: no $ or %, commas kept for big numbers.
export function editText(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return ''
  return Math.abs(n) >= 1000 && Number.isInteger(n) ? n.toLocaleString('en-US') : String(n)
}

export function shortDate(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
}

export function daysSince(iso, now = Date.now()) {
  const t = new Date(iso).getTime()
  return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / 86_400_000)) : null
}
