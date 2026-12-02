// ✦ Rehab scope, on a deal: photos the AI reads (room, item, condition), a line-item budget priced from your cost
// table, and comp advice on what to do and what to skip. Everything works by hand too: pick a condition per item.
import React, { useMemo, useRef, useState } from 'react'
import { useStore, useSync } from '../../state/store.jsx'
import { DEFAULTS, houseOf } from '../../model/schema.js'
import { buildScope, compAdvice, COST_ITEMS, CONDITIONS } from '../../model/rehab.js'
import { usd } from '../../model/fmt.js'
import { uploadPhoto, readPhoto, deletePhoto, photoUrl } from '../../storage/api.js'
import { Panel, Select, NumField, Icon, Chip, ConfirmButton } from './ui.jsx'
import ScopeOfWork, { SowDialog } from './ScopeOfWork.jsx'
import { notify } from '../undo.js'

const ROOM_LABEL = { kitchen: 'Kitchen', bathroom: 'Bathroom', bedroom: 'Bedroom', living: 'Living', dining: 'Dining', basement: 'Basement', laundry: 'Laundry', garage: 'Garage', exterior: 'Exterior', roof: 'Roof', yard: 'Yard', mechanical: 'Mechanical', other: 'Other' }
const LABEL = Object.fromEntries(COST_ITEMS.map((x) => [x.key, x.label]))
const COND = Object.fromEntries(CONDITIONS)
const KIND = { do: ['good', 'Do'], skip: ['quiet', 'Skip'], warn: ['warn', 'Watch'], info: ['quiet', 'Note'] }

export default function RehabScope({ deal, a }) {
  const { state, dispatch } = useStore()
  const sync = useSync()
  const hosted = sync.mode === 'live' || sync.mode === 'offline'
  const [sow, setSow] = useState(null) // null · 'dialog' · 'print'
  const file = useRef(null)
  const [busy, setBusy] = useState(null) // what's happening: "Uploading 2 of 5", "Reading 1 of 3"
  const [err, setErr] = useState(null)
  const [reading, setReading] = useState({}) // photo id → true while the AI reads it

  const house = houseOf(deal)
  const costs = state.settings.rehabCosts
  const contingencyPct = a.p.rehabContingency ?? DEFAULTS.rehabContingency
  const scope = useMemo(() => buildScope({ photos: deal.photos, picks: deal.scope, house, costs, contingencyPct }), [deal.photos, deal.scope, house.sqft, house.baths, costs, contingencyPct])
  const strategy = deal.strategy || a.best
  const advice = useMemo(() => compAdvice({ comps: deal.lookup?.value?.comps || [], house, scope, arv: a.p.arv, strategy, costs }), [deal.lookup, scope, a.p.arv, strategy, costs])
  const inUse = deal.inputs.rehab === scope.total && scope.total > 0

  const read = async (id) => {
    setReading((r) => ({ ...r, [id]: true }))
    try {
      const { tags } = await readPhoto(deal.id, id)
      dispatch({ type: 'deal/photo', id: deal.id, photo: { id, tags, readAt: new Date().toISOString() } })
    } catch (e) { setErr(e.message) } finally { setReading((r) => { const n = { ...r }; delete n[id]; return n }) }
  }
  const add = async (files) => {
    setErr(null)
    const list = [...files].filter((f) => /^image\//.test(f.type)).slice(0, 30)
    const added = []
    for (let i = 0; i < list.length; i++) {
      setBusy(`Uploading ${i + 1} of ${list.length}…`)
      try {
        const { id } = await uploadPhoto(deal.id, list[i])
        dispatch({ type: 'deal/photo', id: deal.id, photo: { id, name: list[i].name.slice(0, 120), at: new Date().toISOString(), tags: null } })
        added.push(id)
      } catch (e) { setErr(e.message); break }
    }
    setBusy(null)
    for (let i = 0; i < added.length; i++) { setBusy(`✦ Reading ${i + 1} of ${added.length}…`); await read(added[i]) }
    setBusy(null)
  }
  const remove = async (p) => {
    try { await deletePhoto(deal.id, p.id) } catch {}
    dispatch({ type: 'deal/photo', id: deal.id, photo: p, remove: true })
  }
  const pick = (key, patch) => {
    const cur = deal.scope[key] || {}
    const next = { ...cur, ...patch }
    Object.keys(next).forEach((k) => next[k] == null && delete next[k])
    dispatch({ type: 'deal/pick', id: deal.id, key, value: Object.keys(next).length ? next : null })
  }
  const unread = deal.photos.filter((p) => !p.tags && !reading[p.id])
  const notListed = COST_ITEMS.filter((x) => !scope.lines.some((l) => l.key === x.key))

  return (
    <Panel className="ai rehab" title={<><span className="ai-star">✦</span> Rehab scope</>}
      tip="Add photos and the AI marks what each shows and its condition. The prices come from your cost table (Settings › Rehab costs), never from the AI. Change any line."
      action={hosted && <button type="button" className="btn sm" disabled={!!busy} onClick={() => file.current?.click()}><Icon name="plus" size={15} />Photos</button>}>
      <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => { if (e.target.files?.length) add(e.target.files); e.target.value = '' }} />

      {deal.photos.length > 0 && (
        <div className="photo-grid">
          {deal.photos.map((p) => (
            <figure key={p.id} className={`photo ${reading[p.id] ? 'is-reading' : ''}`}>
              {hosted ? <a href={photoUrl(deal.id, p.id)} target="_blank" rel="noreferrer"><img src={photoUrl(deal.id, p.id)} alt={p.tags ? ROOM_LABEL[p.tags.room] : 'Property photo'} loading="lazy" /></a>
                : <div className="photo-ph"><Icon name="intake" size={22} /></div>}
              <figcaption>
                <b>{reading[p.id] ? '✦ Reading…' : p.tags ? ROOM_LABEL[p.tags.room] : 'Not read yet'}</b>
                {p.tags?.items.length > 0 && <span className="photo-tags">{p.tags.items.map((t) => <span key={t.item} className={`ptag c-${t.condition}`} title={t.note}>{LABEL[t.item]} · {COND[t.condition]}</span>)}</span>}
                <span className="photo-acts">
                  {hosted && !reading[p.id] && <button type="button" className="linkish" onClick={() => read(p.id)}>{p.tags ? 'Read again' : 'Read'}</button>}
                  {hosted && <ConfirmButton className="linkish danger-ghost" confirm="Remove" title="Remove this photo?" message="It’s deleted from storage too." onConfirm={() => remove(p)}>Remove</ConfirmButton>}
                </span>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
      {busy && <p className="note quiet">{busy}</p>}
      {!busy && unread.length > 1 && hosted && <button type="button" className="linkish" onClick={async () => { for (const p of unread) await read(p.id) }}>✦ Read {unread.length} unread photos</button>}
      {err && <p className="note bad">{err}</p>}
      {!hosted && <p className="dim small">Photos upload in the deployed app. Here, pick a condition for each item below.</p>}
      {hosted && deal.photos.length === 0 && <p className="dim">Add photos from the walkthrough or the listing. Each one is read for its room, what’s in it and its condition.</p>}

      {scope.lines.length > 0 && (
        <table className="scope-table">
          <thead><tr><th>Item</th><th>Condition</th><th className="num">Cost</th></tr></thead>
          <tbody>
            {scope.lines.map((l) => (
              <tr key={l.key} className={l.condition === 'good' ? 'is-good' : ''}>
                <td>
                  <span className="scope-item">{l.label}{l.from === 'you' && <span className="dim small"> · yours</span>}</span>
                  {l.notes.length > 0 && <span className="dim small scope-note">{l.notes.join('; ')}</span>}
                  {l.unit === 'each' && l.condition !== 'good' && <span className="scope-qty"><NumField ariaLabel={`How many ${l.label.toLowerCase()}s`} value={deal.scope[l.key]?.qty ?? null} placeholder={String(l.qty)} onChange={(v) => pick(l.key, { qty: v })} /> × {usd(l.unitCost)}</span>}
                </td>
                <td><Select ariaLabel={`${l.label} condition`} value={l.condition} onChange={(v) => pick(l.key, { condition: v })} options={CONDITIONS.map(([value, label]) => ({ value, label }))} /></td>
                <td className="num">
                  <NumField ariaLabel={`${l.label} cost`} unit="$" value={deal.scope[l.key]?.amount ?? null} placeholder={l.priced != null ? Math.round(l.priced).toLocaleString('en-US') : 'size?'} changed={l.overridden} onChange={(v) => pick(l.key, { amount: v })} />
                </td>
              </tr>
            ))}
            {notListed.length > 0 && <tr className="scope-add-row"><td colSpan={3}><Select className="scope-add" ariaLabel="Add an item" value="" onChange={(k) => k && pick(k, { condition: 'replace' })} options={[{ value: '', label: 'Add an item', menuLabel: 'Add an item' }, ...notListed.map((x) => ({ value: x.key, label: x.label }))]} /></td></tr>}
          </tbody>
          <tfoot>
            <tr><td colSpan={2}>Subtotal</td><td className="num">{usd(scope.subtotal)}</td></tr>
            <tr><td colSpan={2}>Contingency {scope.contingencyPct}%</td><td className="num">{usd(scope.contingency)}</td></tr>
            <tr className="scope-total"><td colSpan={2}>Rehab estimate</td><td className="num">{usd(scope.total)}</td></tr>
          </tfoot>
        </table>
      )}
      {scope.missingSize && <p className="note bad">Square footage is missing, so per-sq-ft items can’t be priced. Run a property lookup, or type the cost in.</p>}
      {scope.lines.length === 0 && notListed.length > 0 && <div className="scope-add-alone"><Select className="scope-add" ariaLabel="Add an item" value="" onChange={(k) => k && pick(k, { condition: 'replace' })} options={[{ value: '', label: 'Add an item', menuLabel: 'Add an item' }, ...notListed.map((x) => ({ value: x.key, label: x.label }))]} /></div>}
      {(scope.total > 0 || scope.lines.some((l) => l.condition !== 'good')) && <div className="scope-acts">
        {scope.total > 0 && (inUse
          ? <span className="scope-inuse"><Icon name="check" size={16} />{usd(scope.total)} is the rehab budget</span>
          : <button type="button" className="btn primary" onClick={() => { dispatch({ type: 'deal/input', id: deal.id, key: 'rehab', value: scope.total }); notify(`Rehab budget set to ${usd(scope.total)}`) }}>Use {usd(scope.total)} as the rehab budget</button>)}
        <span className="flow-gap" />
        {scope.lines.some((l) => l.condition !== 'good') && <button type="button" className="btn ghost" title="A document for contractors to bid on. Print it or save it as a PDF." onClick={() => setSow('dialog')}><Icon name="file" size={16} />Scope of work</button>}
      </div>}
      {sow === 'dialog' && <SowDialog deal={deal} scope={scope} dispatch={dispatch} onClose={() => setSow((x) => (x === 'dialog' ? null : x))} onPrint={() => setSow('print')} />}
      {sow === 'print' && <ScopeOfWork deal={deal} scope={scope} contact={state.settings.contact} hosted={hosted} onDone={() => setSow(null)} />}

      {(scope.concerns.length > 0 || scope.lines.length > 0) && (
        <div className="scope-lists">
          {scope.concerns.length > 0 && <div><h4>Seen in the photos</h4><ul>{scope.concerns.map((c) => <li key={c}>{c}</li>)}</ul></div>}
          <div><h4>Verify on the walkthrough</h4><ul>{scope.verify.map((c) => <li key={c}>{c}</li>)}</ul></div>
        </div>
      )}

      {(scope.lines.length > 0 || deal.lookup?.value) && (
        <div className="advice">
          <h4><span className="ai-star">✦</span> What the comps say</h4>
          <ul className="advice-list">
            {advice.map((x) => (
              <li key={x.title} className={`adv adv-${x.kind}`}>
                <Chip tone={KIND[x.kind][0]}>{KIND[x.kind][1]}</Chip>
                <span className="adv-t"><b>{x.title}</b><span className="dim small">{x.why}</span></span>
                <span className="adv-n">
                  {x.cost != null && <span className="small">{x.cost < 0 ? `Saves ${usd(-x.cost)}` : `Costs ${usd(x.cost)}`}</span>}
                  {x.lift != null && <span className="small good-text">ARV +{usd(x.lift)}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  )
}
