// The Worker's features beyond sync. Each needs the hosted app; offline or local-only they say so plainly.
import { api, hosted } from './cloud.js'

const needHost = () => { if (!hosted()) { const e = new Error('This works once the app is deployed, not in a local copy.'); e.local = true; throw e } }

export async function lookupAddress(address, force = false) {
  needHost()
  return api('lookup', { method: 'POST', body: JSON.stringify({ address, force }) })
}
export async function getKeys() { needHost(); return api('keys') }
export async function saveRentcast(key) { needHost(); return api('keys', { method: 'PUT', body: JSON.stringify({ rentcast: key }) }) }

// Every AI feature asks through here; the Worker picks the model.
export async function askAI({ system, messages, max_tokens }) {
  needHost()
  return api('ai', { method: 'POST', body: JSON.stringify({ system, messages, max_tokens }) })
}
export async function testAI() { needHost(); return api('ai/test') }

// Property photos (worker/photos.js). Shrunk in the browser first: the longest side to 1600 px as JPEG, which keeps
// uploads fast on a phone and is plenty for the vision model.
export async function shrinkPhoto(file, max = 1600) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null)
  if (!bmp) return file
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close?.()
  return new Promise((res) => c.toBlob((b) => res(b || file), 'image/jpeg', 0.82))
}
export async function uploadPhoto(dealId, file) {
  needHost()
  const blob = await shrinkPhoto(file)
  const r = await fetch(`/api/photos?deal=${encodeURIComponent(dealId)}`, { method: 'POST', credentials: 'same-origin', redirect: 'manual', headers: { 'content-type': blob.type || 'image/jpeg' }, body: blob })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error || `Upload failed (${r.status}).`)
  return j
}
export const photoUrl = (dealId, id) => `/api/photos/${encodeURIComponent(dealId)}/${encodeURIComponent(id)}`
export async function readPhoto(dealId, id) { needHost(); return api('photos/read', { method: 'POST', body: JSON.stringify({ deal: dealId, id }) }) }
export async function deletePhoto(dealId, id) { needHost(); return api(`photos/${encodeURIComponent(dealId)}/${encodeURIComponent(id)}`, { method: 'DELETE' }) }

// Fast capture (worker/capture.js): a lead said out loud, and a photographed list read into leads.
export async function transcribeLead(audioBase64) { needHost(); return api('capture/voice', { method: 'POST', body: JSON.stringify({ audio: audioBase64 }) }) }
export async function scanList(file) {
  needHost()
  const blob = await shrinkPhoto(file, 2000)
  const r = await fetch('/api/capture/scan', { method: 'POST', credentials: 'same-origin', redirect: 'manual', headers: { 'content-type': blob.type || 'image/jpeg' }, body: blob })
  if (r.type === 'opaqueredirect' || r.status === 401) throw new Error('Your sign-in expired. Reload the page.')
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error || `Couldn’t read the photo (${r.status}).`)
  return j
}

// Coordinates and the Redfin page for an address (worker/places.js).
// A Street View photo of the house for the deal report (worker/streetview.js); 404 when there isn't one or it's off.
export const streetViewUrl = (address, lat, lng) => `/api/streetview?${new URLSearchParams({ address: address || '', ...(Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : {}) })}`
export async function getPlaces(address) { needHost(); return api(`places?address=${encodeURIComponent(address)}`) }
