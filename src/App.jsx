// The shell, laid out like Signal: a quiet sidebar on a computer (pages, then Settings, sync and version at the
// foot), a thin header with the day and the main action, and on a phone a top bar, an icon tab bar and a round +.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useStore, useSync } from './state/store.jsx'
import { syncText, syncTone, syncTitle } from './ui/syncText.js'
import { useRoute, go, back, swap } from './ui/nav.js'
import { Icon, KeyMark } from './ui/components/ui.jsx'
import { isLead, isOpen } from './model/schema.js'
import { VERSION } from './model/version.js'
import Leads from './ui/pages/Leads.jsx'
import Pipeline from './ui/pages/Pipeline.jsx'
import Deal from './ui/pages/Deal.jsx'
import Settings from './ui/pages/Settings.jsx'
import SignIn from './ui/pages/SignIn.jsx'
import UndoBar from './ui/components/UndoBar.jsx'
import { SearchButton, SearchPalette } from './ui/components/Search.jsx'
import Connections from './ui/pages/Connections.jsx'
import Learn from './ui/pages/Learn.jsx'
import Tour from './ui/components/Tour.jsx'
import AddCard from './ui/components/AddCard.jsx'

// Settings' own pages; while you're in one, the sidebar and tab bar show these and Back (as in Signal).
const SETTINGS = [
  { id: 'settings', label: 'General', icon: 'settings' },
  { id: 'connections', label: 'Connections', icon: 'link' },
  { id: 'learn', label: 'Learn', icon: 'learn' },
]
const PAGES = [
  { id: 'leads', label: 'Leads', icon: 'intake' },
  { id: 'deals', label: 'Pipeline', icon: 'pipeline' },
]

// Add a lead from anywhere: the add-lead card over a blurred page, as Signal's intake button does.
export const addLead = () => window.dispatchEvent(new Event('gpp:add'))

export default function App() {
  const { state, dispatch } = useStore()
  const sync = useSync()
  const route = useRoute()
  const { theme, accent } = state.settings
  useEffect(() => {
    const el = document.documentElement
    if (theme === 'system') el.removeAttribute('data-theme'); else el.setAttribute('data-theme', theme)
    el.setAttribute('data-accent', accent)
  }, [theme, accent])

  // The tour: by itself once, the first time the app opens (after sign-in has settled); Learn replays it.
  const [tour, setTour] = useState(false)
  const settled = sync.mode !== 'starting'
  useEffect(() => { if (settled && !state.settings.tourDone) setTour(true) }, [settled])
  useEffect(() => { const h = () => setTour(true); window.addEventListener('gpp:tour', h); return () => window.removeEventListener('gpp:tour', h) }, [])
  const [adding, setAdding] = useState(false)
  useEffect(() => { const h = () => setAdding(true); window.addEventListener('gpp:add', h); return () => window.removeEventListener('gpp:add', h) }, [])
  const endTour = () => { setTour(false); if (!state.settings.tourDone) dispatch({ type: 'settings/update', patch: { tourDone: new Date().toISOString() } }) }

  // Installed on a phone there's no browser back gesture, so a swipe in from the left edge goes back (in a browser the
  // browser's own gesture does it, through the same history).
  useEffect(() => {
    if (!['deal', 'settings', 'learn', 'connections'].includes(route.page)) return
    const installed = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone
    if (!installed) return
    let s = null
    const start = (e) => { const t = e.touches[0]; s = t.clientX < 28 ? { x: t.clientX, y: t.clientY } : null }
    const end = (e) => { if (!s) return; const t = e.changedTouches[0], dx = t.clientX - s.x, dy = Math.abs(t.clientY - s.y); s = null; if (dx > 80 && dy < 60) back(route.page === 'deal' ? 'deals' : 'leads') }
    document.addEventListener('touchstart', start, { passive: true })
    document.addEventListener('touchend', end, { passive: true })
    return () => { document.removeEventListener('touchstart', start); document.removeEventListener('touchend', end) }
  }, [route.page])

  // Keys, as in Signal: N adds a lead, / searches, ? opens Learn. Not while typing or with a panel open.
  const [searching, setSearching] = useState(false)
  const searchOpen = useRef(false)
  searchOpen.current = searching
  const currentPage = useRef(route.page)
  currentPage.current = route.page
  useEffect(() => {
    const onKey = (e) => {
      // Ctrl+F or ⌘F (and Ctrl/⌘+K) is Search, in place of the browser's find; pressed again inside Search, the
      // browser's own find takes over.
      const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase()
      if (mod && !e.shiftKey && !e.altKey && (k === 'f' || k === 'k')) {
        if (document.querySelector('.tour-layer, .tour-scrim')) return
        if (k === 'f' && searchOpen.current) { setSearching(false); return }
        e.preventDefault(); setSearching((v) => !v); return
      }
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return
      const t = e.target, typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
      if (typing || document.querySelector('.scrim, .sheet-scrim, .menu, .tour-layer, .tour-scrim, .palette-scrim, .card-scrim')) return
      if (e.key === 'n' || e.key === 'N') { e.preventDefault(); addLead() }
      else if (e.key === '/') { e.preventDefault(); setSearching(true) }
      else if (e.key === '?') { e.preventDefault(); if (['settings', 'connections', 'learn'].includes(currentPage.current)) swap('learn'); else go('learn') }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])


  const counts = { leads: state.deals.filter((d) => isLead(d)).length, deals: state.deals.filter((d) => isOpen(d) && !isLead(d)).length }
  const page = ['deal', 'leads', 'deals', 'settings', 'learn', 'connections'].includes(route.page) ? route.page : 'leads'
  const dealStage = page === 'deal' ? state.deals.find((d) => d.id === route.id)?.stage : null
  const active = page === 'deal' ? (dealStage === 'lead' || dealStage === 'killed' ? 'leads' : 'deals') : page
  const inSettings = SETTINGS.some((p) => p.id === page)

  // On a phone, the tab bar slides between pages as Signal's does: the page moves off toward the side you're leaving,
  // and the next one comes in from the side of the tab you tapped. A tap while sliding: the last tap wins.
  const mainRef = useRef(null), slideDir = useRef(0), sliding = useRef(false), slideTo = useRef(null)
  const tabGo = (id, move, tabs) => {
    const el = mainRef.current, from = tabs.indexOf(inSettings ? page : active), to = tabs.indexOf(id)
    const phone = (() => { try { return matchMedia('(max-width: 820px)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false } })()
    if (sliding.current && slideTo.current) { slideTo.current = { id, move }; return }
    if (from === to || !el || !phone || from < 0 || to < 0 || sliding.current || !el.animate) { move(id); return }
    const dir = to > from ? 1 : -1
    sliding.current = true; slideTo.current = { id, move }
    const out = el.animate([{ transform: 'translateX(0)', opacity: 1 }, { transform: `translateX(${-dir * 22}%)`, opacity: 0 }], { duration: 120, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' })
    out.onfinish = () => {
      const next = slideTo.current; slideTo.current = null
      if (!next || tabs.indexOf(next.id) === from) { out.cancel(); sliding.current = false; return }
      slideDir.current = tabs.indexOf(next.id) > from ? 1 : -1
      next.move(next.id)
    }
  }
  useLayoutEffect(() => {
    const dir = slideDir.current, el = mainRef.current
    if (!dir || !el) return
    slideDir.current = 0
    try { window.scrollTo(0, 0) } catch {}
    el.classList.add('slid') // the slide replaces the usual page fade
    const inn = el.animate([{ transform: `translateX(${dir * 26}%)`, opacity: 0 }, { transform: 'translateX(0)', opacity: 1 }], { duration: 240, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'backwards' })
    inn.onfinish = inn.oncancel = () => { sliding.current = false }
  }, [page])
  const mainTabs = PAGES.map((p) => p.id)
  const setTabs = SETTINGS.map((p) => p.id)
  // Settings opens over wherever you are; clicking it again closes it and takes you back there (as in Signal).
  const toggleSettings = () => (inSettings ? back('leads') : go('settings'))
  const today = new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })

  // After every hook above (an early return before them breaks React's hook order when sign-in state changes).
  if (sync.mode === 'signin') return <SignIn />
  return (
    <div className="shell">
      <aside className="sidenav">
        <button type="button" className="brand" onClick={() => go('leads')} aria-label="Great Plains Properties, home">
          <KeyMark height={18} /><span>Great Plains Properties</span>
        </button>
        <SearchButton onOpen={() => setSearching(true)} />
        {inSettings ? (
          <>
            <div className="side-h">Settings</div>
            <nav aria-label="Settings">
              {SETTINGS.map((p) => (
                <button key={p.id} type="button" className={`nav-item ${page === p.id ? 'on' : ''}`} onClick={() => swap(p.id)} aria-current={page === p.id ? 'page' : undefined}><Icon name={p.icon} size={19} /><span>{p.label}</span></button>
              ))}
              <button type="button" className="nav-item" onClick={() => back('leads')}><Icon name="back" size={19} /><span>Back</span></button>
            </nav>
          </>
        ) : (
          <>
            <div className="side-h">Pages</div>
            <nav aria-label="Pages">
              {PAGES.map((p) => (
                <button key={p.id} type="button" data-tour={`page-${p.id}`} className={`nav-item ${active === p.id ? 'on' : ''}`} onClick={() => go(p.id)} aria-current={active === p.id ? 'page' : undefined}>
                  <Icon name={p.icon} size={19} /><span>{p.label}</span>{counts[p.id] ? <span className="nav-count">{counts[p.id]}</span> : null}
                </button>
              ))}
            </nav>
          </>
        )}
        <div className="sidenav-foot">
          <button type="button" data-tour="settings" className={`nav-item ${inSettings ? 'on' : ''}`} onClick={toggleSettings}><Icon name="settings" size={19} /><span>Settings</span></button>
          <span className={`side-meta sync-status tone-${syncTone(sync)}`} title={syncTitle(sync)}>{sync.mode === 'signin' ? <button type="button" className="linkish" onClick={() => location.reload()}>{syncText(sync)}</button> : syncText(sync)}</span>
          <span className="side-meta">v{VERSION}</span>
        </div>
      </aside>

      <header className="topbar">
        <button type="button" className="brand" onClick={() => go('leads')} aria-label="Great Plains Properties, home"><KeyMark height={18} /><span>Great Plains Properties</span></button>
        <div className="tb-right">
          <span className="tb-date">{today}</span>
          {!inSettings && <button type="button" className="btn" onClick={addLead}><Icon name="plus" size={17} />Add lead</button>}
          <button type="button" className="tb-icon" aria-label="Search" onClick={() => setSearching(true)}><Icon name="search" size={21} /></button>
          <button type="button" data-tour="settings" className={`tb-icon ${inSettings ? 'on' : ''}`} aria-label="Settings" aria-current={inSettings ? 'page' : undefined} onClick={toggleSettings}><Icon name="settings" size={22} /></button>
        </div>
      </header>

      <main ref={mainRef} className="main" id="main" key={`${page}/${route.id || ''}`}>
        {page === 'leads' && <Leads />}
        {page === 'deals' && <Pipeline />}
        {page === 'deal' && <Deal id={route.id} />}
        {page === 'settings' && <Settings />}
        {page === 'connections' && <Connections />}
        {page === 'learn' && <Learn />}
      </main>

      {!inSettings && <button type="button" className="fab" aria-label="Add a lead" onClick={addLead}><Icon name="plus" size={26} /></button>}

      <UndoBar />
      {adding && <AddCard onClose={() => setAdding(false)} />}
      {searching && <SearchPalette onClose={() => setSearching(false)} onAdd={addLead} />}
      {tour && <Tour onEnd={endTour} onLeads={() => go('leads')} onTargets={() => go('settings')} onConnect={() => go('connections')} onAdd={addLead} />}

      <nav className={`tabbar ${inSettings ? 'labeled' : ''}`} aria-label={inSettings ? 'Settings' : 'Pages'}>
        {inSettings ? (
          <>
            <button type="button" onClick={() => back('leads')} aria-label="Back"><Icon name="back" size={23} /><span>Back</span></button>
            {SETTINGS.map((p) => (
              <button key={p.id} type="button" className={page === p.id ? 'on' : ''} onClick={() => tabGo(p.id, swap, setTabs)} aria-label={p.label} aria-current={page === p.id ? 'page' : undefined}><Icon name={p.icon} size={23} /><span>{p.label}</span></button>
            ))}
          </>
        ) : PAGES.map((p) => (
          <button key={p.id} type="button" className={active === p.id ? 'on' : ''} onClick={() => tabGo(p.id, go, mainTabs)} aria-label={p.label} aria-current={active === p.id ? 'page' : undefined}>
            <Icon name={p.icon} size={25} />
          </button>
        ))}
      </nav>
    </div>
  )
}
