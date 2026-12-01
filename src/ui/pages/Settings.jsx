// Settings, laid out like Signal's: your data and account, how it looks, the smart features, your targets and
// assumptions, the buy box, then Connections and Learn (pages of their own), and Reset at the foot.
import React, { useRef, useState } from 'react'
import { useStore, useSync, PREVIEW } from '../../state/store.jsx'
import { ASSUMPTIONS, DEFAULTS, ACCENTS, SMART } from '../../model/schema.js'
import { VERSION } from '../../model/version.js'
import { exportJson, importJson } from '../../storage/local.js'
import * as cloud from '../../storage/cloud.js'
import { NumField, TextField, Panel, Segmented, ConfirmButton, PageHead, Switch, Icon } from '../components/ui.jsx'
import { swap } from '../nav.js'
import { syncText, syncTone, syncTitle } from '../syncText.js'
import { COST_ITEMS, ADDITIONS } from '../../model/rehab.js'

export default function Settings() {
  const { state, dispatch } = useStore()
  const sync = useSync()
  const s = state.settings
  const set = (patch) => dispatch({ type: 'settings/update', patch })
  const setSmart = (patch) => set({ smart: { ...s.smart, ...patch } })
  const groups = [...new Set(ASSUMPTIONS.map((x) => x.group))].filter((g) => g !== 'Investment criteria')
  const changed = Object.keys(s.assumptions).length
  const field = (x) => <NumField key={x.key} label={x.label} unit={x.unit} tip={x.tip} value={s.assumptions[x.key] ?? null} changed={s.assumptions[x.key] != null}
    placeholder={String(DEFAULTS[x.key])} onChange={(v) => dispatch({ type: 'settings/assumption', key: x.key, value: v })} />

  return (
    <div className="page settings">
      <PageHead title="General" meta={`v${VERSION} · ${state.deals.length} deal${state.deals.length === 1 ? '' : 's'}`} />

      <Panel title="Account and data">
        <div className="svc"><span className={`sync-status tone-${syncTone(sync)}`} title={syncTitle(sync)}>{syncText(sync)}</span>{sync.email && <button type="button" className="btn sm" onClick={cloud.signOut}>Sign out</button>}</div>
        <DataButtons state={state} dispatch={dispatch} sync={sync} />
      </Panel>

      <Panel title="Appearance">
        <div className="appear">
          <div><span className="field-label">Mode</span><Segmented label="Mode" value={s.theme} onChange={(v) => set({ theme: v })} options={[{ value: 'system', label: 'Match device' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} /></div>
          <div><span className="field-label">Accent</span>
            <div className="accents" role="radiogroup" aria-label="Accent colour">
              {ACCENTS.map(([v, l, c]) => <button key={v} type="button" role="radio" aria-checked={s.accent === v} aria-label={l} title={l} className={`accent-sw ${s.accent === v ? 'on' : ''}`} style={{ '--c': c }} onClick={() => set({ accent: v })} />)}
            </div>
          </div>
        </div>
      </Panel>

      <Panel title={<><span className="ai-star">✦</span> Smart features</>} tip="What Great Plains Properties does for you. Anything marked ✦ is a smart feature; the ones that need AI run in the deployed app.">
        <div className="switches">
          {SMART.map(([k, label, about]) => (
            <Switch key={k} checked={s.smart[k]} onChange={(v) => setSmart({ [k]: v })} label={label} about={about}>
              {k === 'staleNudge' && s.smart.staleNudge && (
                <span className="switch-ctrl" onClick={(e) => e.preventDefault()}>After <NumField ariaLabel="Days before a deal is stale" unit="days" value={s.smart.staleDays} onChange={(v) => v != null && setSmart({ staleDays: v })} className="days-field" /></span>
              )}
            </Switch>
          ))}
        </div>
      </Panel>

      <Panel title="Investment criteria" tip="The minimum returns a deal must meet for each strategy. Every max offer is calculated from these.">
        <div className="field-grid">{ASSUMPTIONS.filter((x) => x.group === 'Investment criteria').map(field)}</div>
      </Panel>

      <Panel title="Assumptions" tip="The defaults for every deal. Any deal can change any of them for itself."
        action={changed > 0 ? <ConfirmButton confirm="Reset" title="Reset all criteria and assumptions to the defaults?" className="sm" onConfirm={() => set({ assumptions: {} })}>Reset</ConfirmButton> : null}>
        {groups.map((g) => (
          <details key={g} className="fold">
            <summary>{g}{ASSUMPTIONS.some((x) => x.group === g && s.assumptions[x.key] != null) && <span className="count">changed</span>}</summary>
            <div className="field-grid">{ASSUMPTIONS.filter((x) => x.group === g).map(field)}</div>
          </details>
        ))}
      </Panel>

      <RehabCosts costs={s.rehabCosts} onChange={(rehabCosts) => set({ rehabCosts })} />

      <Panel title="Buy box" tip="Leads outside it are marked, not hidden.">
        <div className="field-grid">
          <NumField label="Max. price" unit="$" value={s.buyBox.maxPrice} onChange={(v) => dispatch({ type: 'settings/buyBox', key: 'maxPrice', value: v })} />
          <NumField label="Max. rehab" unit="$" value={s.buyBox.maxRehab} onChange={(v) => dispatch({ type: 'settings/buyBox', key: 'maxRehab', value: v })} />
          <NumField label="Min. bedrooms" unit="" value={s.buyBox.minBeds} onChange={(v) => dispatch({ type: 'settings/buyBox', key: 'minBeds', value: v })} />
          <TextField label="Markets" value={s.buyBox.markets} onChange={(v) => dispatch({ type: 'settings/buyBox', key: 'markets', value: v })} placeholder="Wichita, Derby, Andover" />
        </div>
      </Panel>

      <Panel title="Reports" tip="Printed on financing requests so a lender knows who to reply to.">
        <div className="field-grid">
          {[['name', 'Your name', 'Michael Caiazza'], ['company', 'Company', 'Great Plains Properties LLC'], ['phone', 'Phone', ''], ['email', 'Email', '']].map(([k, label, ph]) => (
            <TextField key={k} label={label} value={s.contact[k]} placeholder={ph} onChange={(v) => set({ contact: { ...s.contact, [k]: v } })} />
          ))}
        </div>
      </Panel>

      <div className="link-cards">
        <button type="button" className="link-card" onClick={() => swap('connections')}><span><b>Connections</b><span className="dim small">RentCast, AI, quick links</span></span><Icon name="forward" size={18} /></button>
        <button type="button" className="link-card" onClick={() => swap('learn')}><span><b>Learn</b><span className="dim small">How it works, the math, the tour</span></span><Icon name="forward" size={18} /></button>
      </div>

      <Panel title="Reset" tip="Deletes every deal and setting. Export first if you might want any of it back.">
        <div className="btn-row">
          <ConfirmButton confirm="Delete" title="Delete all data?" className="danger-ghost"
            message={sync.mode === 'local' ? `Every deal and setting ${PREVIEW ? 'in this preview' : 'on this device'}.` : 'Every deal and setting, on every device. This can’t be undone.'}
            onConfirm={async () => { await cloud.eraseAll(); location.reload() }}>Delete all data</ConfirmButton>
        </div>
      </Panel>
    </div>
  )
}

function DataButtons({ state, dispatch, sync }) {
  const file = useRef(null)
  const [msg, setMsg] = useState(null)
  const download = () => {
    const blob = new Blob([exportJson(state)], { type: 'application/json' })
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `great-plains-properties-${new Date().toISOString().slice(0, 10)}.json` })
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    setMsg(`Exported ${state.deals.length} deals.`)
  }
  const load = async (f) => {
    try {
      const next = importJson(await f.text())
      const ops = [...next.deals.map((d) => ({ op: 'put', col: 'deals', id: d.id, data: d })), { op: 'put', col: 'settings', id: 'main', data: next.settings },
        ...state.deals.filter((d) => !next.deals.some((x) => x.id === d.id)).map((d) => ({ op: 'del', col: 'deals', id: d.id }))]
      dispatch({ type: 'state/replace', state: { ...next, _origin: 'remote' } })
      cloud.queueReplace(ops)
      setMsg(`Imported ${next.deals.length} deals.`)
    } catch (e) { setMsg(e.message) }
  }
  return (
    <>
      <div className="btn-row">
        <button type="button" className="btn" onClick={download}>Export</button>
        <button type="button" className="btn" onClick={() => file.current?.click()}>Import</button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) load(f); e.target.value = '' }} />
      </div>
      {msg && <p className="note quiet">{msg}</p>}
    </>
  )
}

// The rehab cost table: what each item costs to refresh or replace in your market. The rehab scope prices every
// photo and line item from this; the AI never sets a price.
const UNIT_TEXT = { sqft: 'per sq ft of house', each: 'each', flat: 'whole house' }
function RehabCosts({ costs, onChange }) {
  const setItem = (key, field, v) => {
    const cur = { ...(costs[key] || {}) }
    if (v == null) delete cur[field]; else cur[field] = v
    const next = { ...costs }
    if (Object.keys(cur).length) next[key] = cur; else delete next[key]
    onChange(next)
  }
  const setAdd = (key, v) => { const next = { ...costs }; if (v == null) delete next[key]; else next[key] = v; onChange(next) }
  const changed = Object.keys(costs).length
  return (
    <Panel title={<><span className="ai-star">✦</span> Rehab costs</>} tip="What each item costs you to refresh or replace. The photo rehab scope prices every line from this table. Start from these Wichita-area figures and change them to your contractors’ prices."
      action={changed > 0 ? <ConfirmButton confirm="Reset" title="Reset the rehab cost table to the defaults?" className="sm" onConfirm={() => onChange({})}>Reset</ConfirmButton> : null}>
      <details className="fold">
        <summary>Cost table{changed > 0 && <span className="count">changed</span>}</summary>
        <table className="cost-table">
          <thead><tr><th>Item</th><th className="num">Refresh</th><th className="num">Replace</th></tr></thead>
          <tbody>
            {COST_ITEMS.map((x) => (
              <tr key={x.key}>
                <td><span className="scope-item">{x.label}</span><span className="dim small">{UNIT_TEXT[x.unit]}</span></td>
                {['refresh', 'replace'].map((f) => (
                  <td key={f} className="num"><NumField ariaLabel={`${x.label} ${f}`} unit="$" value={costs[x.key]?.[f] ?? null} placeholder={String(x[f])} changed={costs[x.key]?.[f] != null} onChange={(v) => setItem(x.key, f, v)} /></td>
                ))}
              </tr>
            ))}
            {ADDITIONS.map((x) => (
              <tr key={x.key}>
                <td><span className="scope-item">{x.label}</span><span className="dim small">for the comp advice</span></td>
                <td />
                <td className="num"><NumField ariaLabel={x.label} unit="$" value={costs[x.key] ?? null} placeholder={String(x.cost)} changed={costs[x.key] != null} onChange={(v) => setAdd(x.key, v)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </Panel>
  )
}
