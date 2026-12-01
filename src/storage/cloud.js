// Browser half of sync. Local-first: the store saves on this device at once; this module sends changes to the Worker
// and brings other devices' changes in. Opened anywhere but the Worker (a file, `npm run dev`, a preview), it stays
// local-only and says so. The protocol is Signal's, cut down: see src/model/sync.js.
import { coalesce, mergeRemote, localOnly, keyOf, serverNewer, joinPages } from '../model/sync.js'
import { eraseLocal, PREFIX } from './local.js'

const K = { owner: PREFIX + 'owner', outbox: PREFIX + 'outbox', versions: PREFIX + 'versions', mark: PREFIX + 'pullMark' }
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? d } catch { return d } }
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch {} }
const OVERLAP = 5 * 60_000 // each pull re-reads the last five minutes, so nothing saved during the previous pull is missed
const FULL_EVERY = 24 * 3600_000 // and once a day it reads everything

let outbox = read(K.outbox, [])
let versions = read(K.versions, {})
let mark = read(K.mark, {})
let force = new Set()
let status = { mode: 'starting', email: null, name: '', queued: outbox.length, error: null, lastSync: null }
const listeners = new Set()
let getState = () => null, dispatch = () => {}
let flushing = false, pulling = false, timer = null, started = false

function set(p) { status = { ...status, ...p, queued: outbox.length }; listeners.forEach((f) => f(status)) }
export const getStatus = () => status
export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn) }
export const hosted = () => status.mode !== 'local' && status.mode !== 'starting'
const queuedKeys = () => new Set(outbox.map((o) => keyOf(o.col, o.id)))

export function queue(ops) {
  if (!ops.length || status.mode === 'local') return
  const waiting = new Map(outbox.map((o) => [keyOf(o.col, o.id), o]))
  ops = ops.map((o) => { const k = keyOf(o.col, o.id); return { ...o, base: waiting.has(k) ? waiting.get(k).base ?? 0 : versions[k] ?? 0 } })
  outbox = coalesce(outbox, ops); write(K.outbox, outbox); set({})
  clearTimeout(timer); timer = setTimeout(flush, 1000) // a burst of typing goes as one
}

export async function api(path, opts = {}) {
  const r = await fetch(`/api/${path}`, { credentials: 'same-origin', cache: 'no-store', redirect: 'manual', ...opts, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } })
  // Cloudflare Access answers an expired sign-in by redirecting to its login page: that's "sign in again".
  if (r.type === 'opaqueredirect') { const e = new Error('Your Cloudflare Access sign-in has expired.'); e.status = 401; throw e }
  if (!(r.headers.get('content-type') || '').includes('application/json')) { const e = new Error(`The server answered with an error page (${r.status}). Changes stay on this device and go again shortly.`); e.notApi = true; e.status = r.status; throw e }
  const body = await r.json()
  if (!r.ok) { const e = new Error(body.error || `HTTP ${r.status}`); e.status = r.status; e.body = body; throw e }
  return body
}
const failed = (e) => {
  if (e.status === 401 || e.status === 403) set({ mode: 'signin', error: e.message, email: e.body?.email || null })
  else if (!navigator.onLine || e instanceof TypeError) set({ mode: 'offline' })
  else set({ error: e.message })
}

export async function flush() {
  if (!['live', 'offline'].includes(status.mode) || flushing || !outbox.length) return
  if (!navigator.onLine) return set({ mode: 'offline' })
  flushing = true
  let stale = false
  try {
    while (outbox.length) {
      const batch = outbox.slice(0, 100)
      const res = await api('batch', { method: 'POST', body: JSON.stringify({ ops: batch }) })
      outbox = outbox.filter((o) => !batch.includes(o)) // edits queued meanwhile stay
      for (const r of res.results || []) {
        const k = keyOf(r.col, r.id)
        if (r.stale) { force.add(k); stale = true } else if (r.updatedAt) versions[k] = r.updatedAt
        for (const o of outbox) if (keyOf(o.col, o.id) === k && !r.stale) o.base = r.updatedAt
      }
      write(K.outbox, outbox); write(K.versions, versions)
      set({ mode: 'live', error: null, lastSync: Date.now() })
    }
  } catch (e) { failed(e) } finally { flushing = false }
  if (stale) setTimeout(pull, 0) // take the server's copy of what it refused
}

async function readPages(since) {
  const pages = []
  let after = ''
  for (let n = 0; n < 200; n++) {
    const page = await api(`all?limit=500${since ? `&since=${since}` : ''}${after ? `&after=${encodeURIComponent(after)}` : ''}`)
    pages.push(page)
    if (!page.more) break
    after = page.more
  }
  return joinPages(pages)
}

export async function pull() {
  if (!['live', 'offline'].includes(status.mode) || pulling) return
  pulling = true
  try {
    const full = !mark.at || !mark.full || Date.now() - mark.full > FULL_EVERY || force.size > 0
    const remote = await readPages(full ? 0 : Math.max(0, mark.at - OVERLAP))
    const take = new Set([...force, ...serverNewer(versions, remote)]); force = new Set()
    write(K.versions, versions)
    dispatch({ type: 'sync/merge', patch: mergeRemote(getState(), remote, queuedKeys(), take) })
    if (full) queue(localOnly(getState(), remote, queuedKeys())) // only a full read can tell what the server never had
    mark = { at: remote.at || mark.at || 0, full: full ? Date.now() : mark.full }; write(K.mark, mark)
    set({ mode: 'live', error: null, lastSync: Date.now() })
    await flush()
  } catch (e) { failed(e) } finally { pulling = false }
}

export async function start(stateGetter, dispatcher) {
  getState = stateGetter; dispatch = dispatcher
  if (started) return
  started = true
  try {
    const who = await api('whoami')
    // someone else signing in on this device: clear the last person's local copy first (it's safe in their account)
    const owner = read(K.owner, null)
    if (owner && owner !== who.email) { eraseLocal(); write(K.owner, who.email); location.reload(); return }
    write(K.owner, who.email)
    set({ mode: 'live', email: who.email, name: who.name })
    await flush(); await pull()
  } catch (e) {
    if (e.status === 401 || e.status === 403) set({ mode: 'signin', error: e.message, email: e.body?.email || null })
    else if (e.notApi || e instanceof TypeError || e instanceof SyntaxError) set({ mode: 'local' }) // not served by the Worker
    else set({ mode: 'error', error: e.message })
  }
  if (status.mode === 'local' || status.mode === 'signin') return
  const wake = () => { if (document.visibilityState === 'visible') pull() }
  window.addEventListener('online', () => { set({ mode: 'live' }); pull() })
  window.addEventListener('offline', () => set({ mode: 'offline' }))
  document.addEventListener('visibilitychange', wake)
  setInterval(flush, 30_000)
  setInterval(wake, 120_000)
}

export async function signOut() {
  try { await flush() } catch {}
  location.href = '/cdn-cgi/access/logout' // Cloudflare Access ends the session; the next visit signs in again
}

// Import: what's imported wins over the server's copy.
export const queueReplace = (ops) => { if (status.mode === 'local') return; outbox = coalesce(outbox, ops.map((o) => ({ ...o, base: Number.MAX_SAFE_INTEGER }))); write(K.outbox, outbox); flush() }
export async function eraseAll() {
  if (hosted()) await api('all', { method: 'DELETE' })
  outbox = []; versions = {}; mark = {}
  for (const k of Object.values(K)) localStorage.removeItem(k)
  eraseLocal()
}
