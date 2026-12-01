// One store for the whole app: a reducer, saved to this device on every change and synced through cloud.js.
// Local actions get updatedAt stamped on the records they changed; sync merges arrive marked remote, so they are
// saved here but never sent back.
import React, { createContext, useContext, useEffect, useReducer, useRef, useSyncExternalStore } from 'react'
import { normalizeDeal, normalizeSettings, normalizeState, moveStage, COLLECTIONS } from '../model/schema.js'
import { stampChanges, diffState } from '../model/sync.js'
import * as local from '../storage/local.js'
import * as cloud from '../storage/cloud.js'
import { demoDeals } from '../model/demo.js'

// The preview build (npm run preview:file) opens with sample deals; the real app never does. Vite sets this to false,
// so the sample data isn't even in the real app's bundle.
/* global __PREVIEW__ */
export const PREVIEW = __PREVIEW__
function initial() {
  const s = local.load()
  if (__PREVIEW__ && !s.deals.length) {
    const seeded = normalizeState({ ...s, deals: demoDeals() })
    local.save('deals', seeded.deals) // kept, so links to a sample deal survive a reload
    return seeded
  }
  return s
}

const updDeal = (s, id, fn) => ({ ...s, deals: s.deals.map((d) => (d.id === id ? normalizeDeal(fn(d)) : d)) })

function reducer(s, a) {
  switch (a.type) {
    case 'deal/add': return { ...s, deals: [normalizeDeal(a.deal), ...s.deals] }
    case 'deal/update': return updDeal(s, a.id, (d) => ({ ...d, ...a.patch }))
    // one number on a deal: null clears it back to the default
    case 'deal/input': return updDeal(s, a.id, (d) => {
      const bag = { ...(d[a.bag || 'inputs'] || {}) }
      if (a.value == null) delete bag[a.key]; else bag[a.key] = a.value
      return { ...d, [a.bag || 'inputs']: bag }
    })
    // photos and scope picks change one at a time against the latest deal, so several uploads at once can't overwrite each other
    case 'deal/photo': return updDeal(s, a.id, (d) => ({ ...d, photos: a.remove ? (d.photos || []).filter((p) => p.id !== a.photo.id)
      : (d.photos || []).some((p) => p.id === a.photo.id) ? d.photos.map((p) => (p.id === a.photo.id ? { ...p, ...a.photo } : p)) : [...(d.photos || []), a.photo] }))
    case 'deal/pick': return updDeal(s, a.id, (d) => {
      const scope = { ...(d.scope || {}) }
      if (a.value == null) delete scope[a.key]; else scope[a.key] = a.value
      return { ...d, scope }
    })
    case 'deal/clearInputs': return updDeal(s, a.id, (d) => ({ ...d, inputs: Object.fromEntries(Object.entries(d.inputs).filter(([k]) => !a.keys.includes(k))) }))
    case 'deal/stage': return updDeal(s, a.id, (d) => ({ ...moveStage(d, a.stage), ...(a.stage === 'killed' && a.reason != null ? { killedReason: a.reason } : {}) }))
    case 'deal/remove': return { ...s, deals: s.deals.filter((d) => d.id !== a.id) }
    // Undo: put a deal back exactly as it was (back in its place if it was deleted)
    case 'deal/restore': return s.deals.some((d) => d.id === a.deal.id)
      ? { ...s, deals: s.deals.map((d) => (d.id === a.deal.id ? normalizeDeal(a.deal) : d)) }
      : { ...s, deals: [normalizeDeal(a.deal), ...s.deals] }
    case 'settings/update': return { ...s, settings: normalizeSettings({ ...s.settings, ...a.patch }) }
    case 'settings/assumption': {
      const as = { ...s.settings.assumptions }
      if (a.value == null) delete as[a.key]; else as[a.key] = a.value
      return { ...s, settings: normalizeSettings({ ...s.settings, assumptions: as }) }
    }
    case 'settings/buyBox': return { ...s, settings: normalizeSettings({ ...s.settings, buyBox: { ...s.settings.buyBox, [a.key]: a.value } }) }
    case 'sync/merge': {
      const p = a.patch || {}
      if (!Object.keys(p).length) return s
      return normalizeState({ ...s, ...p, meta: s.meta })
    }
    case 'state/replace': return a.state
    default: return s
  }
}

function root(s, a) {
  const next = reducer(s, a)
  if (next === s) return s
  if (a.type === 'sync/merge') return { ...next, _origin: 'remote' }
  return { ...stampChanges(s, next, Date.now()), _origin: 'local' }
}

const Ctx = createContext(null)

export function StoreProvider({ children }) {
  const [state, dispatch] = useReducer(root, null, initial)
  const prev = useRef(state)
  const latest = useRef(state)
  latest.current = state

  useEffect(() => {
    const p = prev.current
    prev.current = state
    if (p === state) return
    for (const col of [...COLLECTIONS, 'settings']) if (p[col] !== state[col]) local.save(col, state[col])
    if (state._origin === 'local') cloud.queue(diffState(p, state))
  }, [state])

  useEffect(() => { cloud.start(() => latest.current, dispatch) }, [])
  return <Ctx.Provider value={{ state, dispatch }}>{children}</Ctx.Provider>
}

export const useStore = () => useContext(Ctx)
export const useSync = () => useSyncExternalStore(cloud.subscribe, cloud.getStatus)
