// Leads, the home page: get an address in fast, see which ones are worth a call, move the good ones on.
// Every lead is underwritten four ways as soon as it has numbers, so the list sorts itself.
import React, { useMemo, useState } from 'react'
import { useStore, useSync } from '../../state/store.jsx'
import { analyze, buyBoxChecks } from '../../model/analyze.js'
import { newDeal, SOURCES, strategyLabel, houseOf } from '../../model/schema.js'
import { usd, daysSince } from '../../model/fmt.js'
import { readListing, looksLikeListing, listingRequest, parseListingReply, rehabEstimate } from '../../model/smart.js'
import { lookupAddress, askAI } from '../../storage/api.js'
import { DEFAULTS } from '../../model/schema.js'
import { go } from '../nav.js'
import { Icon, NumField, Select, PageHead, Stat } from '../components/ui.jsx'
import { LookupButton, verdictTone } from '../components/deal.jsx'
import Swipe from '../components/Swipe.jsx'
import { Columns, Bars, Split } from '../components/charts.jsx'
import Insights from '../components/Insights.jsx'
import { VoiceButton, ScanButton } from '../components/Capture.jsx'
import { spokenLead } from '../../model/capture.js'
import { leadInsights } from '../../model/insights.js'
import { changeDeal, notify } from '../undo.js'

const GROUPS = [
  { id: 'offer', label: 'Qualified', has: (v) => v === 'works' || v === 'negotiate' },
  { id: 'numbers', label: 'Pending data', has: (v) => v === 'incomplete' },
  { id: 'no', label: 'Below criteria', has: (v) => v === 'no' },
]
const streetOf = (d) => String(d.address || 'Lead').split(',')[0]
const ORDER = { works: 0, negotiate: 1, incomplete: 2, no: 3 }

export default function Leads() {
  const { state, dispatch } = useStore()
  const [showKilled, setShowKilled] = useState(false)
  const rows = useMemo(() => state.deals
    .filter((d) => d.stage === 'lead' || (d.stage === 'killed' && !d.stageHistory.some((h) => !['lead', 'killed'].includes(h.stage))))
    .map((d) => ({ d, a: analyze(d, state.settings) }))
    .sort((x, y) => ORDER[x.a.verdict] - ORDER[y.a.verdict] || y.d.createdAt.localeCompare(x.d.createdAt)), [state.deals, state.settings])
  const live = rows.filter((r) => r.d.stage === 'lead'), killed = rows.filter((r) => r.d.stage === 'killed')
  const worth = live.filter((r) => GROUPS[0].has(r.a.verdict)).length
  const ins = useMemo(() => leadInsights(rows), [rows])
  const week = ins.intake[ins.intake.length - 1].count
  const top = ins.best[0]

  return (
    <div className="page">
      <PageHead title="Leads" />
      <div className="stats">
        <Stat label="Active leads" value={live.length} sub={`${live.filter((r) => r.a.verdict === 'incomplete').length} pending data`} />
        <Stat label="Qualified" value={worth} tone={worth ? 'good' : ''} sub={ins.qualifiedRate != null ? `${Math.round(ins.qualifiedRate * 100)}% of scored leads` : 'None scored yet'} />
        <Stat label="Added this week" value={week} sub={ins.trend != null ? `${ins.trend >= 0 ? '+' : '−'}${Math.abs(Math.round(ins.trend * 100))}% vs prior 4 weeks` : 'Not enough history to compare'} />
        <Stat label="Best opening" value={top ? usd(top.room, { k: true }) : '—'} tone={top ? 'good' : ''} sub={top ? `under max offer · ${streetOf(top.d)}` : 'No lead under max offer'} />
      </div>
      <AddLead />
      {rows.length > 0 && (
        <Insights id="leads">
          <div className="dash-card">
            <h3>New leads per week</h3>
            <Columns name="New leads per week" data={ins.intake.map((w) => ({ key: w.start, label: w.label, value: w.count, tip: `${w.count} added, ${w.qualified} qualified` }))} />
          </div>
          <div className="dash-card">
            <h3>Where active leads stand</h3>
            {live.length ? <Split name="Active leads by verdict" parts={[
              { key: 'works', label: 'Meets criteria', value: ins.mix[0].count, tone: 'good' },
              { key: 'neg', label: 'Above max offer', value: ins.mix[1].count, tone: 'warn' },
              { key: 'no', label: 'Below criteria', value: ins.mix[2].count, tone: 'bad' },
              { key: 'inc', label: 'Pending data', value: ins.mix[3].count, tone: 'quiet' },
            ]} /> : <p className="dim">No active leads.</p>}
            {ins.best.length > 0 && <>
              <h4>Most room under max offer</h4>
              <ul className="dash-list">{ins.best.map((b) => (
                <li key={b.d.id}><button type="button" className="dash-link" onClick={() => go(`deal/${b.d.id}`)}><span>{streetOf(b.d)}</span><span className="good-text">{usd(b.room)}</span></button><span className="dim small">{usd(b.a.p.purchase)} asking · max {usd(b.maxOffer)} as {strategyLabel(b.strategy)}</span></li>
              ))}</ul>
            </>}
          </div>
          <div className="dash-card">
            <h3>Sources</h3>
            <Bars name="Leads by source" rows={ins.sources.slice(0, 6).map((s) => ({ key: s.source, label: s.source, value: s.count, text: s.count, note: s.qualified ? `${Math.round((s.qualified / s.count) * 100)}% qualified` : 'none qualified' }))} />
          </div>
        </Insights>
      )}

      {!live.length && !killed.length && <div className="empty"><p>No leads yet.</p></div>}

      {GROUPS.map((g) => {
        const list = live.filter((r) => g.has(r.a.verdict))
        if (!list.length) return null
        return (
          <section key={g.id} className="group">
            <h2 className="group-h">{g.label}<span className="group-n">{list.length}</span></h2>
            <ul className="rows">{list.map(({ d, a }) => <LeadRow key={d.id} d={d} a={a} dispatch={dispatch} />)}</ul>
          </section>
        )
      })}

      {killed.length > 0 && (
        <section className="group">
          <button type="button" className="disclose" aria-expanded={showKilled} onClick={() => setShowKilled(!showKilled)}><span className={`tri ${showKilled ? 'open' : ''}`} />Declined<span className="group-n">{killed.length}</span></button>
          {showKilled && <ul className="rows quiet">{killed.map(({ d, a }) => <LeadRow key={d.id} d={d} a={a} dispatch={dispatch} killed />)}</ul>}
        </section>
      )}
    </div>
  )
}

// One bar: address, asking, source, Add. More numbers only if you want them now.
// ✦ Paste a whole listing into it and it reads the address, price and the house (plain reading first, then AI when
// it's there). ✦ With auto lookup on, a new lead is looked up the moment it's added.
export function AddLead({ autoFocus, onAdded, inCard }) {
  const { state, dispatch } = useStore()
  const sync = useSync()
  const hosted = sync.mode === 'live' || sync.mode === 'offline'
  const smart = state.settings.smart
  const blank = { address: '', asking: null, source: '', rehab: null, arv: null, rent: null, facts: null, notes: '' }
  const [f, setF] = useState(blank)
  const [more, setMore] = useState(!!inCard)
  const [read, setRead] = useState(null) // what the listing reader found, shown under the bar
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }))
  const fill = (got, by, what = 'the listing') => {
    const { address, asking, notes, source, ...house } = got
    setF((x) => ({ ...x, address: address || x.address, asking: asking ?? x.asking, source: source || x.source, facts: { ...(x.facts || {}), ...house }, notes: notes || x.notes }))
    const bits = [address && 'address', asking && 'price', house.beds && `${house.beds} bd`, house.baths && `${house.baths} ba`, house.sqft && `${house.sqft.toLocaleString('en-US')} sq ft`, house.yearBuilt && `built ${house.yearBuilt}`, house.condition && `${house.condition} rehab`].filter(Boolean)
    setRead(bits.length ? { text: `Read from ${what}${by ? ' by AI' : ''}: ${bits.join(', ')}.`, busy: false } : { text: 'Couldn’t find an address in that. Type it in.', busy: false })
  }
  const onPaste = (e) => {
    if (!smart.listingReader) return
    const text = e.clipboardData?.getData('text') || ''
    if (!looksLikeListing(text)) return
    e.preventDefault()
    fill(readListing(text))
    if (hosted) {
      setRead((r) => ({ ...(r || {}), busy: true }))
      askAI(listingRequest(text)).then((r) => { const got = parseListingReply(r.text); if (Object.keys(got).length) fill(got, true); else setRead((x) => ({ ...x, busy: false })) })
        .catch(() => setRead((x) => ({ ...x, busy: false })))
    }
  }
  // ✦ Say a lead: the plain reader fills the bar straight away, then the AI reads the same words when it's on.
  const heard = (text) => {
    const got = spokenLead(text)
    fill(got, false, 'what you said')
    setMore(true)
    setRead((r) => ({ ...(r || {}), heard: text }))
    if (hosted && smart.listingReader) {
      setRead((r) => ({ ...(r || {}), busy: true }))
      askAI(listingRequest(text)).then((r) => { const ai = parseListingReply(r.text); if (Object.keys(ai).length) { fill({ ...ai, address: got.address || ai.address, source: got.source }, true, 'what you said'); setRead((x) => ({ ...x, heard: text })) } else setRead((x) => ({ ...x, busy: false })) })
        .catch(() => setRead((x) => ({ ...x, busy: false })))
    }
  }
  const capErr = (text) => setRead({ text, busy: false, error: true })
  const submit = (e) => {
    e.preventDefault()
    if (!f.address.trim()) return
    const inputs = Object.fromEntries(['rehab', 'arv', 'rent'].filter((k) => f[k] != null).map((k) => [k, f[k]]))
    // A listing that says how much work it needs gets a rehab estimate, when there's a size and no rehab typed.
    if (inputs.rehab == null && f.facts?.condition && f.facts?.sqft) {
      const est = rehabEstimate(f.facts, f.facts.condition, { ...DEFAULTS, ...state.settings.assumptions })
      if (est) inputs.rehab = est.amount
    }
    const deal = newDeal({ address: f.address.trim(), asking: f.asking, source: f.source, inputs, facts: f.facts, notes: f.notes })
    dispatch({ type: 'deal/add', deal })
    if (smart.autoLookup && hosted) {
      lookupAddress(deal.address).then(({ cached, errors, calls, ...data }) => dispatch({ type: 'deal/update', id: deal.id, patch: { lookup: { ...data, cached: !!cached } } })).catch(() => {})
    }
    setF(blank); setMore(!!inCard); setRead(null)
    notify(`Added ${deal.address.split(',')[0]}`, () => dispatch({ type: 'deal/remove', id: deal.id }))
    onAdded?.(deal)
  }
  return (
    <section className="intake">
      <form onSubmit={submit} className="add-bar">
        <span className="add-icon"><Icon name="plus" size={18} /></span>
        <input id={inCard ? 'card-address' : 'lead-address'} autoFocus={autoFocus} className="add-addr" value={f.address} onChange={(e) => set('address')(e.target.value)} onPaste={onPaste}
          placeholder={smart.listingReader ? 'Address, or paste a listing' : 'Address'} autoComplete="off" aria-label="Address" />
        <NumField className="add-ask" ariaLabel="Asking price" placeholder="Asking" unit="$" value={f.asking} onChange={set('asking')} />
        <Select className="add-src" ariaLabel="Source" value={f.source} onChange={set('source')} options={[{ value: '', label: 'Source', menuLabel: 'None' }, ...SOURCES.map((s) => ({ value: s, label: s }))]} />
        <button type="submit" className="btn primary add-btn" disabled={!f.address.trim()}>Add</button>
      </form>
      {read && <p className="read-note"><span className="ai-star">✦</span> {read.busy ? (read.heard ? 'Reading what you said…' : 'Reading the listing…') : read.text}{!read.busy && <button type="button" className="linkish" onClick={() => { setF(blank); setRead(null) }}>{read.error ? 'Dismiss' : 'Clear'}</button>}</p>}
      {read?.heard && !read.busy && <p className="heard">“{read.heard}”</p>}
      {more
        ? <div className="add-more">
          <NumField label="Rehab" unit="$" value={f.rehab} onChange={set('rehab')} />
          <NumField label="ARV" unit="$" value={f.arv} onChange={set('arv')} />
          <NumField label="Rent" unit="$/mo" value={f.rent} onChange={set('rent')} />
        </div>
        : null}
      <div className="capture-row">
        <VoiceButton hosted={hosted} onText={heard} onError={capErr} />
        <ScanButton hosted={hosted} onError={capErr} dispatch={dispatch} autoLookup={smart.autoLookup && hosted} />
        {!more && <button type="button" className="linkish more-link" onClick={() => setMore(true)}>More fields</button>}
      </div>
    </section>
  )
}

function LeadRow({ d, a, dispatch, killed }) {
  const { state } = useStore()
  const outside = buyBoxChecks(d, a.p, state.settings.buyBox).filter((c) => !c.ok)
  const best = a.strategies.find((s) => s.id === a.best)
  const pr = houseOf(d)
  const age = daysSince(d.createdAt)
  const town = d.address.split(',').slice(1, 2).join('').trim()
  const meta = [town, d.source, age === 0 ? 'today' : `${age}d`, pr.beds != null ? `${pr.beds}/${pr.baths ?? '?'}` : null, pr.yearBuilt].filter(Boolean).join(' · ')
  const room = best && d.asking != null ? best.maxOffer - d.asking : null
  const street = d.address.split(',')[0]
  const pursue = () => { changeDeal(dispatch, d, { type: 'deal/stage', id: d.id, stage: 'analyzing' }, `${street} moved to Analyzing`); go(`deal/${d.id}`) }
  const pass = () => changeDeal(dispatch, d, { type: 'deal/stage', id: d.id, stage: 'killed', reason: '' }, `Declined ${street}`)
  const putBack = () => changeDeal(dispatch, d, { type: 'deal/stage', id: d.id, stage: 'lead' }, `Restored ${street} to leads`)
  return (
    <Swipe as="li" cardClassName={`row rail-${verdictTone(a.verdict)}`} onTap={() => go(`deal/${d.id}`)}
      {...(killed ? { onGo: putBack, goLabel: 'Restore' } : { onGo: pursue, goLabel: 'Advance', onNo: pass, noLabel: 'Decline' })}>
      <div className="row-main">
        <div className="row-title">
          <span>{d.address.split(',')[0]}</span>
          {outside.length > 0 && <span className="tag warn" title={outside.map((c) => c.text).join(', ')}>Outside buy box</span>}
        </div>
        <div className="row-sub">{killed && d.killedReason ? d.killedReason : meta}</div>
      </div>
      <div className="row-side">
        <span className="row-num">{d.asking != null ? usd(d.asking) : 'No price'}</span>
        <span className={`row-sub ${room == null ? '' : room >= 0 ? 'good' : 'bad'}`}>{best ? `${strategyLabel(best.id)} max ${usd(best.maxOffer)}` : 'No max offer'}</span>
      </div>
      <div className="row-actions">
        {killed
          ? <button type="button" className="btn sm" onClick={putBack}>Restore</button>
          : <>
            {!d.lookup && <LookupButton deal={d} small />}
            <button type="button" className="btn sm" onClick={pursue}>Advance</button>
            <button type="button" className="x-btn" title="Decline" aria-label="Decline this lead" onClick={pass}><Icon name="x" size={17} /></button>
          </>}
      </div>
    </Swipe>
  )
}
