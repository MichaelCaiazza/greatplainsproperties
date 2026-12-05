// Connections: what Great Plains Properties talks to. RentCast for lookups, Workers AI for the ✦ features, and the quick links that
// open an address on other sites. Under Settings.
import React, { useEffect, useState } from 'react'
import { useStore, useSync } from '../../state/store.jsx'
import { LINKS } from '../../model/schema.js'
import { getKeys, saveRentcast, testAI } from '../../storage/api.js'
import { Panel, PageHead, Switch, ConfirmButton, Chip } from '../components/ui.jsx'

export default function Connections() {
  const { state, dispatch } = useStore()
  const sync = useSync()
  const hosted = sync.mode !== 'local' && sync.mode !== 'starting'
  const [keys, setKeys] = useState(null)
  const [draft, setDraft] = useState('')
  const [msg, setMsg] = useState(null)
  const [ai, setAi] = useState(null)
  useEffect(() => { if (hosted) getKeys().then(setKeys).catch((e) => setMsg(e.message)) }, [hosted])
  const save = async (key) => { setMsg(null); try { const r = await saveRentcast(key); setKeys((k) => ({ ...k, rentcast: r.rentcast })); setDraft(''); setMsg(key ? 'Connected.' : 'Disconnected.') } catch (e) { setMsg(e.message) } }
  const rc = keys?.rentcast
  const links = state.settings.links

  return (
    <div className="page">
      <PageHead title="Connections" />

      <Panel title="RentCast" tip="Looks an address up: the county record, a value estimate and a rent estimate, each with comps. Each lookup uses 3 calls; the same address again within 30 days is free."
        action={<Chip tone={!hosted ? 'quiet' : rc?.set ? 'good' : 'warn'}>{!hosted ? 'Deployed app only' : rc?.set ? 'Connected' : 'Not connected'}</Chip>}>
        {hosted && (
          <>
            <p className="dim">{rc?.set ? `Key ${rc.masked}${rc.fromEnv ? ', set on the server' : ''}` : 'Paste your API key from app.rentcast.io.'}{keys?.usage ? ` · ${keys.usage.calls} calls this month` : ''}</p>
            {!rc?.fromEnv && (
              <form className="inline-form" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) save(draft.trim()) }}>
                <input className="text-box" type="password" autoComplete="off" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={rc?.set ? 'New key' : 'API key'} aria-label="RentCast API key" />
                <button type="submit" className="btn primary" disabled={!draft.trim()}>{rc?.set ? 'Replace' : 'Connect'}</button>
                {rc?.set && <ConfirmButton confirm="Disconnect" title="Disconnect RentCast?" message="Lookups stop until you connect again." onConfirm={() => save('')}>Disconnect</ConfirmButton>}
              </form>
            )}
            {msg && <p className="note quiet">{msg}</p>}
          </>
        )}
      </Panel>

      <Panel title={<><span className="ai-star">✦</span> AI</>} tip="Cloudflare Workers AI: a free daily allowance, nothing to set up, and your data stays in Cloudflare. It reads deals, listings and drafts offers; it never does the math."
        action={<Chip tone={!hosted ? 'quiet' : keys?.ai ? 'good' : 'warn'}>{!hosted ? 'Deployed app only' : keys?.ai ? 'On' : 'Off'}</Chip>}>
        {hosted && <div className="btn-row"><button type="button" className="btn" onClick={async () => { setAi('Testing…'); try { const r = await testAI(); setAi(`${r.reply} ${r.ms} ms.`) } catch (e) { setAi(e.message) } }}>Test</button>{ai && <span className="note quiet">{ai}</span>}</div>}
      </Panel>

      <Panel title="Report pictures" tip="The deal report shows a Google Street View photo of the house and an OpenStreetMap location map. The map needs nothing. The photo needs a Google Maps key saved on the server as GOOGLE_MAPS_KEY (see SETUP.md)."
        action={<Chip tone={!hosted ? 'quiet' : keys?.streetview ? 'good' : 'warn'}>{!hosted ? 'Deployed app only' : keys?.streetview ? 'Street View on' : 'Map only'}</Chip>}>
        {hosted && <p className="dim">{keys?.streetview ? 'Reports get a Street View photo of the front of the house, credited to Google, plus a location map.' : 'Reports get a location map. Add a Google Maps key on the server to add a Street View photo of the house.'}</p>}
      </Panel>

      <Panel title="Quick links" tip="Buttons on every deal that open its address on these sites.">
        <div className="switches">
          {LINKS.map(([k, l]) => <Switch key={k} checked={links[k]} label={l} onChange={(v) => dispatch({ type: 'settings/update', patch: { links: { ...links, [k]: v } } })} />)}
        </div>
      </Panel>

      <Panel title="Sign-in">
        <p className={sync.email ? '' : 'dim'}>{sync.email ? `Signed in as ${sync.email}` : 'Cloudflare Access, in the deployed app.'}</p>
      </Panel>
    </div>
  )
}
