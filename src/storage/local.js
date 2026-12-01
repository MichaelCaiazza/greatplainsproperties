// This device's copy: plain localStorage, one key per slice. Every load and import goes through normalizeState.
import { emptyState, normalizeState, SCHEMA_VERSION } from '../model/schema.js'

export const PREFIX = 'gppdeals:'
const SLICES = ['deals', 'settings']

export function load() {
  const raw = {}
  for (const s of SLICES) {
    try { const v = localStorage.getItem(PREFIX + s); if (v) raw[s] = JSON.parse(v) } catch (e) { console.error('unreadable', s, e) }
  }
  return Object.keys(raw).length ? normalizeState(raw) : emptyState()
}
export function save(slice, value) { try { localStorage.setItem(PREFIX + slice, JSON.stringify(value)) } catch (e) { console.error('save failed', slice, e) } }

export function exportJson(state) {
  return JSON.stringify({ kind: 'gpp-deals-export', schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), deals: state.deals, settings: state.settings }, null, 2)
}
export function importJson(text) {
  const j = JSON.parse(text)
  if (j?.kind !== 'gpp-deals-export') throw new Error('That isn’t a Great Plains Properties export file.')
  return normalizeState(j)
}
export function eraseLocal() { for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k) }
