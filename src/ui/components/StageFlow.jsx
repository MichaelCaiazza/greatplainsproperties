// The deal's stage, as a road with one next step: a track of the stages (done, current, ahead), a verb button for the
// next move that asks for the number that just became real, and Kill deal off to the side. Clicking a stage on the track
// jumps there (with Undo) for the odd correction. The logic is src/model/flow.js.
import React, { useEffect, useRef, useState } from 'react'
import { STAGE_DEFS, STRATEGIES, strategyLabel } from '../../model/schema.js'
import { road, stepsFor, applyStep, jumpTo, dealStatusLine } from '../../model/flow.js'
import { Dialog, NumField, Select, TextField, Icon } from './ui.jsx'
import { changeDeal } from '../undo.js'

const street = (d) => String(d.address || 'Deal').split(',')[0]

export default function StageFlow({ deal, a, dispatch }) {
  const [step, setStep] = useState(null)
  const [declining, setDeclining] = useState(false)
  const steps = stepsFor(deal, a)
  const r = road(deal)
  const here = r.indexOf(deal.stage)
  const killed = deal.stage === 'killed'
  const line = dealStatusLine(deal)
  const take = (st, values) => changeDeal(dispatch, deal, { type: 'deal/update', id: deal.id, patch: applyStep(deal, st, values) }, `${street(deal)}: ${STAGE_DEFS[st.to].label}`)
  const trackRef = useRef(null)
  useEffect(() => { // keep the current stage in view on a narrow screen
    const t = trackRef.current, cur = t?.querySelector('[aria-current="step"]')?.parentElement
    if (t && cur && t.scrollWidth > t.clientWidth) t.scrollLeft = cur.offsetLeft - t.clientWidth / 2 + cur.offsetWidth / 2
  }, [deal.stage])
  const go = (st) => (st.fields.length ? setStep(st) : take(st, {}))

  return (
    <section className={`stage-flow ${killed ? 'is-killed' : ''}`}>
      <ol ref={trackRef} className="track" aria-label="Stages">
        {r.map((s, i) => {
          const state = killed ? 'ahead' : s === '…' ? 'unknown' : i < here ? 'done' : i === here ? 'now' : 'ahead'
          return (
            <li key={s} className={`tstep ${state}`}>
              {s === '…'
                ? <span className="tdot" title="Choose a strategy to see the rest of the road">…</span>
                : <button type="button" className="tdot" aria-current={state === 'now' ? 'step' : undefined} title={state === 'now' ? 'Current stage' : `Move to ${STAGE_DEFS[s].label}`}
                  onClick={() => state !== 'now' && changeDeal(dispatch, deal, { type: 'deal/update', id: deal.id, patch: jumpTo(deal, s) }, `${street(deal)}: ${STAGE_DEFS[s].label}`)}>
                  {state === 'done' ? <Icon name="check" size={13} /> : i + 1}
                </button>}
              <span className="tlabel">{s === '…' ? 'Strategy stages' : STAGE_DEFS[s].label}</span>
            </li>
          )
        })}
      </ol>
      {killed && <p className="flow-note bad-text">Killed{deal.killedReason ? `: ${deal.killedReason}` : ''}</p>}
      {!killed && line && <p className="flow-note">{line}</p>}
      <div className="flow-acts">
        {steps.primary && <button type="button" className="btn primary" onClick={() => go(steps.primary)}>{steps.primary.verb}<Icon name="forward" size={16} /></button>}
        {steps.secondary.map((st) => <button key={st.id} type="button" className="btn" onClick={() => go(st)}>{st.verb}</button>)}
        <span className="flow-gap" />
        {steps.back && <button type="button" className="btn ghost" onClick={() => take(steps.back, {})}><Icon name="back" size={16} />{steps.back.verb}</button>}
        {!killed && !STAGE_DEFS[deal.stage].done && <button type="button" className="btn ghost kill" onClick={() => setDeclining(true)}><Icon name="x" size={16} />Kill deal</button>}
      </div>
      {step && <StepDialog deal={deal} step={step} onClose={() => setStep(null)} onDone={(values) => take(step, values)} />}
      {declining && <KillDialog onClose={() => setDeclining(false)} onDone={(reason) => changeDeal(dispatch, deal, { type: 'deal/update', id: deal.id, patch: { ...jumpTo(deal, 'killed'), killedReason: reason } }, `Killed ${street(deal)}`)} />}
    </section>
  )
}

function StepDialog({ deal, step, onClose, onDone }) {
  const [v, setV] = useState(() => Object.fromEntries(step.fields.map((f) => [f.key, f.def ?? null])))
  const set = (k) => (x) => setV((o) => ({ ...o, [k]: x }))
  return (
    <Dialog title={step.title} confirm={step.verb} onClose={onClose} onConfirm={() => onDone(v)}>
      {step.note && <p className="dim">{step.note}</p>}
      <div className="step-fields">
        {step.fields.map((f) => (
          <div key={f.key} className="step-field">
            {f.kind === 'money' && <NumField label={f.label} unit="$" value={v[f.key]} onChange={set(f.key)} />}
            {f.kind === 'date' && (
              <label className="field"><span className="field-label">{f.label}</span>
                <input className="text-box" type="date" value={v[f.key] || ''} onChange={(e) => set(f.key)(e.target.value || null)} /></label>
            )}
            {f.kind === 'strategy' && <Select label={f.label} value={v[f.key] || ''} onChange={set(f.key)} options={STRATEGIES.map((s) => ({ value: s.id, label: s.label }))} />}
            {f.hint && <span className="dim small">{f.hint}</span>}
          </div>
        ))}
      </div>
      {step.id === 'accept' && <p className="dim small">The contract price becomes the purchase price everywhere. After the contract the deal follows the {strategyLabel(v.strategy) || 'chosen'} road.</p>}
    </Dialog>
  )
}

function KillDialog({ onClose, onDone }) {
  const [reason, setReason] = useState('')
  return (
    <Dialog title="Kill this deal?" confirm="Kill deal" danger onClose={onClose} onConfirm={() => onDone(reason.trim())}>
      <p className="dim">It comes off the board and stops counting as active. Nothing is deleted, and Restore brings it back.</p>
      <TextField label="Reason (optional)" value={reason} onChange={setReason} placeholder="Seller wouldn’t come down" />
    </Dialog>
  )
}
