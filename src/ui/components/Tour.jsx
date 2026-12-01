// The welcome tour, made the way Signal's is: a welcome, the method, then the app dimmed with one thing ringed at a
// time and a note beside it (a sheet at the top or bottom on a phone), then three first moves.
// Opens by itself the first time (settings.tourDone unset); Learn replays it. Arrow keys step, Escape ends it.
import React, { useEffect, useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { MOD } from './Search.jsx'

const COUNT = 8 // numbered steps after the welcome
export const startTour = () => window.dispatchEvent(new Event('gpp:tour'))

function Dots({ n }) {
  return <span className="tour-dots" aria-label={`Step ${n} of ${COUNT}`}>{Array.from({ length: COUNT }, (_, i) => <i key={i} className={i + 1 === n ? 'on' : ''} />)}</span>
}

// What each coach-mark step rings: selectors in order of preference; the first one on screen wins.
const TARGETS = {
  2: ['.add-bar'],
  3: ['.stats'],
  4: ['.rows .row'],
  5: ['[data-tour="page-deals"]', '.tabbar button:nth-child(2)'],
  6: ['.side-search', '.tb-icon[aria-label="Search"]'],
  7: ['.sidenav [data-tour="settings"]', '.topbar [data-tour="settings"]'],
}
const visible = (r) => r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight
function findTarget(step) {
  for (const sel of TARGETS[step] || []) {
    const r = [...document.querySelectorAll(sel)].map((el) => el.getBoundingClientRect()).find(visible)
    if (r) return r
  }
  return null
}

export default function Tour({ onLeads, onEnd, onTargets, onConnect, onAdd }) {
  const [step, setStep] = useState(0)
  const [rect, setRect] = useState(null)
  const [vw, setVw] = useState(() => window.innerWidth)
  const phone = vw <= 820

  useEffect(() => { onLeads() }, [])
  useLayoutEffect(() => {
    if (!TARGETS[step]) { setRect(null); return }
    document.querySelector(TARGETS[step][0])?.scrollIntoView?.({ block: 'center' })
    const measure = () => { setVw(window.innerWidth); const r = findTarget(step); setRect((old) => (r && old && ['top', 'left', 'width', 'height'].every((k) => Math.round(r[k]) === Math.round(old[k])) ? old : r)) }
    measure()
    const iv = setInterval(measure, 250)
    window.addEventListener('resize', measure); window.addEventListener('scroll', measure, true)
    return () => { clearInterval(iv); window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true) }
  }, [step])
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); onEnd() }
      else if (e.key === 'ArrowRight' && step > 0 && step < COUNT) setStep(step + 1)
      else if (e.key === 'ArrowLeft' && step > 0) setStep(step - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step])

  const next = () => setStep(step + 1)
  const prev = () => setStep(Math.max(0, step - 1))
  const skip = <button type="button" className="tour-skip" onClick={onEnd}>Skip tour</button>
  const nav = (n) => (
    <div className="tour-foot"><Dots n={n} /><span className="tour-btns"><button type="button" className="btn tour-btn" onClick={prev}>Back</button><button type="button" className="btn primary tour-btn" onClick={next}>Next</button></span></div>
  )
  const label = (t, n) => <div className="tour-top"><span className="tour-kicker">{t} · {n} of {COUNT}</span>{skip}</div>

  if (step === 0) return createPortal(
    <div className="tour-scrim blur"><div className="tour-dialog tour-welcome" role="dialog" aria-modal="true" aria-labelledby="tour-h">
      <img className="tour-mark on-light" src="/brand/key-green.png" alt="" /><img className="tour-mark on-dark" src="/brand/key-cream.png" alt="" />
      <div className="tour-kicker">Welcome to Great Plains Properties</div>
      <h1 id="tour-h">From lead to keys.</h1>
      <p>Every address you add is underwritten four ways, with the most you could pay for each. You work the ones that clear.</p>
      <p className="dim">About a minute: the method, then the places you’ll use most.</p>
      <div className="tour-stack"><button type="button" className="btn primary tour-btn big" autoFocus onClick={next}>Take the tour</button><button type="button" className="btn tour-btn big" onClick={onEnd}>Skip for now</button></div>
      <div className="tour-note">Replay it any time from Settings › Learn.</div>
    </div></div>, document.body)

  if (step === 1) return createPortal(
    <div className="tour-scrim blur"><div className="tour-dialog tour-method" role="dialog" aria-modal="true" aria-labelledby="tour-h">
      {label('The method', 1)}
      <h2 id="tour-h">One number decides a deal: the max offer.</h2>
      <div className="tour-cards">
        <div className="tour-card"><span className="tour-kicker">Leads</span><b>Every address, in one place</b><span>Type it, or paste a whole listing. A lookup fills in value, rent, taxes and the house.</span></div>
        <div className="tour-card hot"><span className="tour-kicker"><span className="ai-star">✦</span> Max offer</span><b>The most you could pay</b><span>For BRRRR, buy &amp; hold, flip and wholesale, against your investment criteria. The highest is the best strategy.</span></div>
        <div className="tour-card"><span className="tour-kicker">Pipeline</span><b>Offer to keys</b><span>Offer, contract, then the stages for the selected strategy. Actuals replace estimates as they happen.</span></div>
      </div>
      <div className="tour-kicker tour-steps-h">Every deal, the same four steps</div>
      <div className="tour-steps">
        <span><b>Capture</b>add the lead</span><i aria-hidden="true">→</i>
        <span><b>Look up</b>the real numbers</span><i aria-hidden="true">→</i>
        <span><b>Underwrite</b>four max offers</span><i aria-hidden="true">→</i>
        <span><b>Execute</b>offer at the max</span>
      </div>
      {nav(1)}
    </div></div>, document.body)

  if (step === COUNT) {
    const move = (n, title, sub, go) => (
      <div className="tour-move"><span className="tour-num">{n}</span><span className="tour-move-t"><b>{title}</b><br />{sub}</span><button type="button" className="btn sm" onClick={() => { onEnd(); go() }}>Open</button></div>
    )
    return createPortal(
      <div className="tour-scrim blur"><div className="tour-dialog tour-finish" role="dialog" aria-modal="true" aria-labelledby="tour-h">
        <div className="tour-top"><span className="tour-kicker">You’re set · {COUNT} of {COUNT}</span></div>
        <h2 id="tour-h">Three moves to start</h2>
        <p className="dim">Do them now or later. Each one makes every max offer yours.</p>
        <div className="tour-moves">
          {move(1, 'Set your investment criteria', 'The cash flow, profit and fee a deal must meet.', onTargets)}
          {move(2, 'Connect RentCast', 'So a lookup fills in value, rent and the house.', onConnect)}
          {move(3, 'Add your first lead', 'An address and the asking price is enough.', onAdd)}
        </div>
        <div className="tour-motto">You make your money when you buy.</div>
        <div className="tour-foot"><Dots n={COUNT} /><span className="tour-btns"><button type="button" className="btn tour-btn" onClick={prev}>Back</button><button type="button" className="btn primary tour-btn" autoFocus onClick={onEnd}>Done</button></span></div>
      </div></div>, document.body)
  }

  const mod = phone ? '' : <> or <kbd>N</kbd></>
  const body = {
    2: <>{label('Add a lead', 2)}<h3>One bar for every lead</h3><p>An address, the asking price, where it came from. Or paste a whole listing: <span className="ai-star">✦</span> it reads the address, price and the house for you.</p><p className="dim small">Press the bar{mod} from anywhere. Lookup fills in value, rent and taxes.</p></>,
    3: <>{label('At a glance', 3)}<h3>Where your leads stand</h3><p>How many you’re working, how many meet your criteria, which still need numbers, and what came in this week.</p></>,
    4: <>{label('Leads', 4)}<h3>Sorted by what’s worth a call</h3><p><b>Qualified</b> first, then <b>Pending data</b>, then <b>Below criteria</b>. Each shows the asking price and the best max offer, green when there’s room.</p><p className="dim small">Swipe right to advance, left to decline{phone ? '' : ', or use the buttons on hover'}. Tap for the full read.</p></>,
    5: <>{label('Pipeline', 5)}<h3>Every deal you’re working</h3><p>Analyzing, Offer made, Under contract, In progress, then Closed. {phone ? 'Swipe a card right for its next stage.' : 'Drag a card to move it; swipe on a phone.'}</p><p className="dim small">Your cash tied up and anything gone stale are counted at the top.</p></>,
    6: <>{label('Search', 6)}<h3>Find any deal</h3><p>By address, town, source, stage or anything in its notes.{phone ? '' : <> Press <kbd>{MOD}F</kbd> from anywhere.</>}</p></>,
    7: <>{label('Settings', 7)}<h3>Make it yours</h3><p>Investment criteria and assumptions, the buy box, <span className="ai-star">✦</span> smart features, Connections for RentCast and AI, and <b>Learn</b>, where the math lives and this tour replays.</p></>,
  }[step]

  const pad = 8
  const ring = rect && { left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2, borderRadius: 14 }
  let place
  if (!rect) place = { mode: 'center' }
  else if (phone) place = { mode: rect.top + rect.height / 2 > window.innerHeight / 2 ? 'sheet-top' : 'sheet-bottom' }
  else {
    const W = 380, gap = 20, H = window.innerHeight
    const left = rect.right + gap + W <= vw - 12 ? rect.right + gap : rect.left - gap - W >= 12 ? rect.left - gap - W : Math.max(12, Math.min(vw - W - 12, rect.left))
    const below = left === Math.max(12, Math.min(vw - W - 12, rect.left)) && rect.right + gap + W > vw - 12 && rect.left - gap - W < 12
    const style = below ? (rect.bottom + 300 < H ? { left, top: rect.bottom + gap } : { left, bottom: H - rect.top + gap })
      : rect.top > H / 2 ? { left, bottom: Math.max(12, H - rect.bottom) } : { left, top: Math.max(12, Math.min(rect.top, H - 320)) }
    place = { mode: 'beside', style }
  }
  return createPortal(
    <div className="tour-layer">
      {ring ? <div className="tour-ring" style={ring} /> : <div className="tour-dim" />}
      <div key={step} className={`tour-note-card ${place.mode}`} style={place.style} role="dialog" aria-modal="true">
        {phone && place.mode !== 'center' && <span className="tour-grab" aria-hidden="true" />}
        {body}
        {nav(step)}
      </div>
    </div>, document.body)
}
