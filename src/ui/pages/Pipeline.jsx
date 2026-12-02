// Pipeline: every deal you're chasing or working, by stage. Columns on a computer (drag a card to move it),
// stacked sections on a phone. Owned properties sit underneath with totals and a CSV report, then closed deals.
import React, { useMemo, useState } from 'react'
import { useStore } from '../../state/store.jsx'
import { analyze } from '../../model/analyze.js'
import { STAGE_DEFS, stageLabel, stagesFor, progressOf, isOpen, strategyLabel } from '../../model/schema.js'
import { usd, daysSince } from '../../model/fmt.js'
import { go } from '../nav.js'
import { Icon, Stat, PageHead } from '../components/ui.jsx'
import { verdictTone } from '../components/deal.jsx'
import Swipe from '../components/Swipe.jsx'
import { changeDeal } from '../undo.js'
import { Bars } from '../components/charts.jsx'
import Insights from '../components/Insights.jsx'
import { pipelineInsights } from '../../model/insights.js'
import { isStale } from '../../model/smart.js'
import { portfolioCsv, ownedRows } from '../../model/csv.js'

function download(text, name) {
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })), download: name })
  document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

const COLUMNS = [
  { id: 'analyzing', label: 'Analyzing', stages: ['analyzing'] },
  { id: 'offer', label: 'Offer made', stages: ['offer'] },
  { id: 'contract', label: 'Under contract', stages: ['contract'] },
  { id: 'work', label: 'In progress', stages: ['rehab', 'rented', 'refinanced', 'listed'] },
]
const DONE = ['sold', 'assigned'] // closed and gone; owned properties have their own section

export default function Pipeline() {
  const { state, dispatch } = useStore()
  const [drag, setDrag] = useState(null)
  const [over, setOver] = useState(null)
  const rows = useMemo(() => state.deals.filter((d) => d.stage !== 'lead' && d.stage !== 'killed').map((d) => ({ d, a: analyze(d, state.settings) })), [state.deals, state.settings])
  const open = rows.filter((r) => isOpen(r.d))
  const done = rows.filter((r) => DONE.includes(r.d.stage))
  // Declined after it reached the pipeline (declined leads stay under Leads › Declined)
  const declined = useMemo(() => state.deals.filter((d) => d.stage === 'killed' && d.stageHistory.some((h) => !['lead', 'killed'].includes(h.stage)))
    .sort((x, y) => lastMove(y).localeCompare(lastMove(x))), [state.deals])
  const [showDeclined, setShowDeclined] = useState(false)
  const owned = rows.filter((r) => r.d.stage === 'owned').sort((x, y) => lastMove(y.d).localeCompare(lastMove(x.d)))
  const ownedList = ownedRows(owned).map((r, i) => ({ r, d: owned[i].d }))
  const totals = ownedList.reduce((t, { r }) => ({ value: t.value + (r.value || 0), equity: t.equity + (r.equity || 0), rent: t.rent + (r.rent || 0), cashFlow: t.cashFlow + (r.cashFlow || 0) }), { value: 0, equity: 0, rent: 0, cashFlow: 0 })
  const committed = open.filter((r) => ['contract', 'rehab', 'rented', 'refinanced', 'listed'].includes(r.d.stage))
  const { staleNudge, staleDays } = state.settings.smart
  const stale = staleNudge ? open.filter((r) => isStale(r.d, staleDays)).length : 0
  const ins = useMemo(() => pipelineInsights(state.deals), [state.deals])
  const capital = committed.reduce((sum, { a }) => sum + (strat(a)?.at?.n?.cashIn || 0), 0)

  const drop = (col) => {
    const d = state.deals.find((x) => x.id === drag)
    setDrag(null); setOver(null)
    if (!d) return
    const road = stagesFor(d.strategy)
    const target = col.stages.find((s) => road.includes(s)) || (col.id === 'work' ? null : col.stages[0])
    if (target && target !== d.stage) changeDeal(dispatch, d, { type: 'deal/stage', id: d.id, stage: target }, `${street(d.address)} → ${stageLabel(target)}`)
  }

  return (
    <div className="page wide">
      <PageHead title="Pipeline" />
      <div className="stats">
        <Stat label="Active deals" value={open.length} sub={`${committed.length} under contract or later`} />
        <Stat label="Offer win rate" value={ins.winRate != null ? `${Math.round(ins.winRate * 100)}%` : '—'} sub={ins.won + ins.lost ? `${ins.won} accepted of ${ins.won + ins.lost} decided` : 'No offers decided yet'} />
        <Stat label="Lead to contract" value={ins.daysToContract != null ? `${Math.round(ins.daysToContract)} days` : '—'} sub="Average time" />
        <Stat label="Capital deployed" value={usd(capital, { k: true })} sub={`${owned.length} owned`} />
      </div>
      {staleNudge && stale > 0 && <p className="stale-line"><span className="ai-star">✦</span> {stale} {stale === 1 ? 'deal hasn’t' : 'deals haven’t'} moved in {staleDays}+ days.</p>}
      {ins.funnel[0].count > 0 && (
        <Insights id="pipeline">
          <div className="dash-card">
            <h3>Funnel</h3>
            <Bars name="Deals reaching each stage" max={ins.funnel[0].count} rows={ins.funnel.map((f) => ({ key: f.id, label: f.label, value: f.count, text: f.count, note: f.rate != null ? `${Math.round(f.rate * 100)}%` : '' }))} />
            <p className="dim small">Each percentage is the share of the stage above that made it this far.</p>
          </div>
          <div className="dash-card">
            <h3>Average days in each stage</h3>
            {ins.stageTime.length ? <Bars name="Average days in stage" rows={ins.stageTime.map((t) => ({ key: t.id, label: t.label, value: t.days, text: `${t.days < 10 ? t.days.toFixed(1) : Math.round(t.days)} d`, now: ins.bottleneck?.id === t.id, tip: `${t.n} ${t.n === 1 ? 'deal' : 'deals'}` }))} /> : <p className="dim">No stage moves yet.</p>}
            {ins.bottleneck && <p className="dim small">Slowest step: <b>{ins.bottleneck.label}</b>, {Math.round(ins.bottleneck.days)} days on average.</p>}
          </div>
          <div className="dash-card">
            <h3>Coming up</h3>
            {!ins.closings.length && !ins.offersOut.length && <p className="dim">No closings or open offers.</p>}
            {ins.closings.length > 0 && <><h4>Closings</h4><ul className="dash-list">{ins.closings.slice(0, 4).map((c) => (
              <li key={c.d.id}><button type="button" className="dash-link" onClick={() => go(`deal/${c.d.id}`)}><span>{street(c.d.address)}</span><span className={c.days < 0 ? 'bad-text' : c.days <= 7 ? 'warn-text' : ''}>{c.days < 0 ? `${-c.days} d past` : c.days === 0 ? 'Today' : `in ${c.days} d`}</span></button><span className="dim small">{new Date(c.closeOn + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}{c.price != null ? ` · ${usd(c.price)}` : ''}</span></li>
            ))}</ul></>}
            {ins.offersOut.length > 0 && <><h4>Offers awaiting a reply</h4><ul className="dash-list">{ins.offersOut.slice(0, 4).map((o) => (
              <li key={o.d.id}><button type="button" className="dash-link" onClick={() => go(`deal/${o.d.id}`)}><span>{street(o.d.address)}</span><span>{usd(o.price)}</span></button><span className="dim small">Sent {o.days === 0 ? 'today' : `${o.days} d ago`}</span></li>
            ))}</ul></>}
          </div>
        </Insights>
      )}

      <div className="board">
        {COLUMNS.map((col) => {
          const cards = open.filter((r) => col.stages.includes(r.d.stage)).sort((x, y) => (y.d.flagged - x.d.flagged) || lastMove(x.d).localeCompare(lastMove(y.d)))
          return (
            <section key={col.id} className={`col ${over === col.id ? 'drop' : ''}`}
              onDragOver={(e) => { if (drag) { e.preventDefault(); setOver(col.id) } }} onDragLeave={() => setOver(null)} onDrop={() => drop(col)}>
              <header className="col-h"><h2>{col.label}</h2><span className="group-n">{cards.length}</span></header>
              <div className="col-cards">
                {cards.map(({ d, a }) => <Card key={d.id} d={d} a={a} onDrag={setDrag} />)}
                {!cards.length && <div className="col-empty">Nothing here</div>}
              </div>
            </section>
          )
        })}
      </div>

      {owned.length > 0 && (
        <section className="closed">
          <div className="group-row">
            <h2 className="group-h">Owned properties<span className="group-n">{owned.length}</span></h2>
            <button type="button" className="btn sm" title="Download the owned properties report as a CSV spreadsheet" onClick={() => download(portfolioCsv(owned), `owned-properties-${new Date().toISOString().slice(0, 10)}.csv`)}><Icon name="download" size={16} />Export CSV</button>
          </div>
          <div className="stats owned-stats">
            <Stat label="Current value" value={usd(totals.value, { k: true })} />
            <Stat label="Equity" value={usd(totals.equity, { k: true })} tone="good" />
            <Stat label="Monthly rent" value={usd(totals.rent)} />
            <Stat label="Monthly cash flow" value={usd(totals.cashFlow)} tone={totals.cashFlow >= 0 ? 'good' : ''} />
          </div>
          <ul className="rows">
            {ownedList.map(({ r, d }) => (
              <li key={d.id} className="row rail-good" onClick={() => go(`deal/${d.id}`)}>
                <div className="row-main">
                  <div className="row-title"><span>{street(d.address)}</span><span className="tag">{r.strategy}</span></div>
                  <div className="row-sub">Owned since {r.owned ? new Date(r.owned + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : '—'} · Value {usd(r.value, { k: true })} · Equity {usd(r.equity, { k: true })}</div>
                </div>
                <div className="row-side"><span className="row-num">{r.cashFlow != null ? `${usd(r.cashFlow)}/mo` : '—'}</span><span className="row-sub">{usd(r.rent)}/mo rent</span></div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {done.length > 0 && (
        <section className="closed">
          <h2 className="group-h">Closed<span className="group-n">{done.length}</span></h2>
          <ul className="rows">
            {done.sort((x, y) => lastMove(y.d).localeCompare(lastMove(x.d))).map(({ d, a }) => (
              <li key={d.id} className="row rail-good" onClick={() => go(`deal/${d.id}`)}>
                <div className="row-main">
                  <div className="row-title"><span>{street(d.address)}</span>{d.strategy && <span className="tag">{strategyLabel(d.strategy)}</span>}</div>
                  <div className="row-sub">{stageLabel(d.stage)} · {new Date(lastMove(d)).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}</div>
                </div>
                <div className="row-side"><span className="row-num">{keyLine(d, a)}</span></div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {declined.length > 0 && (
        <section className="group">
          <button type="button" className="disclose" aria-expanded={showDeclined} onClick={() => setShowDeclined(!showDeclined)}><span className={`tri ${showDeclined ? 'open' : ''}`} />Declined<span className="group-n">{declined.length}</span></button>
          {showDeclined && <ul className="rows quiet">{declined.map((d) => {
            const before = [...d.stageHistory].reverse().find((h) => h.stage !== 'killed')?.stage
            return (
              <li key={d.id} className="row rail-bad" onClick={() => go(`deal/${d.id}`)}>
                <div className="row-main">
                  <div className="row-title"><span>{street(d.address)}</span>{d.strategy && <span className="tag">{strategyLabel(d.strategy)}</span>}</div>
                  <div className="row-sub">{[before && `Declined at ${stageLabel(before)}`, d.killedReason].filter(Boolean).join(' · ')}</div>
                </div>
                <div className="row-side"><span className="row-sub">{new Date(lastMove(d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span></div>
              </li>
            )
          })}</ul>}
        </section>
      )}
    </div>
  )
}

const lastMove = (d) => d.stageHistory.at(-1)?.at || d.createdAt
const street = (a) => String(a || 'No address').split(',')[0]
const strat = (a) => a.strategies.find((s) => s.id === a.focus)
// The one number that matters for this deal's strategy, at its price.
function keyLine(d, a) {
  const s = strat(a)
  if (!s?.at) return s?.maxOffer != null ? `Max ${usd(s.maxOffer, { k: true })}` : '—'
  const k = s.at.key
  return k.unit === '/mo' ? `${usd(k.value)}/mo` : `${usd(k.value, { k: true })} ${k.label.toLowerCase()}`
}

// Swipe right moves a deal to its next stage, left back one; on a computer, drag it between columns.
const SHORT = { analyzing: 'Analyze', offer: 'Offer', contract: 'Contract', rehab: 'Rehab', rented: 'Rented', refinanced: 'Refi', listed: 'Listed', owned: 'Owned', sold: 'Sold', assigned: 'Assigned' }
function Card({ d, a, onDrag }) {
  const { state, dispatch } = useStore()
  const { staleNudge, staleDays } = state.settings.smart
  const stale = staleNudge && isStale(d, staleDays)
  const days = daysSince(lastMove(d))
  const city = String(d.address).split(',').slice(1, 2).join('').trim()
  const road = stagesFor(d.strategy), i = road.indexOf(d.stage)
  const next = i >= 0 && i < road.length - 1 ? road[i + 1] : null
  const prev = i > 1 ? road[i - 1] : null // never back to Lead from here
  const open = () => go(`deal/${d.id}`)
  return (
    <Swipe touchOnly cardClassName="card" onTap={open}
      cardProps={{ role: 'button', tabIndex: 0, draggable: true, onKeyDown: (e) => { if (e.key === 'Enter') open() },
        onDragStart: (e) => { e.dataTransfer.effectAllowed = 'move'; onDrag(d.id) }, onDragEnd: () => onDrag(null) }}
      onGo={next ? () => changeDeal(dispatch, d, { type: 'deal/stage', id: d.id, stage: next }, `${street(d.address)} → ${stageLabel(next)}`) : undefined} goLabel={next ? SHORT[next] : ''}
      onNo={prev ? () => changeDeal(dispatch, d, { type: 'deal/stage', id: d.id, stage: prev }, `${street(d.address)} back to ${stageLabel(prev)}`) : undefined} noLabel={prev ? SHORT[prev] : ''}>
      <div className="card-top">
        <span className={`dot ${verdictTone(a.verdict)}`} title={a.summary} />
        <span className="card-addr">{street(d.address)}</span>
        {d.flagged && <Icon name="pin" size={14} className="flag-on" />}
      </div>
      <div className="card-sub">{[city, STAGE_DEFS[d.stage].phase === 'Executing' ? stageLabel(d.stage) : null].filter(Boolean).join(' · ')}</div>
      <div className="card-row">
        {d.strategy ? <span className="tag">{strategyLabel(d.strategy)}</span> : <span className="row-sub nowrap" title="No strategy selected yet; showing the best one">{a.best ? `Best: ${strategyLabel(a.best)}` : 'No strategy yet'}</span>}
        <span className="card-key">{keyLine(d, a)}</span>
      </div>
      <div className="card-foot">
        <span className="progress"><i style={{ width: `${Math.round(progressOf(d) * 100)}%` }} /></span>
        <span className={`days ${stale ? 'stale' : ''}`} title={stale ? `No stage change in ${days} days` : undefined}>{stale && <span className="ai-star">✦ </span>}{days === 0 ? 'today' : `${days}d`}</span>
      </div>
    </Swipe>
  )
}
