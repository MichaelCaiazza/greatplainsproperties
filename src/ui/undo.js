// The Undo bar (Signal's UndoBar): after a swipe, a pass or a delete, one line at the bottom says what happened, with
// Undo, for six seconds. One at a time; a new one replaces the last.
import { useSyncExternalStore } from 'react'

let current = null, timer = null
const subs = new Set()
const emit = () => subs.forEach((f) => f())
export function notify(text, undo) {
  clearTimeout(timer)
  current = { id: Date.now(), text, undo }
  emit()
  timer = setTimeout(dismiss, 6000)
}
export function dismiss() { clearTimeout(timer); current = null; emit() }
export const useToast = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => current)

// Change a deal and offer to put it back exactly as it was.
export function changeDeal(dispatch, deal, action, text) {
  dispatch(action)
  notify(text, () => dispatch({ type: 'deal/restore', deal }))
}
