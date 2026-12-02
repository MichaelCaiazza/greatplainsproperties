// Where a property is, for the quick links: its map coordinates (for Street View) and its Realtor.com page. Neither has
// a link format that takes an address, so the Worker asks once and the app keeps the answer on the deal.
//   GET /api/places?address=…  →  { lat, lng, realtor }   (any of them null when not found)
// Coordinates come from OpenStreetMap's Nominatim (free; one request per lookup, with an identifying User-Agent as its
// policy asks); the Realtor.com page from Realtor.com's own address suggestions (its page is keyed by a property ID).
// Redfin blocks its address search from apps, so its button jumps through a search instead (src/model/smart.js).
const UA = 'GreatPlainsProperties/1.0 (deal analysis; contact via mike.caiazza13@gmail.com)'
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json;charset=UTF-8', 'cache-control': 'no-store' } })

export async function geocode(address, fetchFn = fetch) {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=us&q=${encodeURIComponent(address)}`
  const r = await fetchFn(url, { headers: { 'user-agent': UA, accept: 'application/json' } })
  if (!r.ok) return null
  const list = await r.json().catch(() => [])
  const hit = Array.isArray(list) ? list[0] : null
  const lat = Number(hit?.lat), lng = Number(hit?.lon)
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null
}

// The first address suggestion whose house number matches → its Realtor.com page (realestateandhomes-detail/M<id>).
export function realtorFromSuggest(data, address) {
  const num = String(address).trim().match(/^\d+/)?.[0]
  const hit = (data?.autocomplete || []).find((s) => s?.area_type === 'address' && /^\d{6,}$/.test(String(s.mpr_id || '')) && (!num || String(s.line || '').startsWith(num + ' ')))
  return hit ? `https://www.realtor.com/realestateandhomes-detail/M${hit.mpr_id}` : null
}

export async function realtorPage(address, fetchFn = fetch) {
  const url = `https://parser-external.geo.moveaws.com/suggest?input=${encodeURIComponent(address)}&client_id=rdc-home&limit=3&area_types=address`
  const r = await fetchFn(url, { headers: { 'user-agent': UA, accept: 'application/json' } })
  return r.ok ? realtorFromSuggest(await r.json().catch(() => null), address) : null
}

export async function handlePlaces(request, url, fetchFn = fetch) {
  const address = String(url.searchParams.get('address') || '').trim().slice(0, 300)
  if (!address) return json({ error: 'No address given.' }, 400)
  const [geo, realtor] = await Promise.all([geocode(address, fetchFn).catch(() => null), realtorPage(address, fetchFn).catch(() => null)])
  return json({ lat: geo?.lat ?? null, lng: geo?.lng ?? null, realtor })
}
