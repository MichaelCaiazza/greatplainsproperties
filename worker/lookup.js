// Address lookup through RentCast: property record, rent estimate with comps, value estimate with comps.
// Three calls per lookup. Results are cached for 30 days per address, and the month's call count is kept so
// Settings can show what's left of the plan.
//
// The key: a RENTCAST_KEY Worker secret if set (the locked-down option), otherwise the one saved from Settings,
// which is stored encrypted and never sent back to the browser.
import { seal, unseal } from './sign.js'

const CACHE_DAYS = 30
export const monthKey = (now = Date.now()) => new Date(now).toISOString().slice(0, 7)

// Server-only rows, one table: rentcast_key, rentcast_usage, cache:<address>
export const kv = (env, email) => ({
  async get(key) { const r = await env.DB.prepare('SELECT value, updated_at FROM server_kv WHERE user_email = ? AND key = ?').bind(email, key).first(); return r || null },
  async put(key, value, now = Date.now()) {
    await env.DB.prepare('INSERT INTO server_kv (user_email, key, value, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_email, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at').bind(email, key, value, now).run()
  },
  async del(key) { await env.DB.prepare('DELETE FROM server_kv WHERE user_email = ? AND key = ?').bind(email, key).run() },
})

export async function rentcastKey(env, store) {
  if (env.RENTCAST_KEY) return { key: env.RENTCAST_KEY, fromEnv: true }
  const row = await store.get('rentcast_key')
  if (!row) return { key: null, fromEnv: false }
  if (row.value.startsWith('plain:')) return { key: row.value.slice(6), fromEnv: false }
  try { return { key: await unseal(env, row.value), fromEnv: false } } catch { return { key: null, fromEnv: false } }
}
// Encrypted with TOKEN_KEY when that secret is set; otherwise kept as is, server-side only, as DealDesk does.
export const saveRentcastKey = async (env, store, key) => (key ? store.put('rentcast_key', env.TOKEN_KEY ? await seal(env, key) : `plain:${key}`) : store.del('rentcast_key'))
export async function usage(store, now = Date.now()) {
  const row = await store.get('rentcast_usage')
  let u = { month: monthKey(now), calls: 0 }
  try { if (row) u = JSON.parse(row.value) } catch {}
  return u.month === monthKey(now) ? u : { month: monthKey(now), calls: 0 }
}
export const mask = (k) => (k ? `${'•'.repeat(6)}${k.slice(-4)}` : null)

const cacheKey = (address) => 'cache:' + address.toLowerCase().replace(/\s+/g, ' ').trim()

// What the app gets back. Field names are the app's own, so the app doesn't care which data service answered.
export function shape(address, prop, rent, val) {
  const p0 = Array.isArray(prop) ? prop[0] : null
  const last = (o) => (o && typeof o === 'object' ? Object.values(o).slice(-1)[0] : null)
  const comps = (list, sold) => (list || []).slice(0, 6).map((c) => ({
    address: c.formattedAddress, price: c.price, beds: c.bedrooms, baths: c.bathrooms, sqft: c.squareFootage,
    distance: c.distance != null ? Math.round(c.distance * 100) / 100 : null, ...(sold ? { date: (c.removedDate || c.lastSeenDate || '').slice(0, 10) || null } : {}),
  }))
  return {
    address: p0?.formattedAddress || address,
    property: p0 ? {
      beds: p0.bedrooms ?? null, baths: p0.bathrooms ?? null, sqft: p0.squareFootage ?? null, lotSize: p0.lotSize ?? null,
      yearBuilt: p0.yearBuilt ?? null, propertyType: p0.propertyType ?? null,
      lastSalePrice: p0.lastSalePrice ?? null, lastSaleDate: p0.lastSaleDate ? String(p0.lastSaleDate).slice(0, 10) : null,
      propertyTaxes: last(p0.propertyTaxes)?.total ?? null, taxAssessment: last(p0.taxAssessments)?.value ?? null,
      owner: p0.owner?.names?.[0] ?? null, ownerOccupied: p0.ownerOccupied ?? null,
      lat: p0.latitude ?? val?.latitude ?? null, lng: p0.longitude ?? val?.longitude ?? null,
    } : null,
    rent: rent ? { estimate: rent.rent ?? null, low: rent.rentRangeLow ?? null, high: rent.rentRangeHigh ?? null, comps: comps(rent.comparables, false) } : null,
    value: val ? { estimate: val.price ?? null, low: val.priceRangeLow ?? null, high: val.priceRangeHigh ?? null, comps: comps(val.comparables, true) } : null,
  }
}

export async function lookup(env, store, body, fetchFn = (...x) => fetch(...x), now = Date.now()) {
  const address = String(body?.address || '').trim().slice(0, 300)
  if (!address) return { status: 400, body: { error: 'No address given.' } }
  if (!body.force) {
    const hit = await store.get(cacheKey(address))
    if (hit && now - hit.updated_at < CACHE_DAYS * 86400_000) {
      try { return { status: 200, body: { ...JSON.parse(hit.value), cached: true, fetchedAt: hit.updated_at } } } catch {}
    }
  }
  const { key } = await rentcastKey(env, store)
  if (!key) return { status: 400, body: { error: 'Add a RentCast API key in Settings to look addresses up.', needsKey: true } }

  const headers = { 'X-Api-Key': key, accept: 'application/json' }
  const q = encodeURIComponent(address)
  const errors = []
  let calls = 0
  const call = async (path, label) => {
    try {
      const r = await fetchFn(`https://api.rentcast.io/v1/${path}`, { headers })
      calls++
      if (r.status === 401) { errors.push('RentCast turned the API key down.'); return null }
      if (r.status === 429) { errors.push('RentCast’s rate limit was reached. Try again in a minute.'); return null }
      if (r.status === 404) return null
      if (!r.ok) { errors.push(`${label}: RentCast answered ${r.status}`); return null }
      return await r.json()
    } catch (e) { errors.push(`${label}: ${String(e).slice(0, 80)}`); return null }
  }
  const prop = await call(`properties?address=${q}`, 'Property')
  // The property's own attributes make the estimates more accurate. (Don't pass compCount: it changes which comps the
  // estimate is built from, not just how many come back.)
  const p0 = Array.isArray(prop) ? prop[0] : null
  const attrs = p0 ? [['propertyType', p0.propertyType], ['bedrooms', p0.bedrooms], ['bathrooms', p0.bathrooms], ['squareFootage', p0.squareFootage]]
    .filter(([, v]) => v != null).map(([k, v]) => `&${k}=${encodeURIComponent(v)}`).join('') : ''
  const [rent, val] = await Promise.all([call(`avm/rent/long-term?address=${q}${attrs}`, 'Rent'), call(`avm/value?address=${q}${attrs}`, 'Value')])

  const u = await usage(store, now)
  u.calls += calls
  await store.put('rentcast_usage', JSON.stringify(u), now)

  const out = shape(address, prop, rent, val)
  if (!out.property && !out.rent && !out.value) return { status: 502, body: { error: errors[0] || 'RentCast found nothing for that address.', calls: u.calls } }
  await store.put(cacheKey(address), JSON.stringify(out), now)
  return { status: 200, body: { ...out, cached: false, fetchedAt: now, errors, calls: u.calls } }
}
