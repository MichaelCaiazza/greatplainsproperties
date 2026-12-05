// The Worker against a real SQLite database (node:sqlite) standing in for D1, with the same schema.sql.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import worker from '../worker.js'
import { isAllowed, accessUser, verifyAccessJwt } from '../worker/access.js'
import { lookup, kv, shape } from '../worker/lookup.js'
import { seal, unseal } from '../worker/sign.js'

function fakeD1() {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'))
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => { db.prepare(sql).run(...args); return { success: true } },
    _exec: () => (/^\s*select/i.test(sql) ? { results: db.prepare(sql).all(...args) } : (db.prepare(sql).run(...args), { results: [] })),
  })
  return { prepare: (sql) => stmt(sql), batch: async (list) => list.map((s) => s._exec()) }
}
const ENV = () => ({ DB: fakeD1(), TOKEN_KEY: 'test-key-please-change', ALLOWED_EMAILS: 'mike@example.com', ASSETS: { fetch: async () => new Response('app') } })
// Cloudflare Access hands the Worker the signed-in email in this header (DealDesk's setup, no ACCESS_AUD).
async function call(env, path, { method = 'GET', body, email = 'mike@example.com' } = {}) {
  const headers = { 'content-type': 'application/json', ...(email ? { 'Cf-Access-Authenticated-User-Email': email } : {}) }
  const r = await worker.fetch(new Request(`https://deals.test${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined }), env)
  return { status: r.status, body: await r.json().catch(() => null) }
}

test('sign-in: only allowed emails get in; no Access email is 401', async () => {
  const env = ENV()
  assert.equal((await call(env, '/api/whoami', { email: null })).status, 401)
  const no = await call(env, '/api/whoami', { email: 'someone@else.com' })
  assert.equal(no.status, 403); assert.match(no.body.error, /doesn’t have access/)
  assert.equal((await call(env, '/api/whoami', { email: 'MIKE@example.com' })).body.email, 'mike@example.com')
  const out = await worker.fetch(new Request('https://deals.test/auth/signout'), env)
  assert.equal(out.status, 302); assert.match(out.headers.get('location'), /\/cdn-cgi\/access\/logout$/)
  const ok = await call(env, '/api/whoami')
  assert.equal(ok.status, 200); assert.equal(ok.body.email, 'mike@example.com')
  assert.equal(isAllowed({ ALLOWED_EMAILS: '*', BLOCKED_EMAILS: 'bad@x.com' }, 'bad@x.com'), false)
})

test('records: put, pull, delete, and each user sees only their own', async () => {
  const env = { ...ENV(), ALLOWED_EMAILS: '*' }
  const put = await call(env, '/api/batch', { method: 'POST', body: { ops: [{ op: 'put', col: 'deals', id: 'd1', data: { address: '1 Main' } }, { op: 'put', col: 'settings', id: 'x', data: { theme: 'dark' } }] } })
  assert.equal(put.status, 200)
  const all = await call(env, '/api/all')
  assert.equal(all.body.deals[0].address, '1 Main')
  assert.equal(all.body.settings.theme, 'dark')
  assert.ok(all.body.at > 0)
  assert.equal((await call(env, '/api/all', { email: 'other@x.com' })).body.deals.length, 0)
  await call(env, '/api/batch', { method: 'POST', body: { ops: [{ op: 'del', col: 'deals', id: 'd1' }] } })
  const after = await call(env, '/api/all')
  assert.equal(after.body.deals.length, 0)
  assert.equal(after.body.deleted[0].id, 'd1')
})

test('a change built on an old version is refused as stale', async () => {
  const env = ENV()
  const first = await call(env, '/api/batch', { method: 'POST', body: { ops: [{ op: 'put', col: 'deals', id: 'd1', data: { notes: 'a' } }] } })
  const v = first.body.results[0].updatedAt
  await new Promise((r) => setTimeout(r, 5))
  await call(env, '/api/batch', { method: 'POST', body: { ops: [{ op: 'put', col: 'deals', id: 'd1', data: { notes: 'b' }, base: v }] } })
  const stale = await call(env, '/api/batch', { method: 'POST', body: { ops: [{ op: 'put', col: 'deals', id: 'd1', data: { notes: 'c' }, base: v }] } })
  assert.equal(stale.body.results[0].stale, true)
  assert.equal((await call(env, '/api/all')).body.deals[0].notes, 'b')
})

test('pull pages and since', async () => {
  const env = ENV()
  const ops = Array.from({ length: 60 }, (_, i) => ({ op: 'put', col: 'deals', id: `d${String(i).padStart(2, '0')}`, data: {} }))
  const r = await call(env, '/api/batch', { method: 'POST', body: { ops } })
  const p1 = await call(env, '/api/all?limit=50')
  assert.equal(p1.body.deals.length, 50); assert.ok(p1.body.more)
  const p2 = await call(env, `/api/all?limit=50&after=${encodeURIComponent(p1.body.more)}`)
  assert.equal(p2.body.deals.length, 10); assert.equal(p2.body.more, undefined)
  assert.equal((await call(env, `/api/all?since=${r.body.results[0].updatedAt}`)).body.deals.length, 0)
})

test('bad batches are turned away', async () => {
  const env = ENV()
  assert.equal((await call(env, '/api/batch', { method: 'POST', body: { ops: [{ op: 'put', col: 'secrets', id: 'x' }] } })).status, 400)
  assert.equal((await call(env, '/api/batch', { method: 'POST', body: { ops: [] } })).status, 400)
})

test('RentCast key: stored sealed, never returned, masked in /api/keys', async () => {
  const env = ENV()
  await call(env, '/api/keys', { method: 'PUT', body: { rentcast: 'rc_secret_1234' } })
  const k = await call(env, '/api/keys')
  assert.deepEqual(k.body.rentcast, { set: true, masked: '••••••1234', fromEnv: false })
  const raw = await env.DB.prepare('SELECT value FROM server_kv WHERE key = ?').bind('rentcast_key').first()
  assert.ok(!raw.value.includes('rc_secret'))
  assert.equal(await unseal(env, await seal(env, 'x')), 'x')
})

test('lookup: three RentCast calls shaped, cached, counted; no key says so', async () => {
  const env = ENV()
  const store = kv(env, 'mike@example.com')
  const noKey = await lookup(env, store, { address: '1 Main St' })
  assert.equal(noKey.body.needsKey, true)
  env.RENTCAST_KEY = 'k'
  const calls = []
  const fake = async (u) => {
    calls.push(u)
    if (u.includes('/properties')) return new Response(JSON.stringify([{ formattedAddress: '1 Main St, Wichita, KS', bedrooms: 3, bathrooms: 1, squareFootage: 1100, yearBuilt: 1952, propertyType: 'Single Family', propertyTaxes: { 2025: { total: 1800 } } }]))
    if (u.includes('/rent/')) return new Response(JSON.stringify({ rent: 1250, rentRangeLow: 1100, rentRangeHigh: 1400, comparables: [{ formattedAddress: '2 Main', price: 1200, distance: 0.123 }] }))
    return new Response(JSON.stringify({ price: 140000, priceRangeLow: 120000, priceRangeHigh: 160000, comparables: [] }))
  }
  const r = await lookup(env, store, { address: '1 Main St' }, fake, 1_000_000)
  assert.equal(r.status, 200)
  assert.equal(r.body.property.propertyTaxes, 1800)
  assert.equal(r.body.rent.estimate, 1250)
  assert.equal(r.body.rent.comps[0].distance, 0.12)
  assert.equal(r.body.value.estimate, 140000)
  assert.match(calls[1], /bedrooms=3/)
  assert.equal(r.body.calls, 3)
  const again = await lookup(env, store, { address: '1  main st' }, fake, 1_000_500)
  assert.equal(again.body.cached, true)
  assert.equal(calls.length, 3)
})

test('shape tolerates an empty answer', () => {
  assert.deepEqual(shape('x', [], null, null), { address: 'x', property: null, rent: null, value: null })
})

test('everything else is the app', async () => {
  const r = await worker.fetch(new Request('https://deals.test/deals/abc'), ENV())
  assert.equal(await r.text(), 'app')
})

// A real RS256 token, signed the way Cloudflare Access signs one, checked against a stand-in for the team's certs.
const b64u = (u8) => Buffer.from(u8).toString('base64url')
async function accessToken(claims, { kid = 'k1', keyPair } = {}) {
  const head = b64u(Buffer.from(JSON.stringify({ alg: 'RS256', kid, typ: 'JWT' })))
  const body = b64u(Buffer.from(JSON.stringify(claims)))
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keyPair.privateKey, new TextEncoder().encode(`${head}.${body}`))
  return `${head}.${body}.${b64u(new Uint8Array(sig))}`
}
test('with ACCESS_TEAM and ACCESS_AUD, only a valid Access token for this app gets in', async () => {
  const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])
  const other = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])
  const jwk = { ...(await crypto.subtle.exportKey('jwk', kp.publicKey)), kid: 'k1' }
  let asked = ''
  const fetcher = async (u) => { asked = u; return new Response(JSON.stringify({ keys: [jwk] })) }
  const env = { ACCESS_TEAM: 'gpp', ACCESS_AUD: 'aud-123', ALLOWED_EMAILS: 'mike@example.com' }
  const exp = Math.floor(Date.now() / 1000) + 600, iss = 'https://gpp.cloudflareaccess.com'
  const good = await accessToken({ aud: ['aud-123'], email: 'Mike@Example.com', exp, iss }, { keyPair: kp })
  assert.equal(await verifyAccessJwt(env, good, { fetcher }), 'mike@example.com')
  assert.equal(asked, 'https://gpp.cloudflareaccess.com/cdn-cgi/access/certs')
  assert.equal(await verifyAccessJwt(env, await accessToken({ aud: ['other-app'], email: 'mike@example.com', exp, iss }, { keyPair: kp }), { fetcher }), null)
  assert.equal(await verifyAccessJwt(env, await accessToken({ aud: ['aud-123'], email: 'mike@example.com', exp: 1000, iss }, { keyPair: kp }), { fetcher }), null)
  assert.equal(await verifyAccessJwt(env, await accessToken({ aud: ['aud-123'], email: 'mike@example.com', exp, iss }, { keyPair: other }), { fetcher }), null)
  // With a token required, the bare email header alone is no longer enough.
  const bare = new Request('https://deals.test/api/whoami', { headers: { 'Cf-Access-Authenticated-User-Email': 'mike@example.com' } })
  assert.equal((await accessUser(bare, env, { fetcher })).status, 401)
  const viaCookie = new Request('https://deals.test/api/whoami', { headers: { Cookie: `x=1; CF_Authorization=${good}` } })
  assert.equal((await accessUser(viaCookie, env, { fetcher })).email, 'mike@example.com')
})

test('a RentCast key is kept as is without TOKEN_KEY, encrypted with it', async () => {
  const { saveRentcastKey, rentcastKey } = await import('../worker/lookup.js')
  for (const env of [{ DB: fakeD1() }, { DB: fakeD1(), TOKEN_KEY: 'k' }]) {
    const store = kv(env, 'mike@example.com')
    await saveRentcastKey(env, store, 'rc_live_123456')
    assert.equal((await rentcastKey(env, store)).key, 'rc_live_123456')
  }
})

test('the RentCast key saves from Settings without TOKEN_KEY, and is never sent back whole', async () => {
  const env = { ...ENV(), TOKEN_KEY: undefined }
  const put = await call(env, '/api/keys', { method: 'PUT', body: { rentcast: 'rc_live_abcdef123456' } })
  assert.equal(put.status, 200)
  assert.equal(put.body.rentcast.set, true)
  assert.ok(!JSON.stringify(put.body).includes('rc_live_abcdef123456'))
  assert.equal((await call(env, '/api/keys')).body.rentcast.set, true)
})

// A stand-in for R2 and for the vision model.
function fakeR2() {
  const m = new Map()
  return {
    m,
    put: async (k, body, o) => { m.set(k, { bytes: new Uint8Array(body), type: o?.httpMetadata?.contentType }) },
    get: async (k) => { const v = m.get(k); return v ? { body: v.bytes, arrayBuffer: async () => v.bytes.buffer, httpMetadata: { contentType: v.type } } : null },
    delete: async (k) => { m.delete(k) },
  }
}
async function raw(env, path, { method = 'GET', body, type, email = 'mike@example.com' } = {}) {
  const headers = { 'Cf-Access-Authenticated-User-Email': email, ...(type ? { 'content-type': type } : {}) }
  return worker.fetch(new Request(`https://deals.test${path}`, { method, headers, body }), env)
}

test('photos: upload, view only your own, read by the vision model, delete', async () => {
  let agreed = false, asked = null
  const AI = { run: async (model, input) => {
    if (input.prompt === 'agree') { agreed = true; return { response: 'ok' } }
    if (!agreed) throw new Error('Please agree to the Meta license first')
    asked = input
    return { response: '{"room":"kitchen","items":[{"item":"cabinets","condition":"replace","note":"swollen doors"}],"concerns":["water stain"]}' }
  } }
  const env = { ...ENV(), ALLOWED_EMAILS: '*', PHOTOS: fakeR2(), AI }
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3])
  const up = await raw(env, '/api/photos?deal=deal-1', { method: 'POST', body: jpeg, type: 'image/jpeg' })
  assert.equal(up.status, 200)
  const { id } = await up.json()
  assert.ok([...env.PHOTOS.m.keys()][0].startsWith('mike@example.com/deal-1/'))
  const got = await raw(env, `/api/photos/deal-1/${id}`)
  assert.equal(got.status, 200); assert.equal(got.headers.get('content-type'), 'image/jpeg')
  assert.equal((await raw(env, `/api/photos/deal-1/${id}`, { email: 'other@x.com' })).status, 404)
  assert.equal((await raw(env, '/api/photos?deal=deal-1', { method: 'POST', body: 'x', type: 'text/plain' })).status, 415)
  const read = await raw(env, '/api/photos/read', { method: 'POST', body: JSON.stringify({ deal: 'deal-1', id }), type: 'application/json' })
  const r = await read.json()
  assert.equal(read.status, 200, JSON.stringify(r))
  assert.equal(r.tags.items[0].item, 'cabinets')
  assert.ok(agreed, 'accepted the model licence on first use')
  assert.match(asked.image, /^data:image\/jpeg;base64,/)
  assert.equal((await raw(env, `/api/photos/deal-1/${id}`, { method: 'DELETE' })).status, 200)
  assert.equal(env.PHOTOS.m.size, 0)
  assert.equal((await raw({ ...ENV(), ALLOWED_EMAILS: '*' }, '/api/photos?deal=deal-1', { method: 'POST', body: jpeg, type: 'image/jpeg' })).status, 503)
})

test('capture: a spoken lead is transcribed; a photographed list comes back as properties', async () => {
  const seen = []
  const AI = { run: async (model, input) => {
    seen.push(model)
    if (/whisper/.test(model)) return { text: ' 1427 North Sample Avenue  Wichita asking 79 thousand ' }
    return { response: 'Sure! {"properties":[{"address":"1427 N Sample Ave, Wichita, KS","asking":"$79,000","beds":3},{"address":"no number here"}]}' }
  } }
  const env = { ...ENV(), ALLOWED_EMAILS: '*', AI }
  const v = await raw(env, '/api/capture/voice', { method: 'POST', body: JSON.stringify({ audio: 'UklGRg==' }), type: 'application/json' })
  assert.equal(v.status, 200)
  assert.equal((await v.json()).text, '1427 North Sample Avenue Wichita asking 79 thousand')
  assert.equal((await raw(env, '/api/capture/voice', { method: 'POST', body: '{}', type: 'application/json' })).status, 400)
  const sc = await raw(env, '/api/capture/scan', { method: 'POST', body: new Uint8Array([0xff, 0xd8, 0xff, 1]), type: 'image/jpeg' })
  const j = await sc.json()
  assert.equal(j.leads.length, 1); assert.equal(j.leads[0].asking, 79000); assert.equal(j.leads[0].beds, 3)
  assert.equal((await raw(env, '/api/capture/scan', { method: 'POST', body: 'x', type: 'text/plain' })).status, 415)
  assert.equal((await raw(env, '/api/capture/voice', { method: 'POST', body: '{}', type: 'application/json', email: 'stranger@x.com' })).status >= 400, true)
  assert.ok(seen.includes('@cf/openai/whisper-large-v3-turbo'))
})

import { handlePlaces, realtorFromSuggest } from '../worker/places.js'
test('places: coordinates from OpenStreetMap, the Realtor.com page from its address suggestions', async () => {
  const seen = []
  const fake = async (url, init) => {
    seen.push([url, init?.headers?.['user-agent']])
    if (url.includes('nominatim')) return new Response(JSON.stringify([{ lat: '37.6911', lon: '-96.7817' }]))
    return new Response(JSON.stringify({ autocomplete: [{ area_type: 'address', mpr_id: '8480552848', line: '107 N Olive St', city: 'Leon' }] }))
  }
  const r = await handlePlaces(null, new URL('https://x/api/places?address=107%20N%20Olive%20St%2C%20Leon%2C%20KS'), fake)
  assert.deepEqual(await r.json(), { lat: 37.6911, lng: -96.7817, realtor: 'https://www.realtor.com/realestateandhomes-detail/M8480552848' })
  assert.ok(seen.every(([, ua]) => /GreatPlainsProperties/.test(ua)), 'identifies itself')
  assert.equal(realtorFromSuggest({ autocomplete: [{ area_type: 'address', mpr_id: '123456789', line: '109 N Olive St' }] }, '107 N Olive St'), null, 'a different house number is not this house')
  assert.equal(realtorFromSuggest({ autocomplete: [{ area_type: 'city', mpr_id: '123456789' }] }, '107 N Olive St'), null)
  const none = await handlePlaces(null, new URL('https://x/api/places?address=nowhere'), async () => new Response('[]'))
  assert.deepEqual(await none.json(), { lat: null, lng: null, realtor: null })
  assert.equal((await handlePlaces(null, new URL('https://x/api/places'))).status, 400)
})

import { handleStreetView, streetViewLocation } from '../worker/streetview.js'
test('street view: off without a key, asks Google about the address, 404 where there is no imagery', async () => {
  const u = (q) => new URL(`https://x/api/streetview?${q}`)
  const off = await handleStreetView(null, {}, u('address=1%20Main'))
  assert.equal(off.status, 404); assert.equal((await off.json()).off, true)
  assert.equal(streetViewLocation(u('address=107%20N%20Olive%20St&lat=37.6&lng=-96.8')), '107 N Olive St')
  assert.equal(streetViewLocation(u('address=&lat=37.6&lng=-96.8')), '37.6,-96.8')
  assert.equal(streetViewLocation(u('lat=200&lng=1')), '')
  const asked = []
  const fake = async (url) => { asked.push(url); return url.includes('/metadata') ? new Response(JSON.stringify({ status: 'OK' })) : new Response('JPEG', { headers: { 'content-type': 'image/jpeg' } }) }
  const r = await handleStreetView(null, { GOOGLE_MAPS_KEY: 'k' }, u('address=107%20N%20Olive%20St'), fake)
  assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/jpeg'); assert.equal(await r.text(), 'JPEG')
  assert.ok(asked[0].includes('location=107%20N%20Olive%20St') && asked[1].includes('source=outdoor'))
  const none = await handleStreetView(null, { GOOGLE_MAPS_KEY: 'k' }, u('address=x'), async () => new Response(JSON.stringify({ status: 'ZERO_RESULTS' })))
  assert.equal(none.status, 404)
})
