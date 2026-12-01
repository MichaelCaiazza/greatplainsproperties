// Local-first sync, pure parts (the same protocol as Signal, cut down to one collection plus settings).
// The store on this device is what the screen shows. Changes go into an outbox and are sent to the Worker; each
// carries `base`, the server's save time of the record as this device last saw it, and the server refuses a change
// to a record someone saved since (it comes back "stale" and this device takes the server's copy). Pulls bring what
// changed since the last one; a record with a change still waiting to go is never overwritten.
import { COLLECTIONS } from './schema.js'

export const SETTINGS_ID = 'main'
export const keyOf = (col, id) => `${col}|${id}`

const bare = (r) => { const o = { ...r }; delete o.updatedAt; return o }
export const sameContent = (a, b) => JSON.stringify(bare(a)) === JSON.stringify(bare(b))

// Stamp updatedAt on every record a local action changed (a new object reference).
export function stampChanges(prev, next, now) {
  let out = next
  for (const col of COLLECTIONS) {
    if (prev[col] === next[col]) continue
    const pm = new Map((prev[col] || []).map((r) => [r.id, r]))
    out = { ...out, [col]: next[col].map((r) => (pm.get(r.id) === r ? r : { ...r, updatedAt: now })) }
  }
  if (prev.settings !== next.settings) out = { ...out, settings: { ...next.settings, updatedAt: now } }
  return out
}

// Outbox operations for what changed between two states.
export function diffState(prev, next) {
  const ops = []
  for (const col of COLLECTIONS) {
    if (prev[col] === next[col]) continue
    const pm = new Map((prev[col] || []).map((r) => [r.id, r]))
    const nm = new Map((next[col] || []).map((r) => [r.id, r]))
    for (const [id, r] of nm) if (pm.get(id) !== r) ops.push({ op: 'put', col, id, data: r })
    for (const id of pm.keys()) if (!nm.has(id)) ops.push({ op: 'del', col, id })
  }
  if (prev.settings !== next.settings && JSON.stringify(bare(prev.settings || {})) !== JSON.stringify(bare(next.settings || {}))) {
    ops.push({ op: 'put', col: 'settings', id: SETTINGS_ID, data: next.settings })
  }
  return ops
}

// The outbox holds at most one operation per record: the latest.
export function coalesce(outbox, ops) {
  const keys = new Set(ops.map((o) => keyOf(o.col, o.id)))
  return [...outbox.filter((o) => !keys.has(keyOf(o.col, o.id))), ...ops]
}

// Which records the server saved since this device last saw them, by the server's own save times (so a device
// whose clock is off can't hide a change). Moves `versions` forward in place, never back.
export function serverNewer(versions, remote) {
  const newer = new Set()
  const saw = (k, at) => { if (!at) return; if (at > (versions[k] || 0)) { if (versions[k]) newer.add(k); versions[k] = at } }
  for (const col of COLLECTIONS) for (const r of remote[col] || []) if (r?.id != null) saw(keyOf(col, r.id), r.updatedAt)
  for (const d of remote.deleted || []) if (d.at) versions[keyOf(d.col, d.id)] = Math.max(d.at, versions[keyOf(d.col, d.id)] || 0)
  if (remote.settings?.updatedAt) saw(keyOf('settings', SETTINGS_ID), remote.settings.updatedAt)
  return newer
}

// A server snapshot merged into local state: newest updatedAt wins; anything queued here is left alone; `force`
// (records the server refused or saved since) takes the server's copy whatever the times say. Returns only what
// changed.
export function mergeRemote(state, remote, queued = new Set(), force = new Set()) {
  const patch = {}
  for (const col of COLLECTIONS) {
    const local = state[col] || []
    const byId = new Map(local.map((r) => [r.id, r]))
    let changed = false
    for (const r of remote[col] || []) {
      const k = keyOf(col, r.id)
      if (r.id == null || queued.has(k)) continue
      const l = byId.get(r.id)
      if (!l || force.has(k) || (r.updatedAt || 0) > (l.updatedAt || 0)) {
        if (!l || !sameContent(l, r)) changed = true
        byId.set(r.id, l && sameContent(l, r) ? { ...l, updatedAt: r.updatedAt } : r)
      }
    }
    for (const d of remote.deleted || []) if (d.col === col && byId.has(d.id) && !queued.has(keyOf(col, d.id))) { byId.delete(d.id); changed = true }
    if (changed) {
      const seen = new Set(), arr = []
      for (const r of local) if (byId.has(r.id)) { arr.push(byId.get(r.id)); seen.add(r.id) }
      for (const [id, r] of byId) if (!seen.has(id)) arr.push(r)
      patch[col] = arr
    }
  }
  const rs = remote.settings, sk = keyOf('settings', SETTINGS_ID)
  if (rs && Object.keys(rs).length && !queued.has(sk) && (force.has(sk) || (rs.updatedAt || 0) > (state.settings?.updatedAt || 0))) {
    if (!sameContent(rs, state.settings || {})) patch.settings = rs
  }
  return patch
}

// Records this device has that the server has never seen (a device that had data before its first sync).
export function localOnly(state, remote, queued = new Set()) {
  const ops = []
  const gone = new Set((remote.deleted || []).map((d) => keyOf(d.col, d.id)))
  for (const col of COLLECTIONS) {
    const have = new Set((remote[col] || []).map((r) => r.id))
    for (const r of state[col] || []) {
      const k = keyOf(col, r.id)
      if (!have.has(r.id) && !gone.has(k) && !queued.has(k)) ops.push({ op: 'put', col, id: r.id, data: r })
    }
  }
  if ((!remote.settings || !Object.keys(remote.settings).length) && state.settings && !queued.has(keyOf('settings', SETTINGS_ID))) ops.push({ op: 'put', col: 'settings', id: SETTINGS_ID, data: state.settings })
  return ops
}

// The pages of one pull as one snapshot; `at` from the first page (the server's clock when the pull began).
export function joinPages(pages) {
  const out = { settings: {}, deleted: [] }
  COLLECTIONS.forEach((c) => (out[c] = []))
  for (const p of pages || []) {
    if (!p) continue
    for (const c of COLLECTIONS) if (Array.isArray(p[c])) out[c].push(...p[c])
    if (Array.isArray(p.deleted)) out.deleted.push(...p.deleted)
    if (p.settings && Object.keys(p.settings).length) out.settings = p.settings
  }
  out.at = pages?.[0]?.at || 0
  return out
}
