// Pages and the back gesture, without a router library (the same scheme as Signal's storage/nav.js).
//
// Pages live in the URL hash (#/leads, #/deals, #/deal/<id>, #/settings), and every move between pages is a history
// entry, so the phone's back gesture, the browser's back button and refresh all do what you'd expect. Anything that
// opens on top of a page (a dropdown, a sheet, a dialog) adds an entry too, through useBack(): back closes it and
// leaves you on the page, instead of leaving the page behind it.
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'

const parse = (hash = location.hash) => {
  const [page = 'leads', id = null] = String(hash).replace(/^#\/?/, '').split('/').filter(Boolean)
  return { page, id }
}
let current = parse()
const subs = new Set()
function set(next) {
  if (next.page === current.page && next.id === current.id) return
  current = next
  subs.forEach((f) => f())
  try { window.scrollTo(0, 0) } catch {}
}
const update = () => set(parse())

// Some places the app can run don't allow changing the address or history: an HTML preview shown inside another
// app, for one. There every move is kept in memory instead, so the buttons still work (the back gesture can't).
let memory = false
const mem = []
const tryHistory = (fn) => { if (memory) return false; try { fn(); return true } catch { memory = true; return false } }

// history.state.gpp counts how deep into the app this entry is (0: where you came in), so Back can tell whether
// there's an app page to go back to or whether it should go to a sensible page instead of leaving the app.
const depth = () => { try { return history.state && Number.isFinite(history.state.gpp) ? history.state.gpp : 0 } catch { return 0 } }
if (depth() === 0) tryHistory(() => history.replaceState({ gpp: 0 }, ''))

const closers = [] // panels open now, most recent last
let ignore = 0     // back steps we took ourselves, not to act on
let pending = 0    // entries panels gave up, removed on the next tick unless another panel takes one over

window.addEventListener('popstate', () => {
  if (ignore > 0) { ignore--; return }
  const c = closers.pop()
  if (c) { try { flushSync(() => c.fn()) } catch { c.fn() }; return } // a panel was open: close it, stay on the page
  update()
})
window.addEventListener('hashchange', update) // a link or a typed address

export const useRoute = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => current)

// A panel that just closed itself leaves its history entry for a moment (removed on the next tick). Moving pages in
// that moment reuses the entry (go) or steps back over it too (back), so the two never race.
const pathOf = (r) => (r.id ? `${r.page}/${r.id}` : r.page)
export function go(path) {
  const next = parse(`#/${path}`)
  if (next.page === current.page && next.id === current.id) return
  const ok = tryHistory(() => {
    if (pending > 0) { pending--; history.replaceState({ gpp: depth() + 1 }, '', `#/${path}`) }
    else history.pushState({ gpp: depth() + 1 }, '', `#/${path}`)
  })
  if (ok) update()
  else { mem.push(pathOf(current)); set(next) }
}

// Back inside the app; with nothing behind (a link opened straight to a deal), go to `fallback` instead.
// Switch pages without adding a step to Back: moving between Settings' own pages, so Back leaves Settings in one go.
export function swap(path) {
  const next = parse(`#/${path}`)
  if (next.page === current.page && next.id === current.id) return
  const ok = tryHistory(() => history.replaceState({ gpp: depth() }, '', `#/${path}`))
  if (ok) update()
  else set(next)
}
export function back(fallback = 'leads') {
  if (memory) { set(parse(`#/${mem.length ? mem.pop() : fallback}`)); return }
  const extra = pending; pending = 0
  if (depth() > 0) history.go(-(1 + extra))
  else if (tryHistory(() => history.replaceState({ gpp: 0 }, '', `#/${fallback}`))) update() // a panel's leftover entry just becomes this page
  else set(parse(`#/${fallback}`))
}

function flush() { const n = pending; pending = 0; for (let i = 0; i < n; i++) { ignore++; try { history.back() } catch {} } }

// While `open`, a back gesture calls onClose instead of leaving the page.
export function useBack(open, onClose) {
  const fn = useRef(onClose); fn.current = onClose
  useEffect(() => {
    if (!open || memory) return // no history here: Escape and the panel's own buttons close it
    const rec = { fn: () => fn.current() }
    if (pending > 0) pending-- // take over an entry a panel just gave up (one panel handing over to another)
    else if (!tryHistory(() => history.pushState({ gpp: depth(), panel: closers.length + 1 }, ''))) return
    closers.push(rec)
    return () => {
      const i = closers.indexOf(rec)
      if (i < 0) return // already closed by a back gesture
      closers.splice(i, 1)
      pending++
      setTimeout(flush, 0)
    }
  }, [open])
}
