// Great Plains Properties API (Cloudflare Worker). Serves the built app from ./dist and these under /api/, keyed by the signed-in
// email (Cloudflare Access, worker/access.js):
//   GET    /api/whoami                 → { email, name, rows }
//   GET    /api/all?since=&after=&limit= → a page of records: { deals: [...], settings: {...}, deleted: [...], at, more? }
//   DELETE /api/all                    → every record for this email (Settings › Erase everything)
//   POST   /api/batch { ops }          → put / del up to 100 records; each op's `base` guards against overwriting newer work
//   POST   /api/lookup { address, force? } → RentCast property, rent and value (worker/lookup.js)
//   GET    /api/keys  · PUT /api/keys { rentcast } → whether a RentCast key is set (masked) and this month's calls
//   POST   /api/ai { system?, messages, max_tokens? } → { text, model }   · GET /api/ai/test
//   /api/photos…                      → property photos in R2, read by the vision model (worker/photos.js)
//   /api/capture/voice · /scan         → a lead said out loud, or a photographed list read into leads (worker/capture.js)
//   /api/places?address=               → map coordinates and the Redfin page, for Street View and Redfin (worker/places.js)
//   /api/streetview?address=&lat=&lng= → a Street View photo of the house, for the deal report (worker/streetview.js)
import { accessUser } from './worker/access.js'
import { handlePhotos } from './worker/photos.js'
import { handleCapture } from './worker/capture.js'
import { handlePlaces } from './worker/places.js'
import { handleStreetView } from './worker/streetview.js'
import { kv, lookup, rentcastKey, saveRentcastKey, usage, mask } from './worker/lookup.js'

export const COLLECTIONS = ['deals']
const SETTINGS_ID = 'main'
const MAX_BATCH = 100
export const PULL_LIMIT = 500, PULL_MAX = 2000

// Workers AI: the free daily allowance, no key, data stays in Cloudflare. The model is chosen here and only here.
export const AI_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast'

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json;charset=UTF-8', 'cache-control': 'no-store' } })



// ---- AI ----------------------------------------------------------------------------------------------------------
async function handleAi(request, env, url) {
  if (!env.AI) return json({ error: 'AI is off. Add the [ai] binding to wrangler.toml and deploy.' }, 503)
  try {
    if (url.pathname === '/api/ai/test') {
      const t0 = Date.now()
      const r = await env.AI.run(AI_MODEL, { messages: [{ role: 'user', content: 'Reply with exactly: Great Plains Properties AI is working.' }], max_tokens: 20 })
      return json({ ok: true, model: AI_MODEL, reply: String(r?.response ?? '').trim(), ms: Date.now() - t0 })
    }
    if (request.method !== 'POST') return json({ error: 'POST only' }, 405)
    const body = await request.json().catch(() => null)
    if (!body || !Array.isArray(body.messages) || !body.messages.length) return json({ error: 'Send {system?, messages: [{role, content}], max_tokens?}' }, 400)
    const messages = [
      ...(body.system ? [{ role: 'system', content: String(body.system).slice(0, 20000) }] : []),
      ...body.messages.slice(-20).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content ?? '').slice(0, 40000) })),
    ]
    const max_tokens = Math.max(16, Math.min(Number(body.max_tokens) || 1024, 4096))
    const r = await env.AI.run(AI_MODEL, { messages, max_tokens })
    const out = r?.response ?? r?.choices?.[0]?.message?.content ?? ''
    return json({ text: typeof out === 'string' ? out : JSON.stringify(out), model: AI_MODEL })
  } catch (e) {
    const msg = String(e?.message || e)
    const limited = /limit|quota|neuron|429|capacity/i.test(msg)
    return json({ error: limited ? 'Today’s free AI allowance is used up. It resets tomorrow.' : `AI error: ${msg.slice(0, 200)}` }, limited ? 429 : 502)
  }
}

// ---- Records -------------------------------------------------------------------------------------------------------
// GET /api/all in pages. ?since=<server ms>: only rows saved after it. ?after=<col|id>: the page after that record.
export function pullQuery(params) {
  const since = Math.max(0, Number(params.get('since')) || 0)
  const limit = Math.min(PULL_MAX, Math.max(50, Number(params.get('limit')) || PULL_LIMIT))
  const after = params.get('after') || '', cut = after.indexOf('|')
  let sql = 'SELECT col, id, data, updated_at, deleted FROM records WHERE user_email = ?'
  const args = []
  if (since) { sql += ' AND updated_at > ?'; args.push(since) }
  if (cut > 0) { const c = after.slice(0, cut), i = after.slice(cut + 1); sql += ' AND (col > ? OR (col = ? AND id > ?))'; args.push(c, c, i) }
  sql += ' ORDER BY col, id LIMIT ?'; args.push(limit + 1)
  return { sql, args, limit }
}
export function pageOf(rows) {
  const out = { settings: {}, deleted: [] }
  COLLECTIONS.forEach((c) => (out[c] = []))
  for (const r of rows) {
    if (r.deleted) { out.deleted.push({ col: r.col, id: r.id, at: r.updated_at }); continue }
    let data; try { data = JSON.parse(r.data) } catch { continue }
    if (!data || typeof data !== 'object' || Array.isArray(data)) continue
    if (r.col === 'settings') out.settings = data
    else if (out[r.col]) out[r.col].push(data)
  }
  return out
}

async function handleApi(request, env, url) {
  const who = await accessUser(request, env) // Cloudflare Access (worker/access.js)
  if (!who.email || who.error) return json({ error: who.error, email: who.email || null }, who.status || 401)
  const email = who.email, method = request.method, path = url.pathname, now = Date.now()
  if (path === '/api/ai' || path === '/api/ai/test') return handleAi(request, env, url)
  if (path === '/api/photos' || path.startsWith('/api/photos/')) return handlePhotos(request, env, url, email)
  if (path.startsWith('/api/capture/')) return handleCapture(request, env, url)
  if (path === '/api/places' && request.method === 'GET') return handlePlaces(request, url)
  if (path === '/api/streetview' && request.method === 'GET') return handleStreetView(request, env, url)
  if (!env.DB) return json({ error: 'No D1 binding named DB.' }, 500)
  const store = kv(env, email)

  if (path === '/api/whoami' && method === 'GET') {
    const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM records WHERE user_email = ? AND deleted = 0').bind(email).first()
    return json({ email, name: '', rows: r?.n ?? 0 })
  }
  if (path === '/api/all' && method === 'GET') {
    const q = pullQuery(url.searchParams)
    const rows = (await env.DB.prepare(q.sql).bind(email, ...q.args).all()).results || []
    let more = null
    if (rows.length > q.limit) { rows.pop(); const last = rows[rows.length - 1]; more = `${last.col}|${last.id}` }
    return json({ ...pageOf(rows), at: now, ...(more ? { more } : {}) })
  }
  if (path === '/api/all' && method === 'DELETE') {
    await env.DB.batch([env.DB.prepare('DELETE FROM records WHERE user_email = ?').bind(email), env.DB.prepare("DELETE FROM server_kv WHERE user_email = ? AND key LIKE 'cache:%'").bind(email)])
    return json({ ok: true })
  }
  if (path === '/api/batch' && method === 'POST') {
    const { ops } = (await request.json().catch(() => ({}))) || {}
    if (!Array.isArray(ops) || !ops.length || ops.length > MAX_BATCH) return json({ error: `Send 1 to ${MAX_BATCH} ops.` }, 400)
    const valid = (o) => o && (o.col === 'settings' || COLLECTIONS.includes(o.col)) && o.id != null && (o.op === 'put' || o.op === 'del')
    if (!ops.every(valid)) return json({ error: 'Each op needs op (put|del), col and id.' }, 400)
    const idOf = (o) => (o.col === 'settings' ? SETTINGS_ID : String(o.id).slice(0, 100))
    const saved = await env.DB.batch(ops.map((o) => env.DB.prepare('SELECT updated_at FROM records WHERE user_email = ? AND col = ? AND id = ?').bind(email, o.col, idOf(o))))
    const stmts = [], results = []
    ops.forEach((o, i) => {
      const id = idOf(o), at = saved[i]?.results?.[0]?.updated_at || 0
      // saved on the server after the version this device built on: someone else's newer work, so refuse it
      if (at && o.base != null && at > Number(o.base)) { results.push({ col: o.col, id, stale: true }); return }
      const data = o.op === 'del' ? { id } : { ...(o.data || {}), id, updatedAt: now }
      stmts.push(env.DB.prepare('INSERT INTO records (user_email, col, id, data, updated_at, deleted) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(user_email, col, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, deleted = excluded.deleted')
        .bind(email, o.col, id, JSON.stringify(data), now, o.op === 'del' ? 1 : 0))
      results.push({ col: o.col, id, updatedAt: now, ...(o.op === 'del' ? { deleted: true } : {}) })
    })
    if (stmts.length) await env.DB.batch(stmts)
    return json({ ok: true, results })
  }

  if (path === '/api/lookup' && method === 'POST') {
    const r = await lookup(env, store, await request.json().catch(() => ({})))
    return json(r.body, r.status)
  }
  if (path === '/api/keys' && method === 'GET') {
    const { key, fromEnv } = await rentcastKey(env, store)
    return json({ rentcast: { set: !!key, masked: mask(key), fromEnv }, usage: await usage(store), ai: !!env.AI, streetview: !!env.GOOGLE_MAPS_KEY })
  }
  if (path === '/api/keys' && method === 'PUT') {
    const body = await request.json().catch(() => ({}))
    if (typeof body.rentcast === 'string') await saveRentcastKey(env, store, body.rentcast.trim())
    const { key, fromEnv } = await rentcastKey(env, store)
    return json({ rentcast: { set: !!key, masked: mask(key), fromEnv } })
  }
  return json({ error: 'No such endpoint.' }, 404)
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    try {
      // Signing out is Access's: its logout ends the session for this app (and the Access team's sign-in).
      if (url.pathname === '/auth/signout') return Response.redirect(`${url.origin}/cdn-cgi/access/logout`, 302)
      if (url.pathname.startsWith('/api/')) return await handleApi(request, env, url)
    } catch (e) { return json({ error: String(e?.message || e).slice(0, 300) }, 500) }
    return env.ASSETS.fetch(request)
  },
}
