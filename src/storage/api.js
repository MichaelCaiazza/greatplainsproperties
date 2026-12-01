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
