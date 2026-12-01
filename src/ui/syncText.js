// The one-line sync status, for the sidebar and Settings, coloured as Signal's is: green when everything is saved,
// grey while saving, amber offline or signed out, red on a sync problem, plain when the data is on this device only.
import { PREVIEW } from '../state/store.jsx'

export function syncText(s) {
  const t = {
    starting: 'Connecting…', local: PREVIEW ? 'Preview · sample data' : 'This device only', live: s.queued ? `Saving… (${s.queued})` : `Saved${s.email ? ` · ${s.email}` : ''}`,
    offline: `Offline · saved on this device${s.queued ? ` (${s.queued} queued)` : ''}`, signin: 'Signed out · sign in again', error: `Sync problem: ${s.error || 'unknown'}`,
  }[s.mode] || s.mode
  return s.error && s.mode === 'live' ? `Sync problem: ${s.error}` : t
}

export function syncTone(s) {
  if (s.error && (s.mode === 'live' || s.mode === 'error')) return 'bad'
  if (s.mode === 'live') return s.queued ? 'busy' : 'good'
  if (s.mode === 'offline' || s.mode === 'signin') return 'warn'
  return 'quiet'
}

const since = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago` }
export const syncTitle = (s) => (s.mode === 'local' && !PREVIEW ? 'Not served by the Worker, so nothing syncs. Export regularly.' : s.lastSync ? `Last synced ${since(s.lastSync)}` : '')
