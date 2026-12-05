// One deal, start to finish: the read (verdict and max offer for all four strategies), the numbers behind it, the
// lookup, ✦ Read this deal, and — once it's yours — what actually happened against what you projected.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import StageFlow from '../components/StageFlow.jsx'
import DealReport from '../components/DealReport.jsx'
import FinancingSheet, { FinancingDialog } from '../components/FinancingSheet.jsx'
import { reportData } from '../../model/report.js'
import { taxEstimate, insuranceEstimate, INS_SOURCE } from '../../model/estimators.js'
import { buildScope } from '../../model/rehab.js'
import { photoUrl } from '../../storage/api.js'
import { useStore, useSync } from '../../state/store.jsx'
import { SOURCES, STAGE_DEFS, stagesFor, stageLabel, DEAL_INPUTS, ASSUMPTIONS, actualsFor, strategyLabel, LINKS, DEFAULTS, houseOf } from '../../model/schema.js'
import { dealCsv, csvName } from '../../model/csv.js'
import { REHAB_LEVELS, rehabEstimate, offerDraft, offerRequest, LINK_URL, needsPlace, isStale } from '../../model/smart.js'
import { usd, shortDate } from '../../model/fmt.js'
import { analyze, buyBoxChecks, strategyVerdict } from '../../model/analyze.js'
import { readDealRequest, parseRead } from '../../model/ai.js'
import { askAI, getPlaces, streetViewUrl } from '../../storage/api.js'
import { go, back } from '../nav.js'
import { changeDeal } from '../undo.js'
import { Icon, NumField, TextField, Select, Panel, Chip, ConfirmButton, Tip, Dialog, Menu } from '../components/ui.jsx'
import { useAnalysis, VerdictChip, LookupButton } from '../components/deal.jsx'
import RehabScope from '../components/RehabScope.jsx'

export default function Deal({ id }) {
  const { state, dispatch } = useStore()
  const deal = state.deals.find((d) => d.id === id)
  const a = useAnalysis(deal)
  const [printing, setPrinting] = useState(false)
  // Notes go at the bottom of whichever column is shorter and stretch to fill it, so the two columns end level.
  const colsRef = useRef(null)
  const [notesSide, setNotesSide] = useState('left')
  useLayoutEffect(() => {
    const el = colsRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const h = [...el.children].map((col) => [...col.children].filter((c) => !c.classList.contains('notes-panel')).reduce((t, c) => t + c.getBoundingClientRect().height + 16, 0))
      if (h.length === 2) setNotesSide((side) => (Math.abs(h[0] - h[1]) < 24 ? side : h[0] <= h[1] ? 'left' : 'right'))
    }
    const ro = new ResizeObserver(measure)
    for (const col of el.children) for (const c of col.children) if (!c.classList.contains('notes-panel')) ro.observe(c)
    measure()
    return () => ro.disconnect()
  })
  const [picking, setPicking] = useState(false)
  const [fin, setFin] = useState(null) // null · 'pick' · 'dialog' · { requests }
  const sync = useSync()
  if (!deal) return <div className="page"><div className="empty"><p>Deal not found.</p><button type="button" className="btn" onClick={() => go('deals')}>Go to the pipeline</button></div></div>
  const notes = <Panel title="Notes" className="notes-panel"><TextField multiline rows={5} value={deal.notes} onChange={(v) => upd({ notes: v })} placeholder="Walkthrough notes, seller details, anything worth keeping" /></Panel>
  const box = buyBoxChecks(deal, a.p, state.settings.buyBox)
  const upd = (patch) => dispatch({ type: 'deal/update', id, patch })
  const roadIndex = stagesFor(deal.strategy).indexOf(deal.stage)
  const owned = roadIndex >= stagesFor(null).indexOf('contract') || STAGE_DEFS[deal.stage].done
  const early = ['lead', 'analyzing', 'offer', 'killed'].includes(deal.stage) // the strategy can still change freely
  const chosen = a.strategies.find((s) => s.id === deal.strategy) || null
  const focusVerdict = chosen ? strategyVerdict(chosen, a.p.purchase) : a.verdict
  // The report's pictures: a Street View photo of the house and a location map, which needs the coordinates. If they
  // aren't known yet, look them up first (a few seconds at most), then open the report.
  const hosted = sync.mode === 'live' || sync.mode === 'offline'
  const savedPlace = deal.place?.for === deal.address ? deal.place : null
  const coords = { lat: savedPlace?.lat ?? deal.lookup?.property?.lat ?? null, lng: savedPlace?.lng ?? deal.lookup?.property?.lng ?? null }
  const openReport = async () => {
    if (hosted && deal.address && !Number.isFinite(coords.lat) && !savedPlace?.checked) {
      try {
        const r = await Promise.race([getPlaces(deal.address), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 5000))])
        upd({ place: { lat: r.lat, lng: r.lng, redfin: null, realtor: r.realtor, for: deal.address, checked: true } })
      } catch {}
    }
    setPrinting(true)
  }

  return (
    <div className="page deal">
      <div className="deal-top">
        <button type="button" className="btn ghost sm" onClick={() => back(deal.stage === 'lead' ? 'leads' : 'deals')}><Icon name="back" size={18} />Back</button>
        <div className="deal-top-acts">
          <Menu label="Download" icon="download" items={[
            { id: 'report', label: 'Deal report', icon: 'file', hint: 'One page on the chosen strategy, for investors', onSelect: () => (deal.strategy ? openReport() : setPicking(true)) },
            ...(deal.strategy !== 'wholesale' ? [{ id: 'fin', label: 'Financing request', icon: 'file', hint: 'For a lender or investor to quote a loan', onSelect: () => setFin(deal.strategy ? 'dialog' : 'pick') }] : []),
            { id: 'csv', label: 'Export CSV', icon: 'download', hint: 'The full analysis, all four strategies', onSelect: () => {
              const blob = new Blob([dealCsv(deal, a, state.settings)], { type: 'text/csv;charset=utf-8' })
              const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: csvName(deal) })
              document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(link.href), 1000)
            } },
          ]} />
          <button type="button" className={`btn ghost sm icon-only flag ${deal.flagged ? 'on' : ''}`} aria-pressed={deal.flagged} title={deal.flagged ? 'Pinned' : 'Pin'} aria-label={deal.flagged ? 'Unpin' : 'Pin'} onClick={() => upd({ flagged: !deal.flagged })}><Icon name="pin" size={19} /></button>
          <ConfirmButton confirm="Delete" title="Delete this deal?" message={deal.address || 'This deal'} label="Delete deal" className="sm icon-only" onConfirm={() => { changeDeal(dispatch, deal, { type: 'deal/remove', id }, `Deleted ${String(deal.address || 'deal').split(',')[0]}`); back('deals') }}><Icon name="trash" size={19} /></ConfirmButton>
        </div>
      </div>

      <header className="deal-head">
        <TitleInput value={deal.address} onChange={(v) => upd({ address: v })} />
        <div className="deal-head-row">
          <Select className="inline" value={deal.source} onChange={(v) => upd({ source: v })} options={[{ value: '', label: 'Source', menuLabel: 'None' }, ...SOURCES.map((s) => ({ value: s, label: s }))]} />
        </div>
        <QuickLinks deal={deal} links={state.settings.links} stale={state.settings.smart.staleNudge && isStale(deal, state.settings.smart.staleDays)} onDrive={(v) => upd({ driveUrl: v })} onPlace={(place) => upd({ place })} hosted={sync.mode === 'live' || sync.mode === 'offline'} />
      </header>

      <StageFlow deal={deal} a={a} dispatch={dispatch} />

      <Analysis deal={deal} a={a} chosen={chosen} verdict={focusVerdict} box={box} early={early} onStrategy={(id) => upd({ strategy: id })} />

      <div className="deal-cols" ref={colsRef}>
        <div className="deal-col">
          <Numbers deal={deal} a={a} dispatch={dispatch} />
          {deal.stage !== 'killed' && <RehabScope deal={deal} a={a} />}
          {owned && deal.strategy && <Actuals deal={deal} dispatch={dispatch} />}
          {notesSide === 'left' && notes}
        </div>
        <div className="deal-col">
          <AiRead deal={deal} a={a} upd={upd} auto={state.settings.smart.autoRead && deal.stage !== 'lead' && deal.stage !== 'killed'} />
          {deal.stage !== 'killed' && !STAGE_DEFS[deal.stage].done && <OfferDraft deal={deal} a={a} />}
          <Lookup deal={deal} />
          <Panel title="History">
            <ol className="history">{[...deal.stageHistory].reverse().map((h, i) => <li key={i}><span>{stageLabel(h.stage)}</span><span className="dim">{shortDate(h.at)}</span></li>)}</ol>
          </Panel>
          {notesSide === 'right' && notes}
        </div>
      </div>
      {fin === 'pick' && <ReportStrategy a={a} financing onClose={() => setFin(null)} onPick={(id) => { upd({ strategy: id }); setFin('dialog') }} />}
      {fin === 'dialog' && <FinancingDialog deal={deal} a={a} strategy={deal.strategy} contact={state.settings.contact} onClose={() => setFin((f) => (f === 'dialog' ? null : f))} onPrint={(requests) => setFin({ requests })} />}
      {fin?.requests && <FinancingSheet deal={deal} a={a} strategy={deal.strategy} requests={fin.requests} contact={state.settings.contact} onDone={() => setFin(null)}
        scope={buildScope({ photos: deal.photos, picks: deal.scope, house: houseOf(deal), costs: state.settings.rehabCosts, contingencyPct: a.p.rehabContingency ?? DEFAULTS.rehabContingency })} />}
      {picking && <ReportStrategy a={a} onClose={() => setPicking(false)} onPick={(id) => { upd({ strategy: id }); openReport() }} />}
      {printing && <DealReport onDone={() => setPrinting(false)} data={reportData(deal, a, { scope: buildScope({ photos: deal.photos, picks: deal.scope, house: houseOf(deal), costs: state.settings.rehabCosts, contingencyPct: a.p.rehabContingency ?? DEFAULTS.rehabContingency }) })}
        streetView={hosted && deal.address ? streetViewUrl(deal.address, coords.lat, coords.lng) : null} coords={coords}
        photos={hosted ? [...deal.photos].sort((x, y) => (y.tags?.room === 'exterior') - (x.tags?.room === 'exterior')).slice(0, 3).map((p) => photoUrl(deal.id, p.id)) : []} />}
    </div>
  )
}


// Tax and insurance estimators (like DealDesk's), for Kansas: the county bill, the tax at the price and after rehab
// from the mill levy, and insurance from dwelling coverage. "Use" puts the figure in the deal. src/model/estimators.js
function TaxInsurance({ deal, a, dispatch }) {
  const [mills, setMills] = useState(null)
  const [coverage, setCoverage] = useState(null)
  const set = (key, v) => changeDeal(dispatch, deal, { type: 'deal/input', id: deal.id, key, value: v }, `${key === 'taxesMonthly' ? 'Property taxes' : 'Insurance'} set to ${usd(v)}/mo`)
  const tax = taxEstimate({ property: deal.lookup?.property || {}, purchase: a.p.purchase, arv: a.p.arv, mills, defaultRatePct: a.p.taxRatePct })
  const cov = coverage ?? a.p.arv ?? null
  const ins = insuranceEstimate({ coverage: cov, base: a.p.insBaseYr, per1k: a.p.insPer1k })
  const using = (key, v) => deal.inputs[key] === v
  return (
    <details className="fold est">
      <summary>Estimate taxes and insurance</summary>
      <div className="est-grid">
        <section>
          <h4>Property tax</h4>
          <div className="field-grid est-fields">
            <NumField label="Mill levy" unit="mills" value={mills} onChange={setMills} placeholder={tax.county.mills ? String(Math.round(tax.county.mills)) : ''}
              tip="On the county tax bill or the county treasurer’s site. Kansas: appraised value × 11.5% × mills ÷ 1,000." />
          </div>
          <p className="dim small">Rate {tax.ratePct.toFixed(2)}% of market value a year, from {tax.rateFrom}.</p>
          <ul className="est-rows">
            {tax.rows.map((r) => (
              <li key={r.id}>
                <span className="est-t"><b>{r.label}</b><span className="dim small">{r.sub}</span></span>
                <span className="est-v">{usd(r.monthly)}/mo</span>
                {using('taxesMonthly', r.monthly) ? <span className="chip good">In use</span> : <button type="button" className="btn sm" onClick={() => set('taxesMonthly', r.monthly)}>Use</button>}
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h4>Insurance</h4>
          <div className="field-grid est-fields">
            <NumField label="Dwelling coverage" unit="$" value={coverage} onChange={setCoverage} placeholder={cov != null ? usd(cov).replace('$', '') : ''}
              tip="What it would cost to rebuild, not the land. Blank uses the after-repair value. An agent can run a replacement-cost estimate." />
          </div>
          {ins ? (
            <ul className="est-rows">
              <li>
                <span className="est-t"><b>Kansas average for this coverage</b><span className="dim small">{usd(ins.yearly)} a year. A landlord (DP-3) policy prices differently: get a quote before you commit.</span></span>
                <span className="est-v">{usd(ins.monthly)}/mo</span>
                {using('insuranceMonthly', ins.monthly) ? <span className="chip good">In use</span> : <button type="button" className="btn sm" onClick={() => set('insuranceMonthly', ins.monthly)}>Use</button>}
              </li>
            </ul>
          ) : <p className="dim small">Needs an after-repair value or a coverage amount.</p>}
          <p className="dim small est-src">{INS_SOURCE}</p>
        </section>
      </div>
    </details>
  )
}

// The address, edited in place: a text box that grows with the text (never a scrollbar) and keeps to one paragraph.
function TitleInput({ value, onChange }) {
  const ref = useRef(null)
  const fit = () => { const el = ref.current; if (el) { el.style.height = '0px'; el.style.height = `${el.scrollHeight}px` } }
  useLayoutEffect(fit, [value])
  useEffect(() => { window.addEventListener('resize', fit); return () => window.removeEventListener('resize', fit) }, [])
  return <textarea ref={ref} className="title-input" rows={1} value={value} placeholder="Address" aria-label="Address" spellCheck={false}
    onChange={(e) => onChange(e.target.value.replace(/\n/g, ' '))} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }} />
}

// Everything the engine says about the deal, in one card: pick the strategy along the top (or all four), the
// verdict and the two numbers that matter, the warnings, the strategy's max offer, targets and every number, and
// what happens if things go worse.
function Analysis({ deal, a, chosen, verdict, box, early, onStrategy }) {
  const focus = chosen || null
  const stressFor = chosen ? chosen.id : a.focus
  const stress = stressFor === a.focus ? a.stress : []
  const brrrr = stressFor === 'brrrr'
  const showLeft = brrrr && stress.some((t) => t.n?.cashLeft > 0.5)
  return (
    <section className={`analysis v-${verdict}`}>
      <div className="an-top">
        {early || !chosen
          ? <div className="focus-switch" role="radiogroup" aria-label="Strategy">
            <button type="button" role="radio" aria-checked={!chosen} className={!chosen ? 'on' : ''} onClick={() => chosen && onStrategy(null)} disabled={!early && !!chosen}>
              <span>All four</span><small>Compare</small>
            </button>
            {a.strategies.map((x) => (
              <button key={x.id} type="button" role="radio" aria-checked={chosen?.id === x.id} className={chosen?.id === x.id ? 'on' : ''} onClick={() => chosen?.id !== x.id && onStrategy(x.id)}>
                <span>{x.label}{a.best === x.id && <i className="best-dot" title="Highest max offer" />}</span>
                <small>{x.ready ? (x.maxOffer != null ? usd(x.maxOffer, { k: true }) : 'None') : '—'}</small>
              </button>
            ))}
          </div>
          : <h3 className="focus-name">Analysis · {chosen.label}</h3>}
      </div>

      <div className="an-verdict">
        <div className="vb-main">
          <div className="vb-h"><VerdictChip verdict={verdict} />{chosen && <span className="vb-strat">{chosen.label}</span>}</div>
          <p>{chosen ? (chosen.at ? chosen.at.headline : `Needs ${chosen.missing.join(' and ')} to run as ${chosen.label}.`) : a.summary}</p>
        </div>
        <div className="vb-nums">
          <div><span className="k">{a.from.purchase === 'asking' ? 'Asking' : 'Price'}</span><span className="v">{usd(a.p.purchase)}</span></div>
          <div><span className="k">{chosen ? 'Max offer' : 'Best max offer'}</span><span className="v copper">{chosen ? (chosen.maxOffer != null ? usd(chosen.maxOffer) : 'None') : a.best ? usd(a.strategies.find((s) => s.id === a.best).maxOffer) : '—'}</span></div>
        </div>
      </div>

      {(box.length > 0 || a.warnings.length > 0) && (
        <div className="an-flags">
          {box.length > 0 && <div className="box-checks">{box.map((c) => <Chip key={c.text} tone={c.ok ? 'good' : 'warn'}>{c.text}</Chip>)}</div>}
          {a.warnings.map((w) => <p key={w} className="an-warn"><Icon name="alert" size={15} />{w}</p>)}
        </div>
      )}

      {focus
        ? (!focus.ready
          ? <p className="dim">Add {focus.missing.join(' and ')} under Numbers to run it as {focus.label}.</p>
          : <div className="focus-body">
            <div className="focus-left">
              <div className="strat-offer">
                <span className="k">Against your targets</span>
                {focus.room != null && <span className={`room ${focus.room >= 0 ? 'good' : 'bad'}`}>Max offer is {focus.room >= 0 ? `${usd(focus.room)} under the price` : `${usd(-focus.room)} over the price`}</span>}
                {focus.maxOffer == null && focus.blocker && <span className="room bad">No price meets: {focus.blocker}</span>}
              </div>
              {focus.at && <ul className="checks">{focus.at.checks.map((c) => <li key={c.label} className={c.ok ? 'ok' : 'no'}><Icon name={c.ok ? 'check' : 'x'} size={14} /><span>{c.text}</span></li>)}</ul>}
            </div>
            {focus.at && <dl className="metrics focus-metrics">{focus.at.metrics.map(([k, v]) => <React.Fragment key={k}><dt>{k}</dt><dd>{v}</dd></React.Fragment>)}</dl>}
          </div>)
        : <div className="strategies">
          {a.strategies.map((s) => <StrategyCard key={s.id} s={s} best={a.best === s.id} chosen={false} price={a.p.purchase} onChoose={() => onStrategy(s.id)} />)}
        </div>}

      {stress.length > 0 && (
        <div className="an-stress">
          <h4>If things go worse{!chosen ? ` · ${strategyLabel(stressFor)}` : ''}<Tip text="One thing going wrong at a time, then all at once. Holds: still meets your targets." /></h4>
          <table className="table">
            {brrrr && <thead><tr><th /><th className="num">Cash flow</th>{showLeft && <th className="num">Cash left in</th>}<th /></tr></thead>}
            <tbody>{stress.map((t) => (
              <tr key={t.label} className={t.label.startsWith('All') ? 'total' : ''}>
                <td>{t.label}</td>
                <td className="num">{brrrr ? `${usd(t.n.cashFlow)}/mo` : t.text}</td>
                {showLeft && <td className="num">{t.n.cashLeft > 0.5 ? usd(t.n.cashLeft) : '—'}</td>}
                <td className="num"><Chip tone={t.pass ? 'good' : 'bad'}>{t.pass ? 'Holds' : 'Misses'}</Chip></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </section>
  )
}

// No strategy selected yet: the report is about one, so pick it first (it becomes the deal's strategy).
function ReportStrategy({ a, onClose, onPick, financing }) {
  const choices = a.strategies.filter((s) => !financing || s.id !== 'wholesale')
  const [id, setId] = useState(choices.find((s) => s.id === a.best)?.id || choices[0].id)
  return (
    <Dialog title={financing ? 'Which strategy is the financing for?' : 'Which strategy is the report for?'} confirm="Continue" onClose={onClose} onConfirm={() => onPick(id)}>
      <p className="dim">{financing ? 'The loan you ask for depends on the plan.' : 'The report covers one strategy, the way you’d present it.'} This also selects it on the deal.</p>
      <Select label="Strategy" value={id} onChange={setId} options={choices.map((s) => ({ value: s.id, label: `${s.label}${s.ready && s.maxOffer != null ? ` · max offer ${usd(s.maxOffer)}` : s.ready ? '' : ' · needs numbers'}` }))} />
    </Dialog>
  )
}

function StrategyCard({ s, best, chosen, price, onChoose }) {
  const [open, setOpen] = useState(false)
  if (!s.ready) return (
    <div className="strat off">
      <div className="strat-h"><h3>{s.label}</h3></div>
      <p className="dim">Needs {s.missing.join(' and ')}.</p>
    </div>
  )
  return (
    <div className={`strat ${best ? 'best' : ''} ${chosen ? 'chosen' : ''}`}>
      <div className="strat-h">
        <h3>{s.label}</h3>
        {best && <span className="best-tag">Best</span>}
      </div>
      <div className="strat-offer">
        <span className="k">Max offer</span>
        <span className="v">{s.maxOffer != null ? usd(s.maxOffer) : 'None'}</span>
        {s.room != null && <span className={`room ${s.room >= 0 ? 'good' : 'bad'}`}>{s.room >= 0 ? `${usd(s.room)} under` : `${usd(-s.room)} over`}</span>}
      </div>
      {s.at && <ul className="checks">{s.at.checks.map((c) => <li key={c.label} className={c.ok ? 'ok' : 'no'}><Icon name={c.ok ? 'check' : 'x'} size={14} /><span>{c.text}</span></li>)}</ul>}
      <div className="strat-acts">
        <button type="button" className="btn sm" title={`Analyze this deal as ${s.label}`} onClick={onChoose}>Analyze</button>
        {s.at && <button type="button" className="btn ghost sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide details' : 'Details'}</button>}
      </div>
      {open && s.at && <p className="strat-line">{s.at.headline}</p>}
      {open && s.at && <dl className="metrics">{s.at.metrics.map(([k, v]) => <React.Fragment key={k}><dt>{k}</dt><dd>{v}</dd></React.Fragment>)}</dl>}
    </div>
  )
}

function Numbers({ deal, a, dispatch }) {
  const set = (key) => (value) => dispatch({ type: 'deal/input', id: deal.id, key, value })
  const overrides = ASSUMPTIONS.filter((x) => deal.inputs[x.key] != null)
  const fmtVal = (v, unit) => (v == null ? '' : unit?.startsWith('$') ? usd(v).replace('$', '') : String(Number(v.toFixed(2))))
  const groups = [...new Set(ASSUMPTIONS.map((x) => x.group))]
  return (
    <Panel title="Numbers" tip="Blank boxes use the grey value: asking price, lookup, or your defaults.">
      <div className="field-grid">
        <NumField label="Asking" unit="$" value={deal.asking} onChange={(v) => dispatch({ type: 'deal/update', id: deal.id, patch: { asking: v } })} />
        {DEAL_INPUTS.map((f) => (
          <NumField key={f.key} label={f.label} unit={f.unit} tip={f.tip} value={deal.inputs[f.key] ?? null} onChange={set(f.key)}
            placeholder={deal.inputs[f.key] == null ? fmtVal(a.p[f.key], f.unit) : undefined}
            hint={a.from[f.key] === 'actual' && deal.inputs[f.key] != null ? `Actual: ${usd(a.p[f.key])}` : null} />
        ))}
      </div>
      <RehabEstimate deal={deal} dispatch={dispatch} />
      <TaxInsurance deal={deal} a={a} dispatch={dispatch} />
      <details className="fold">
        <summary>Assumptions{overrides.length ? <span className="count">{overrides.length} changed</span> : null}</summary>
        {groups.map((g) => (
          <div key={g} className="fold-group">
            <h4>{g}</h4>
            <div className="field-grid">
              {ASSUMPTIONS.filter((x) => x.group === g).map((x) => (
                <NumField key={x.key} label={x.label} unit={x.unit} tip={x.tip} value={deal.inputs[x.key] ?? null} onChange={set(x.key)} changed={deal.inputs[x.key] != null}
                  placeholder={deal.inputs[x.key] == null ? fmtVal(a.p[x.key], x.unit) : undefined} />
              ))}
            </div>
          </div>
        ))}
        {overrides.length > 0 && <button type="button" className="btn ghost sm" onClick={() => dispatch({ type: 'deal/clearInputs', id: deal.id, keys: overrides.map((x) => x.key) })}>Reset</button>}
      </details>
    </Panel>
  )
}

// ✦ Estimate rehab from the size and age of the house, at your $/sq ft for each level.
function RehabEstimate({ deal, dispatch }) {
  const { state } = useStore()
  const house = houseOf(deal)
  const a = { ...DEFAULTS, ...state.settings.assumptions }
  const [picked, setPicked] = useState(null)
  if (!house.sqft) return <p className="rehab-est dim small"><span className="ai-star">✦</span> The rehab estimator needs square footage. Run a property lookup.</p>
  const pick = (lvl) => { const e = rehabEstimate(house, lvl, a); setPicked({ lvl, ...e }); dispatch({ type: 'deal/input', id: deal.id, key: 'rehab', value: e.amount }) }
  return (
    <div className="rehab-est">
      <span className="small"><span className="ai-star">✦</span> Rehab estimator</span>
      <div className="seg-mini" role="group" aria-label="Rehab level">
        {REHAB_LEVELS.map(([v, l]) => <button key={v} type="button" className={picked?.lvl === v || (!picked && house.condition === v) ? 'on' : ''} onClick={() => pick(v)} title={usd(rehabEstimate(house, v, a).amount)}>{l}</button>)}
      </div>
      {picked && <span className="dim small">{usd(picked.amount)} · {picked.basis}</span>}
    </div>
  )
}

function Actuals({ deal, dispatch }) {
  const { state } = useStore()
  const a = useMemo(() => analyze({ ...deal, actuals: {} }, state.settings), [deal, state.settings]) // the projection, before reality
  const s = a.strategies.find((x) => x.id === deal.strategy)
  const est = { purchase: a.p.purchase, rehab: a.p.rehab, rent: a.p.rent, arv: a.p.arv, salePrice: a.p.arv, assignFee: s?.at?.n?.fee ?? null }
  return (
    <Panel title="Actuals" tip="Fill these in as they happen. They replace the estimates.">
      <div className="field-grid">
        {actualsFor(deal.strategy).map((x) => {
          const act = deal.actuals[x.key], e = est[x.key]
          const diff = act != null && e != null ? act - e : null
          const goodIfHigher = ['rent', 'arv', 'salePrice', 'assignFee'].includes(x.key)
          return <NumField key={x.key} label={x.label} unit={x.key === 'rent' ? '$/mo' : '$'} value={act ?? null} onChange={(v) => dispatch({ type: 'deal/input', bag: 'actuals', id: deal.id, key: x.key, value: v })}
            placeholder={e != null ? `est. ${usd(e).replace('$', '')}` : ''}
            hint={diff == null ? null : <span className={(diff >= 0) === goodIfHigher || diff === 0 ? 'good' : 'bad'}>{diff === 0 ? 'On estimate' : `${diff > 0 ? '+' : '−'}${usd(Math.abs(diff))} vs estimate`}</span>} />
        })}
      </div>
    </Panel>
  )
}

// ✦ The address on the sites you use, and a nudge when the deal has sat still.
function QuickLinks({ deal, links, stale, onDrive, onPlace, hosted }) {
  const on = LINKS.filter(([k]) => links[k])
  // What's known about where the property is: a lookup's coordinates, or what the Worker found for this address.
  const saved = deal.place?.for === deal.address ? deal.place : null
  const lp = deal.lookup?.property
  const place = { lat: saved?.lat ?? lp?.lat ?? null, lng: saved?.lng ?? lp?.lng ?? null, redfin: saved?.redfin ?? null, realtor: saved?.realtor ?? null }
  // Realtor.com and Street View need the place found first: open the tab now (so it isn't blocked), then send it there.
  const open = (k) => async (e) => {
    if (!hosted || saved?.checked || !needsPlace(k, place)) return // already looked for this address: use what's known
    e.preventDefault()
    const w = window.open('about:blank', '_blank')
    if (w) w.opener = null // the opened site gets no handle back to this page
    let found = place
    try {
      const r = await getPlaces(deal.address)
      found = { lat: place.lat ?? r.lat, lng: place.lng ?? r.lng, redfin: null, realtor: r.realtor }
      onPlace({ ...found, for: deal.address, checked: true })
    } catch {}
    const url = LINK_URL[k](deal.address, found)
    if (w) w.location.href = url; else window.open(url, '_blank')
  }
  const [editing, setEditing] = useState(false)
  return (
    <div className="quick-links">
      {stale && <span className="tag warn"><span className="ai-star">✦</span> No stage change in {Math.floor((Date.now() - Date.parse(deal.stageHistory.at(-1).at)) / 864e5)} days</span>}
      {deal.driveUrl
        ? <span className="qlink-pair">
          <a className="qlink drive" href={deal.driveUrl} target="_blank" rel="noreferrer"><Icon name="folder" size={14} />Drive folder<Icon name="external" size={13} /></a>
          <button type="button" className="qlink-edit" title="Change the Drive folder link" aria-label="Change the Drive folder link" onClick={() => setEditing(true)}><Icon name="edit" size={13} /></button>
        </span>
        : <button type="button" className="qlink add" onClick={() => setEditing(true)}><Icon name="plus" size={13} />Drive folder</button>}
      {deal.address && on.map(([k, l]) => <a key={k} className="qlink" href={LINK_URL[k](deal.address, place)} onClick={open(k)} target="_blank" rel="noreferrer">{l}<Icon name="external" size={13} /></a>)}
      {editing && <DriveDialog value={deal.driveUrl} onClose={() => setEditing(false)} onSave={onDrive} />}
    </div>
  )
}

// Paste the link to this property's folder (Google Drive, or any https link: Dropbox, OneDrive, SharePoint).
function DriveDialog({ value, onClose, onSave }) {
  const [v, setV] = useState(value || '')
  const t = v.trim()
  const ok = !t || /^https:\/\/\S+$/i.test(t)
  return (
    <Dialog title="Drive folder" confirm={t ? 'Save' : value ? 'Remove link' : 'Save'} onClose={onClose} onConfirm={() => ok && onSave(t)}>
      <p className="dim">Paste the link to this property’s folder. In Google Drive: open the folder, then Share › Copy link (or copy the address bar).</p>
      <TextField label="Folder link" value={v} onChange={setV} placeholder="https://drive.google.com/drive/folders/…" />
      {!ok && <p className="note bad">Paste a full link starting with https://</p>}
      {value && t && <button type="button" className="linkish danger-text" onClick={() => { onSave(''); onClose() }}>Remove the link</button>}
    </Dialog>
  )
}

// ✦ Draft the offer: a plain email at the max offer, polished by AI when it's there. Copy it into your mail.
function OfferDraft({ deal, a }) {
  const sync = useSync()
  const hosted = sync.mode === 'live' || sync.mode === 'offline'
  const [text, setText] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const base = offerDraft(deal, a)
  if (!base) return null
  const draft = async () => {
    setText(base); setMsg(null)
    if (!hosted) return
    setBusy(true)
    try { const r = await askAI(offerRequest(deal, a, base)); if (/^\s*Subject:/i.test(r.text)) setText(r.text.trim()) } catch { setMsg('AI unavailable, here’s the plain draft.') } finally { setBusy(false) }
  }
  const copy = async () => { try { await navigator.clipboard.writeText(text); setMsg('Copied.') } catch { setMsg('Select the text and copy it.') } }
  return (
    <Panel className="ai" title={<><span className="ai-star">✦</span> Offer letter</>} tip="An offer email at the max offer for the selected strategy, or the best strategy if none is selected."
      action={<button type="button" className="btn sm" disabled={busy} onClick={draft}>{busy ? 'Generating…' : text ? 'Regenerate' : 'Generate'}</button>}>
      {text == null
        ? <p className="dim">At {usd(a.strategies.find((x) => x.id === (deal.strategy || a.best)).maxOffer)}, the {strategyLabel(deal.strategy || a.best)} max offer.</p>
        : <>
          <TextField multiline rows={10} value={text} onChange={setText} ariaLabel="Offer email" />
          <div className="btn-row"><button type="button" className="btn primary sm" onClick={copy}>Copy</button>{msg && <span className="note quiet">{msg}</span>}</div>
        </>}
    </Panel>
  )
}

function AiRead({ deal, a, upd, auto }) {
  const sync = useSync()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const run = async () => {
    setBusy(true); setErr(null)
    try {
      const r = await askAI(readDealRequest(deal, a))
      upd({ ai: { text: r.text, at: new Date().toISOString(), model: r.model, sections: parseRead(r.text) } })
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const s = deal.ai?.sections
  const canRun = a.strategies.some((x) => x.ready)
  // ✦ Read deals you pursue: once, the first time a pursued deal with numbers is opened without a read.
  const tried = useRef(false)
  useEffect(() => { if (auto && canRun && !s && !busy && !tried.current && sync.mode === 'live') { tried.current = true; run() } }, [auto, canRun, sync.mode])
  return (
    <Panel className="ai" title={<><span className="ai-star">✦</span> Deal review</>} tip="An AI second opinion: risks, due diligence and next steps. The figures come from the analysis engine, not the AI."
      action={<button type="button" className="btn sm" disabled={busy || !canRun || sync.mode === 'local'} onClick={run}>{busy ? 'Reviewing…' : s ? 'Rerun review' : 'Run review'}</button>}>
      {!s && !err && <p className="dim">{sync.mode === 'local' ? 'Available in the deployed app.' : canRun ? 'Risks, due diligence and next steps.' : 'Needs an ARV and rent.'}</p>}
      {err && <p className="note bad">{err}</p>}
      {s && (
        <div className="ai-out">
          {s.take && <p className="ai-take">{s.take}</p>}
          {s.risks.length > 0 && <><h4>Risks</h4><ul>{s.risks.map((x) => <li key={x}>{x}</li>)}</ul></>}
          {s.verify.length > 0 && <><h4>Due diligence</h4><ul>{s.verify.map((x) => <li key={x}>{x}</li>)}</ul></>}
          {s.next && <><h4>Next step</h4><p>{s.next}</p></>}
          <p className="dim small">{shortDate(deal.ai.at)}</p>
        </div>
      )}
    </Panel>
  )
}

function Range({ low, est, high, unit = '' }) {
  if (!est) return <span className="dim">—</span>
  const span = high - low, at = span > 0 ? ((est - low) / span) * 100 : 50
  return (
    <div className="range">
      <div className="range-v">{usd(est)}{unit}</div>
      {low && high ? <><div className="range-bar"><i style={{ left: `${Math.max(0, Math.min(100, at))}%` }} /></div><div className="range-ends"><span>{usd(low, { k: true })}</span><span>{usd(high, { k: true })}</span></div></> : null}
    </div>
  )
}

function Lookup({ deal }) {
  const lk = deal.lookup, p = lk?.property
  return (
    <Panel title="Lookup" action={<LookupButton deal={deal} small />} tip="RentCast: property record, value and rent with comps. Cached 30 days.">
      {lk && <>
        <div className="estimates">
          <div><span className="k">Value</span><Range low={lk.value?.low} est={lk.value?.estimate} high={lk.value?.high} /></div>
          <div><span className="k">Rent</span><Range low={lk.rent?.low} est={lk.rent?.estimate} high={lk.rent?.high} unit="/mo" /></div>
        </div>
        {p && <dl className="facts">
          {[['Beds / baths', p.beds != null ? `${p.beds} / ${p.baths ?? '?'}` : null], ['Square feet', p.sqft?.toLocaleString('en-US')], ['Built', p.yearBuilt], ['Type', p.propertyType],
            ['Last sold', p.lastSalePrice ? `${usd(p.lastSalePrice)}${p.lastSaleDate ? `, ${shortDate(p.lastSaleDate)}` : ''}` : null], ['Taxes', p.propertyTaxes ? `${usd(p.propertyTaxes)}/yr` : null],
            ['Owner', p.ownerOccupied === false ? 'Lives elsewhere' : p.ownerOccupied ? 'Lives there' : null]].filter(([, v]) => v != null && v !== '').map(([k, v]) => <React.Fragment key={k}><dt>{k}</dt><dd>{v}</dd></React.Fragment>)}
        </dl>}
        <Comps title="Sale comps" list={lk.value?.comps} sold />
        <Comps title="Rent comps" list={lk.rent?.comps} />
        <p className="dim small">{lk.fetchedAt ? `Looked up ${shortDate(new Date(lk.fetchedAt).toISOString())}` : ''}</p>
      </>}
    </Panel>
  )
}

function Comps({ title, list, sold }) {
  if (!list?.length) return null
  return (
    <details className="fold">
      <summary>{title}<span className="count">{list.length}</span></summary>
      <table className="table comps">
        <tbody>{list.map((c, i) => (
          <tr key={i}><td><div>{String(c.address || '').split(',')[0]}</div><div className="dim small">{[c.beds != null && `${c.beds} bd`, c.baths != null && `${c.baths} ba`, c.sqft && `${c.sqft.toLocaleString('en-US')} sf`, c.distance != null && `${c.distance} mi`, sold && c.date && shortDate(c.date)].filter(Boolean).join(' · ')}</div></td>
            <td className="num">{usd(c.price)}{sold ? '' : '/mo'}</td></tr>
        ))}</tbody>
      </table>
    </details>
  )
}
