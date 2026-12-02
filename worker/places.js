// Where a property is, for the quick links: its map coordinates (for Street View) and its Redfin page. Neither has a
// link format that takes an address, so the Worker asks once and the app keeps the answer on the deal.
//   GET /api/places?address=…  →  { lat, lng, redfin }   (any of them null when not found)
// Coordinates come from OpenStreetMap's Nominatim (free; one request per lookup, with an identifying User-Agent as its
// policy asks); the Redfin page from Redfin's own address autocomplete.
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

// Redfin answers with "{}&&" before its JSON.
export function redfinFromAutocomplete(text) {
  try {
    const data = JSON.parse(String(text).replace(/^\{\}&&/, ''))
    const p = data?.payload
    const pick = p?.exactMatch || p?.sections?.flatMap((s) => s.rows || []).find((r) => /\/home\//.test(r?.url || ''))
    const url = pick?.url
    return typeof url === 'string' && url.startsWith('/') && /\/home\/\d+/.test(url) ? `https://www.redfin.com${url}` : null
  } catch { return null }
}

export async function redfinPage(address, fetchFn = fetch) {
  const url = `https://www.redfin.com/stingray/do/location-autocomplete?v=2&al=1&location=${encodeURIComponent(address)}`
  const r = await fetchFn(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; GreatPlainsProperties/1.0)', accept: 'application/json, text/plain, */*' } })
  return r.ok ? redfinFromAutocomplete(await r.text()) : null
}

export async function handlePlaces(request, url, fetchFn = fetch) {
  const address = String(url.searchParams.get('address') || '').trim().slice(0, 300)
  if (!address) return json({ error: 'No address given.' }, 400)
  const [geo, redfin] = await Promise.all([geocode(address, fetchFn).catch(() => null), redfinPage(address, fetchFn).catch(() => null)])
  return json({ lat: geo?.lat ?? null, lng: geo?.lng ?? null, redfin })
}
