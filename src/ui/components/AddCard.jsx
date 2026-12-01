// Add a lead from anywhere: a card over the blurred page, as Signal's intake button opens. Esc, Back or a click
// outside closes it; Add closes it too, with Undo on the bar. The same form as the Leads page, so pasting a listing
// and the automatic lookup work here as well.
import React, { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { AddLead } from '../pages/Leads.jsx'
import { Icon } from './ui.jsx'
import { useBack, go } from '../nav.js'

export default function AddCard({ onClose }) {
  useBack(true, onClose)
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('.menu')) return
      const t = document.getElementById('card-address')
      if (t && t.value.trim() && document.activeElement !== t) { t.focus(); return } // something typed: Esc goes back to it first
      onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return createPortal(
    <div className="card-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="add-card" role="dialog" aria-modal="true" aria-label="Add a lead">
        <header className="add-card-h">
          <h2>Add a lead</h2>
          <span className="add-card-acts">
            <button type="button" className="btn ghost sm" onClick={() => { onClose(); setTimeout(() => go('leads'), 0) }}>Open Leads</button>
            <button type="button" className="x-btn" aria-label="Close" onClick={onClose}><Icon name="x" size={18} /></button>
          </span>
        </header>
        <AddLead autoFocus inCard onAdded={onClose} />
      </section>
    </div>, document.body)
}
