// Search, as Signal's: a popup over the blurred page with one box. Empty, it lists the pages; type and it finds
// deals by address, town, source, stage, strategy or a word in the notes (every word you type, as the start of a
// word, in any order). Arrow keys move, Enter opens, Esc, Back or a tap outside closes; on a phone it's the same card, near the top. Opens from the sidebar's Search, the phone's
// magnifier, Ctrl+F or ⌘F (in place of the browser's find; press it again inside for the browser's), Ctrl/⌘+K and /.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../../state/store.jsx'
import { stageLabel, strategyLabel } from '../../model/schema.js'
import { usd } from '../../model/fmt.js'
import { go, useBack } from '../nav.js'
import { Icon } from './ui.jsx'

export const MOD = /Mac|iPhone|iPad|iPod/.test(typeof navigator !== 'undefined' ? navigator.platform || navigator.userAgent : '') ? '⌘' : 'Ctrl+'
const norm = (x) => String(x || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')
const wordsOf = (q) => norm(q).split(' ').filter(Boolean)
const hasAll = (words, ...xs) => { if (!words.length) return false; const hay = ' ' + xs.map(norm).join(' ') + ' '; return words.every((w) => hay.includes(' ' + w)) }

export function matchDeals(deals, query, max = 40) {
  const words = wordsOf(query)
  if (!words.length) return []
  const phrase = words.join(' ')
  const rank = (d) => { const t = ' ' + norm(d.address) + ' '; return t.includes(' ' + phrase) ? 0 : words.every((w) => t.includes(' ' + w)) ? 1 : 2 }
  return deals.filter((d) => hasAll(words, d.address, d.source, d.notes, d.killedReason, stageLabel(d.stage), d.strategy ? strategyLabel(d.strategy) : ''))
    .map((d, k) => ({ d, k, r: rank(d) }))
    .sort((a, b) => (a.d.stage === 'killed') - (b.d.stage === 'killed') || a.r - b.r || String(b.d.createdAt).localeCompare(String(a.d.createdAt)) || a.k - b.k)
    .map((x) => x.d).slice(0, max)
}

const PAGES = [['leads', 'Leads'], ['deals', 'Pipeline'], ['settings', 'Settings'], ['connections', 'Connections'], ['learn', 'Learn']]

export function SearchButton({ onOpen }) {
  return (
    <button type="button" className="side-search" onClick={onOpen} title={`Search (${MOD}F)`}>
      <Icon name="search" size={15} /><span>Search</span><kbd>{MOD}F</kbd>
    </button>
  )
}

export function SearchPalette({ onClose, onAdd }) {
  const { state } = useStore()
  const [narrow] = useState(() => { try { return matchMedia('(max-width: 600px)').matches } catch { return false } })
  const [touch] = useState(() => { try { return !matchMedia('(hover: hover) and (pointer: fine)').matches } catch { return false } })
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const input = useRef(null)
  const list = useRef(null)
  useBack(true, onClose)
  useEffect(() => { input.current?.focus() }, [])
  useEffect(() => { setI(0) }, [q])
  useEffect(() => { list.current?.querySelector('li.on')?.scrollIntoView?.({ block: 'nearest' }) }, [i])

  const items = useMemo(() => {
    const words = wordsOf(q)
    const out = []
    if (!words.length || hasAll(words, 'Add lead new')) out.push({ t: 'add', id: 'add', label: 'Add lead', sub: 'Action' })
    for (const [id, label] of PAGES) if (!words.length || hasAll(words, label)) out.push({ t: 'page', id, label, sub: 'Page' })
    for (const d of matchDeals(state.deals, q)) {
      const town = String(d.address).split(',').slice(1, 2).join('').trim()
      out.push({ t: 'deal', id: d.id, done: d.stage === 'killed', label: String(d.address).split(',')[0], sub: [town, d.stage === 'killed' ? 'Declined' : stageLabel(d.stage), d.asking != null ? usd(d.asking) : null].filter(Boolean).join(' · ') })
    }
    return out
  }, [q, state.deals])

  const open = (it) => {
    if (!it) return
    onClose()
    setTimeout(() => { if (it.t === 'add') onAdd(); else go(it.t === 'deal' ? `deal/${it.id}` : it.id) }, 0)
  }
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(items.length - 1, x + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(0, x - 1)) }
    else if (e.key === 'Enter') { e.preventDefault(); open(items[i]) }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() }
  }

  return createPortal(
    <div className="palette-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Search">
        <div className="palette-top">
          <Icon name="search" size={18} />
          <input ref={input} className="palette-in" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey}
            placeholder={narrow ? 'Search deals' : 'Search deals by address, town, source, stage or notes'} aria-label="Search" autoComplete="off" spellCheck="false"
            role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={items[i] ? `pal-${i}` : undefined} />
        </div>
        <ul ref={list} id="palette-list" className="palette-list" role="listbox">
          {items.map((it, k) => (
            <li key={it.t + it.id} id={`pal-${k}`} role="option" aria-selected={k === i} className={k === i ? 'on' : ''} onMouseEnter={() => setI(k)} onClick={() => open(it)}>
              <span className={`palette-label ${it.done ? 'palette-done' : ''}`}>{it.label}</span><span className="palette-sub">{it.sub}</span>
            </li>
          ))}
          {items.length === 0 && <li className="palette-empty">Nothing matches “{q.trim()}”.</li>}
        </ul>
        {!touch && <div className="palette-foot"><span><kbd>↑↓</kbd> move</span><span><kbd>⏎</kbd> open</span><span><kbd>esc</kbd> close</span></div>}
      </div>
    </div>, document.body)
}
