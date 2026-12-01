// Swipe a row or card (Signal's gesture): right does its main thing, left clears it. The buttons all stay; this is a
// shortcut, on phones and with a mouse. The card slides; behind it a soft glow around a symbol (green dot for the main
// thing, grey × to clear) fills once letting go will act, with one short vibration where phones allow it. A drag that
// starts on a control is left alone, a mostly-vertical drag scrolls, and a swipe never also counts as a tap.
import React, { useRef, useState } from 'react'

const CONTROLS = 'button, a, input, select, textarea, label, [role=listbox], [role=option]'
const MAX = 120 // how far the card can travel
const GO = 72   // past this, letting go acts

// touchOnly: leave the mouse alone (pipeline cards, which a mouse drags between columns instead).
export default function Swipe({ as: Tag = 'div', className = '', cardClassName = '', cardProps = {}, touchOnly, goLabel, noLabel, onGo, onNo, onTap, children, ...rest }) {
  const card = useRef(null)
  const g = useRef(null)
  const swiped = useRef(false)
  const armedRef = useRef(false)
  const [dx, setDx] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [leaving, setLeaving] = useState(0)

  const down = (e) => {
    if (leaving || (e.pointerType === 'mouse' && (touchOnly || e.button !== 0)) || e.target.closest(CONTROLS)) return
    g.current = { x: e.clientX, y: e.clientY, on: false, id: e.pointerId }
    swiped.current = false
  }
  const move = (e) => {
    const s = g.current; if (!s || s.id !== e.pointerId) return
    const rx = e.clientX - s.x, ry = e.clientY - s.y
    if (!s.on) {
      if (Math.abs(ry) > 10 && Math.abs(ry) > Math.abs(rx)) { g.current = null; return } // a scroll
      if (Math.abs(rx) < 10) return
      s.on = true; swiped.current = true; setDragging(true)
      try { card.current.setPointerCapture(e.pointerId) } catch {}
      try { window.getSelection()?.removeAllRanges() } catch {}
    }
    e.preventDefault()
    const can = rx > 0 ? !!onGo : !!onNo
    if (!can) { setDx(rx * 0.12); return } // that way does nothing: a little give only
    const a = Math.abs(rx), next = Math.sign(rx) * (a < GO ? a : Math.min(MAX, GO + (a - GO) * 0.35))
    const armed = Math.abs(next) >= GO
    if (armed && !armedRef.current) try { navigator.vibrate?.(8) } catch {}
    armedRef.current = armed
    setDx(next)
  }
  const up = () => {
    const s = g.current; g.current = null; setDragging(false); armedRef.current = false
    if (!s?.on) return
    const go = dx > 0
    if (Math.abs(dx) >= GO && (go ? onGo : onNo)) {
      const dir = Math.sign(dx)
      setLeaving(dir); setDx(dir * ((card.current?.offsetWidth || 400) + 40))
      setTimeout(() => { (go ? onGo : onNo)(); setLeaving(0); setDx(0) }, 220)
    } else setDx(0)
  }
  const armed = Math.abs(dx) >= GO
  const go = dx > 0
  return (
    <Tag className={`sw-wrap ${className}`} {...rest}>
      {dx !== 0 && (
        <span className={`sw-back ${go ? 'go' : 'no'} ${go ? 'at-l' : 'at-r'} ${armed ? 'armed' : ''}`} style={{ '--p': Math.min(1, Math.abs(dx) / GO) }} aria-hidden="true">
          <span className="sw-sym">{go ? <span className="sw-dot" /> : <span className="sw-x">×</span>}<span className="sw-cue">{go ? goLabel : noLabel}</span></span>
        </span>
      )}
      <div {...cardProps} ref={card} className={`sw-card ${cardClassName} ${dragging ? 'drag' : ''} ${leaving ? 'leaving' : ''}`} style={{ transform: dx ? `translateX(${dx}px)` : undefined }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onClick={(e) => { if (swiped.current) { swiped.current = false; e.preventDefault(); return } if (!e.target.closest(CONTROLS)) onTap?.() }}>
        {children}
      </div>
    </Tag>
  )
}
