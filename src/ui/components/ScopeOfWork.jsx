// Scope of work for contractors: a card to add the job details and a note per line (saved on the deal), then a
// printed document in the GPP brand to send out for bids. Content: src/model/sow.js.
import React, { useState } from 'react'
import { usd } from '../../model/fmt.js'
import { sowData } from '../../model/sow.js'
import { photoUrl } from '../../storage/api.js'
import { Dialog, NumField, TextField, Switch } from './ui.jsx'
import { PrintSheet, SheetHead } from './DealReport.jsx'

const day = (d) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '')

export function SowDialog({ deal, scope, dispatch, onClose, onPrint }) {
  const d = sowData(deal, scope)
  const [wo, setWo] = useState(() => ({ ...deal.workOrder }))
  const set = (k) => (v) => setWo((o) => ({ ...o, [k]: v }))
  const save = () => dispatch({ type: 'deal/update', id: deal.id, patch: { workOrder: { ...deal.workOrder, ...wo } } })
  const note = (key) => (v) => dispatch({ type: 'deal/pick', id: deal.id, key, value: { ...(deal.scope[key] || {}), note: v || undefined } })
  return (
    <Dialog title="Scope of work" confirm="Make the document" onClose={() => { save(); onClose() }} onConfirm={() => { save(); onPrint() }}>
      <p className="dim">For contractors to bid on: each item from the rehab scope with the work spelled out, standard job terms, and a bid block to sign.</p>
      <div className="step-fields">
        <TextField label="Access" value={wo.access} onChange={set('access')} placeholder="Lockbox on the back door, code from Michael" />
        <div className="fin-row">
          <label className="field"><span className="field-label">Target start</span><input className="text-box" type="date" value={wo.start || ''} onChange={(e) => set('start')(e.target.value || null)} /></label>
          <NumField label="Finish within" unit="weeks" value={wo.weeks} onChange={set('weeks')} />
        </div>
        <TextField label="Notes for contractors" multiline rows={2} value={wo.notes} onChange={set('notes')} placeholder="Occupied by tenant until the 15th; walkthroughs Saturdays." />
        <Switch label="Show my budget on each line" about="Usually off: contractors bid without seeing your numbers." checked={wo.showBudget} onChange={set('showBudget')} />
      </div>
      {d.count > 0 && <>
        <h4 className="sow-h">Notes on items <span className="dim small">(optional, printed under the line)</span></h4>
        <div className="sow-notes">
          {d.groups.flatMap((g) => g.lines).map((l, i) => (
            <TextField key={l.key} label={`${l.n}. ${l.label} · ${l.work}`} value={deal.scope[l.key]?.note || ''} onChange={note(l.key)} placeholder={i === 0 ? 'e.g. Match the existing trim' : ''} />
          ))}
        </div>
      </>}
    </Dialog>
  )
}

export default function ScopeOfWork({ deal, scope, contact, hosted, onDone }) {
  const d = sowData(deal, scope, { contact })
  const owner = [d.owner.name, d.owner.phone, d.owner.email].filter(Boolean).join('  ·  ')
  const photos = hosted ? deal.photos.filter((p) => p.tags).slice(0, 9) : []
  return (
    <PrintSheet fileName={d.fileName} onDone={onDone}>
      <SheetHead kicker="Scope of work" date={d.date} />

      <section className="rp-title">
        <h1>{d.street}</h1>
        <p>{[d.place, ...d.facts].filter(Boolean).join('  ·  ')}</p>
      </section>

      <dl className="rp-figures fin-borrower" style={{ gridTemplateColumns: '1.3fr 1.2fr 1fr' }}>
        <div><dt>Owner</dt><dd>{d.owner.company}</dd>{owner && <dd className="fin-small sow-sub">{owner}</dd>}</div>
        <div><dt>Access</dt><dd className="fin-small">{d.access || 'Contact the owner to schedule a walkthrough'}</dd></div>
        <div><dt>Schedule</dt><dd className="fin-small">{[d.start && `Start ${day(d.start)}`, d.weeks && `finish within ${d.weeks} weeks`].filter(Boolean).join(', ') || 'Contractor to propose'}</dd></div>
      </dl>
      {d.notes && <p className="sow-notes-p">{d.notes}</p>}

      <table className="rp-table sow-table">
        <thead><tr><th className="sow-n">#</th><th>Work</th><th className="num">{d.showBudget ? 'Budget' : ''}</th><th className="num sow-bid">Bid</th></tr></thead>
        {d.groups.map((g) => (
          <tbody key={g.id}>
            <tr className="sow-group"><td colSpan={4}>{g.label}</td></tr>
            {g.lines.map((l) => (
              <tr key={l.key}>
                <td className="sow-n">{l.n}</td>
                <td>
                  <div className="sow-item"><b>{l.label}</b><span className={`sow-work w-${l.work.toLowerCase()}`}>{l.work}</span>{l.qty && <span className="sow-qty">{l.qty}</span>}</div>
                  <div className="sow-spec">{l.spec}</div>
                  {l.note && <div className="sow-note">Note: {l.note}</div>}
                </td>
                <td className="num">{d.showBudget && l.budget != null ? usd(l.budget) : ''}</td>
                <td className="num sow-bid"><i /></td>
              </tr>
            ))}
          </tbody>
        ))}
        <tfoot><tr className="rp-total"><td /><td>Total</td><td className="num">{d.showBudget ? usd(d.budget) : ''}</td><td className="num sow-bid"><i /></td></tr></tfoot>
      </table>
      {!d.count && <p className="rp-note">No items in the rehab scope yet.</p>}

      <div className="rp-cols sow-bottom">
        <section>
          <h2>Terms</h2>
          <ol className="sow-terms">{d.terms.map((t) => <li key={t}>{t}</li>)}</ol>
        </section>
        <section className="fin-quote sow-sign">
          <h2>Contractor’s bid</h2>
          <div className="fin-blanks sow-blanks">
            {['Company', 'Contact', 'Phone', 'License number', 'Total bid', 'Can start', 'Duration', 'Bid good until', 'Signature', 'Date'].map((k) => <div key={k}><span>{k}</span><i /></div>)}
          </div>
        </section>
      </div>

      {photos.length > 0 && (
        <section className="sow-photos">
          <h2>Photos</h2>
          <div className="sow-photo-grid">
            {photos.map((p) => <figure key={p.id}><img src={photoUrl(deal.id, p.id)} alt="" /><figcaption>{p.tags.room ? p.tags.room[0].toUpperCase() + p.tags.room.slice(1) : ''}</figcaption></figure>)}
          </div>
        </section>
      )}

      <footer className="rp-foot">
        <span>Great Plains Properties LLC  ·  Wichita, Kansas</span>
        <span>A scope for bidding, not a contract. Work begins only under a signed agreement.</span>
      </footer>
    </PrintSheet>
  )
}
