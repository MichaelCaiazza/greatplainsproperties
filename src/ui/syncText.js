// The one-line sync status, for the sidebar and Settings.
import { PREVIEW } from '../state/store.jsx'

export function syncText(s) {
  const t = {
    starting: 'Starting…', local: PREVIEW ? 'Preview · sample data' : 'This device only', live: s.queued ? `Saving ${s.queued}…` : `Saved${s.email ? ` · ${s.email}` : ''}`,
    offline: `Offline${s.queued ? ` · ${s.queued} waiting` : ''}`, signin: 'Signed out', error: 'Sync problem',
  }[s.mode] || s.mode
  return s.error && s.mode === 'live' ? 'Sync problem' : t
}
