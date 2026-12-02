// The small shared pieces every page is built from. One look, one behavior, everywhere.
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { parseNum, editText, usd, pct } from '../../model/fmt.js'
import { useBack } from '../nav.js'

// ---- Icons: Signal's set (24 grid, 1.8 stroke, round caps), plus the few this app needs drawn the same way -------
const P = {
  // from Signal, unchanged
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>,
  intake: <><path d="M3 13l2.5-8h13L21 13" /><path d="M3 13v6a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-6" /><path d="M3 13h5l1.5 3h5l1.5-3h5" /></>,
  refresh: <><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></>,
  pin: <><path d="M9 3h6" /><path d="M10 3v5.5L7 12v1.5h10V12l-3-3.5V3" /><path d="M12 13.5V21" /></>,
  back: <path d="M15 5l-7 7 7 7" />,
  alert: <><path d="M12 4.5 3.5 19h17z" /><path d="M12 10v4" /><path d="M12 16.6v.4" /></>,
  folder: <path d="M3.5 7.5A1.5 1.5 0 0 1 5 6h4.2l1.8 2H19a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z" />,
  edit: <><path d="M14.5 5.5l4 4" /><path d="M4.5 19.5l1-4 10-10a2.1 2.1 0 0 1 3 3l-10 10z" /></>,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0" /><path d="M12 17.5V21" /></>,
  camera: <><path d="M3.5 8.5a1.5 1.5 0 0 1 1.5-1.5h2.5l1.6-2.2h5.8L16.5 7H19a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z" /><circle cx="12" cy="12.8" r="3.4" /></>,
  stop: <rect x="7" y="7" width="10" height="10" rx="2" />,
  file: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 17h6" /></>,
  forward: <path d="M9 5l7 7-7 7" />,
  plus: <path d="M12 5v14M5 12h14" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></>,
  pencil: <><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></>,
  external: <><path d="M14 4h6v6" /><path d="M20 4l-9 9" /><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></>,
  // drawn for this app in the same hand
  download: <><path d="M12 4v11" /><path d="M7 10.5l5 5 5-5" /><path d="M5 20h14" /></>,
  link: <><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1" /><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" /></>,
  learn: <><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5z" /><path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z" /></>,
  pipeline: <><rect x="3.5" y="4.5" width="4.5" height="15" rx="1.5" /><rect x="9.75" y="4.5" width="4.5" height="10" rx="1.5" /><rect x="16" y="4.5" width="4.5" height="12.5" rx="1.5" /></>,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  chevron: <path d="M6 9l6 6 6-6" />,
  trash: <><path d="M4 7h16" /><path d="M9.5 7V4.5h5V7" /><path d="M6.5 7l1 13h9l1-13" /></>,
}
export function Icon({ name, size = 20, className = '' }) {
  return (
    <svg className={`icon ${className}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P[name]}</svg>
  )
}

// ---- The key mark: the real GPP icon files, green on light, cream on dark ----------------------------------------
export function KeyMark({ height = 22 }) {
  return (
    <span className="keymark" style={{ height }}>
      <img src="/brand/key-green.png" alt="" className="on-light" />
      <img src="/brand/key-cream.png" alt="" className="on-dark" />
    </span>
  )
}

// ---- Number field --------------------------------------------------------------------------------------------------
// Holds what you type as text while you type, saves a number. `placeholder` shows the value in use when blank
// (from the lookup, your assumptions…), so an empty box is never a mystery.
export function NumField({ label, value, onChange, unit, placeholder, hint, tip, changed, id, ariaLabel, className = '' }) {
  const [text, setText] = useState(editText(value))
  const [focus, setFocus] = useState(false)
  useEffect(() => { if (!focus) setText(editText(value)) }, [value, focus])
  const commit = (t) => { const n = parseNum(t); onChange(n) }
  const pre = unit === '$' || unit === '$/mo' ? '$' : ''
  const post = unit === '$' ? '' : unit === '$/mo' ? '/mo' : unit
  return (
    <label className={`field ${changed ? 'changed' : ''} ${className}`} htmlFor={id}>
      {label && <span className="field-label">{label}{tip && <Tip text={tip} />}</span>}
      <span className="num-box">
        {pre && <span className="affix">{pre}</span>}
        <input id={id} inputMode="decimal" autoComplete="off" value={text} placeholder={placeholder ?? ''} aria-label={ariaLabel || (typeof label === 'string' ? label : undefined)}
          onFocus={() => setFocus(true)}
          onChange={(e) => { setText(e.target.value); const n = parseNum(e.target.value); if (n !== null || e.target.value.trim() === '') onChange(n) }}
          onBlur={(e) => { setFocus(false); commit(e.target.value) }} />
        {post && <span className="affix">{post}</span>}
      </span>
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  )
}

export function TextField({ label, value, onChange, placeholder, multiline, rows = 4, ariaLabel }) {
  const El = multiline ? 'textarea' : 'input'
  return (
    <label className="field">
      {label && <span className="field-label">{label}</span>}
      <El className="text-box" value={value || ''} placeholder={placeholder} rows={multiline ? rows : undefined} aria-label={ariaLabel} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

// Dropdown, drawn by the app (never the browser's): a button showing the choice, and a list under it. Arrow keys,
// Enter, Escape and type-to-jump work; on a phone the list opens as a sheet from the bottom.
// options: [{ value, label }] or groups [{ group, options: [...] }].
export function Select({ label, value, onChange, options, className = '', ariaLabel }) {
  const flat = options.flatMap((o) => (o.group ? o.options.map((x) => ({ ...x, group: o.group })) : [o]))
  const current = flat.find((o) => o.value === (value ?? '')) || flat[0]
  const [open, setOpen] = useState(false)
  const [hi, setHi] = useState(0)
  const [up, setUp] = useState(false)
  const btn = useRef(null), list = useRef(null)
  const id = useId()
  const phone = typeof window !== 'undefined' && window.matchMedia('(max-width: 600px)').matches
  const show = () => {
    const r = btn.current.getBoundingClientRect()
    setUp(window.innerHeight - r.bottom < Math.min(320, flat.length * 38 + 16) && r.top > window.innerHeight - r.bottom)
    setHi(Math.max(0, flat.indexOf(current))); setOpen(true)
  }
  const close = (refocus = true) => { setOpen(false); if (refocus) btn.current?.focus() }
  const pick = (o) => { if (o.value !== value) onChange(o.value); close() }
  useBack(open, () => close(false)) // the back gesture closes the list, not the page
  useEffect(() => {
    if (!open) return
    const away = (e) => { if (!btn.current?.contains(e.target) && !list.current?.contains(e.target)) close(false) }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open])
  useLayoutEffect(() => { if (open) list.current?.querySelector('[data-hi="true"]')?.scrollIntoView({ block: 'nearest' }) }, [open, hi])
  const key = (e) => {
    if (!open) { if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); show() } return }
    if (e.key === 'Escape') { e.preventDefault(); close() }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(flat.length - 1, h + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(0, h - 1)) }
    else if (e.key === 'Home') { e.preventDefault(); setHi(0) }
    else if (e.key === 'End') { e.preventDefault(); setHi(flat.length - 1) }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(flat[hi]) }
    else if (e.key === 'Tab') close(false)
    else if (e.key.length === 1) { const i = flat.findIndex((o) => o.label.toLowerCase().startsWith(e.key.toLowerCase())); if (i >= 0) setHi(i) }
  }
  let lastGroup = null
  const items = (
    <ul ref={list} id={id} role="listbox" className={`menu ${up ? 'up' : ''} ${phone ? 'sheet' : ''}`} aria-label={ariaLabel || label}>
      {flat.map((o, i) => {
        const head = o.group && o.group !== lastGroup ? (lastGroup = o.group) : null
        return (
          <React.Fragment key={o.value}>
            {head && <li className="menu-group" role="presentation">{head}</li>}
            <li role="option" aria-selected={o.value === current?.value} data-hi={i === hi} className={`menu-item ${i === hi ? 'hi' : ''} ${o.value === current?.value ? 'on' : ''}`}
              onPointerEnter={() => setHi(i)} onClick={() => pick(o)}>
              <span>{o.menuLabel || o.label}</span>{o.value === current?.value && <Icon name="check" size={16} />}
            </li>
          </React.Fragment>
        )
      })}
    </ul>
  )
  return (
    <div className={`field select ${className}`}>
      {label && <span className="field-label">{label}</span>}
      <div className="select-wrap">
        <button ref={btn} type="button" className={`select-box ${open ? 'open' : ''} ${current?.value === '' ? 'is-empty' : ''}`} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id : undefined} aria-label={ariaLabel || label}
          onClick={() => (open ? close() : show())} onKeyDown={key}>
          <span className="select-v">{current?.label}</span><Icon name="chevron" size={16} />
        </button>
        {open && (phone ? createPortal(<div className="sheet-scrim" onClick={() => close(false)}><div onClick={(e) => e.stopPropagation()}>{items}</div></div>, document.body) : items)}
      </div>
    </div>
  )
}

// An actions menu: a button that opens a list of commands (same look as a Select's list; a bottom sheet on phones).
// items: [{ id, label, icon?, hint?, onSelect }]
export function Menu({ label, icon, items, className = '', align = 'right' }) {
  const [open, setOpen] = useState(false)
  const [hi, setHi] = useState(0)
  const btn = useRef(null), list = useRef(null)
  const id = useId()
  const phone = typeof window !== 'undefined' && window.matchMedia('(max-width: 600px)').matches
  const close = (refocus = true) => { setOpen(false); if (refocus) btn.current?.focus() }
  const run = (it) => { close(false); it.onSelect() }
  useBack(open, () => close(false))
  useEffect(() => {
    if (!open) return
    const away = (e) => { if (!btn.current?.contains(e.target) && !list.current?.contains(e.target)) close(false) }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open])
  const key = (e) => {
    if (!open) { if (['ArrowDown', 'Enter', ' '].includes(e.key)) { e.preventDefault(); setHi(0); setOpen(true) } return }
    if (e.key === 'Escape') { e.preventDefault(); close() }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(items.length - 1, h + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(0, h - 1)) }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); run(items[hi]) }
    else if (e.key === 'Tab') close(false)
  }
  const ul = (
    <ul ref={list} id={id} role="menu" className={`menu action-menu ${align} ${phone ? 'sheet' : ''}`} aria-label={label}>
      {items.map((it, i) => (
        <li key={it.id} role="menuitem" data-hi={i === hi} className={`menu-item ${i === hi ? 'hi' : ''}`} onPointerEnter={() => setHi(i)} onClick={() => run(it)}>
          {it.icon && <Icon name={it.icon} size={17} />}<span className="mi-t"><span>{it.label}</span>{it.hint && <small>{it.hint}</small>}</span>
        </li>
      ))}
    </ul>
  )
  return (
    <div className={`menu-wrap ${className}`}>
      <button ref={btn} type="button" className={`btn ghost sm ${open ? 'is-open' : ''}`} aria-label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={() => (open ? close() : (setHi(0), setOpen(true)))} onKeyDown={key}>
        {icon && <Icon name={icon} size={18} />}<span className="menu-label">{label}</span><Icon name="chevron" size={15} />
      </button>
      {open && (phone ? createPortal(<div className="sheet-scrim" onClick={() => close(false)}><div onClick={(e) => e.stopPropagation()}>{ul}</div></div>, document.body) : ul)}
    </div>
  )
}

// Segmented switch: a small set of choices, one picked.
export function Segmented({ value, onChange, options, label }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  )
}

// The app's own dialog (never the browser's alert or confirm). Escape or a click outside closes it; the main button
// takes the focus. `danger` makes it red.
export function Dialog({ title, children, confirm = 'Confirm', cancel = 'Cancel', danger, onConfirm, onClose }) {
  const ok = useRef(null)
  useBack(true, onClose)
  useEffect(() => {
    const prev = document.activeElement
    ok.current?.focus()
    const esc = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('keydown', esc); prev?.focus?.() }
  }, [])
  return createPortal(
    <div className="scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="dialog-t">
        <h2 id="dialog-t">{title}</h2>
        {children && <div className="dialog-body">{children}</div>}
        <div className="dialog-acts">
          <button type="button" className="btn ghost" onClick={onClose}>{cancel}</button>
          <button ref={ok} type="button" className={`btn ${danger ? 'danger' : 'primary'}`} onClick={() => { onClose(); onConfirm() }}>{confirm}</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

// A button for one-way actions (delete, erase, reset): it asks first, in the app's dialog.
export function ConfirmButton({ children, title, message, confirm = 'Confirm', onConfirm, className = '', label }) {
  const [asking, setAsking] = useState(false)
  return (
    <>
      <button type="button" className={`btn ghost ${className}`} aria-label={label} onClick={() => setAsking(true)}>{children}</button>
      {asking && <Dialog title={title || `${confirm}?`} confirm={confirm} danger onConfirm={onConfirm} onClose={() => setAsking(false)}>{message}</Dialog>}
    </>
  )
}

// ⓘ: a sentence or two of explanation, kept off the page until asked for.
export function Tip({ text }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])
  return (
    <span className="tip" ref={ref}>
      <button type="button" className="tip-i" aria-label="More about this" aria-expanded={open} onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(!open) }}>i</button>
      {open && <span className="tip-box" role="note">{text}</span>}
    </span>
  )
}

// Every page starts the same way, as in Signal: the name in small capitals, a quiet line after it, actions at the
// right, and a rule underneath.
export function PageHead({ title, meta, tip, children }) {
  return (
    <header className="page-head">
      <div className="ph-title"><h1>{title}</h1>{tip && <Tip text={tip} />}{meta && <span className="ph-meta">{meta}</span>}</div>
      {children && <div className="ph-acts">{children}</div>}
    </header>
  )
}

export function Panel({ title, action, children, className = '', tip }) {
  return (
    <section className={`panel ${className}`}>
      {(title || action) && <header className="panel-h"><h2>{title}{tip && <Tip text={tip} />}</h2>{action}</header>}
      {children}
    </section>
  )
}

export function Chip({ tone = 'quiet', children, title }) { return <span className={`chip ${tone}`} title={title}>{children}</span> }

// A value with its label, the way numbers are shown everywhere.
export function Stat({ label, value, sub, tone }) {
  return <div className={`stat ${tone || ''}`}><span className="stat-l">{label}</span><span className="stat-v">{value}</span>{sub && <span className="stat-s">{sub}</span>}</div>
}

export const money = (n, unit = '') => (unit === '/mo' ? `${usd(n)}/mo` : usd(n))
export { usd, pct }

// A label that may start with ✦: the mark gets the smart-feature colour.
export const Starred = ({ text }) => (String(text).startsWith('✦') ? <><span className="ai-star">✦</span>{String(text).slice(1)}</> : text)

// On/off switch with a label and a line about it (Signal's switch row).
export function Switch({ checked, onChange, label, about, children }) {
  return (
    <label className="switch-row">
      <span className="switch"><input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} /><span /></span>
      <span className="switch-t"><b><Starred text={label} /></b>{about && <span className="small dim">{about}</span>}{children}</span>
    </label>
  )
}

