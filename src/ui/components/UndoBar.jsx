// The one line at the bottom after a swipe, a pass or a delete: what happened, and Undo.
import React from 'react'
import { useToast, dismiss } from '../undo.js'
import { Icon } from './ui.jsx'

export default function UndoBar() {
  const t = useToast()
  if (!t) return null
  return (
    <div className="undo-bar" role="status" key={t.id}>
      <span className="undo-t">{t.text}</span>
      {t.undo && <button type="button" className="undo-btn" onClick={() => { t.undo(); dismiss() }}>Undo</button>}
      <button type="button" className="undo-x" aria-label="Dismiss" onClick={dismiss}><Icon name="x" size={16} /></button>
    </div>
  )
}
