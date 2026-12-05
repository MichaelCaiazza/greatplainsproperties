// A Google Street View photo of the front of a property, for the deal report.
//   GET /api/streetview?address=…&lat=&lng=  →  the JPEG, or 404 when Google has no Street View there
// Needs the secret GOOGLE_MAPS_KEY (a Google Maps Platform key with the Street View Static API on). Without it: 404
// with { off: true }, and the report simply leaves the photo out. The key never leaves the Worker.
// Google is asked about the address first (the metadata call is free and says whether imagery exists), then for the
// photo. Given an address, Google turns the camera toward that house. Images are licensed for display with Google's
// credit (the report prints "Street View © Google" under it) and are not stored: each report asks again.
const META = 'https://maps.googleapis.com/maps/api/streetview/metadata'
const IMAGE = 'https://maps.googleapis.com/maps/api/streetview'
const none = (data) => new Response(JSON.stringify(data), { status: 404, headers: { 'content-type': 'application/json;charset=UTF-8', 'cache-control': 'no-store' } })

// Where to point the camera: the address when there is one (Google faces the house), else the coordinates.
export function streetViewLocation(url) {
  const address = String(url.searchParams.get('address') || '').trim().slice(0, 300)
  const lat = Number(url.searchParams.get('lat')), lng = Number(url.searchParams.get('lng'))
  const coords = url.searchParams.get('lat') && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? `${lat},${lng}` : ''
  return address || coords
}

export async function handleStreetView(request, env, url, fetchFn = fetch) {
  const key = env.GOOGLE_MAPS_KEY
  if (!key) return none({ off: true, error: 'Street View is not set up (GOOGLE_MAPS_KEY).' })
  const location = streetViewLocation(url)
  if (!location) return none({ error: 'No address given.' })
  const q = `location=${encodeURIComponent(location)}&source=outdoor&key=${encodeURIComponent(key)}`
  const meta = await fetchFn(`${META}?${q}`).then((r) => r.json()).catch(() => null)
  if (meta?.status !== 'OK') return none({ error: 'No Street View here.', status: meta?.status || 'ERROR' })
  const img = await fetchFn(`${IMAGE}?size=640x400&fov=80&pitch=5&return_error_code=true&${q}`)
  if (!img.ok) return none({ error: 'No Street View here.', status: img.status })
  return new Response(img.body, { headers: { 'content-type': img.headers.get('content-type') || 'image/jpeg', 'cache-control': 'private, max-age=86400' } })
}
