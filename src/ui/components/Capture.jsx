// Fast capture under the add bar: ✦ Say a lead (record, Whisper writes it down, the add bar fills in for review) and
// ✦ Scan a list (photograph a printed list, a wholesaler's email, a mailer or a flyer; pick which properties to add).
import React, { useEffect, useRef, useState } from 'react'
import { encodeWav, toBase64 } from '../../model/capture.js'
import { newDeal, SOURCES } from '../../model/schema.js'
import { usd } from '../../model/fmt.js'
import { transcribeLead, scanList, lookupAddress } from '../../storage/api.js'
import { Dialog, Icon, Select } from './ui.jsx'
import { notify } from '../undo.js'

const MAX_SECONDS = 60
const LOOKUP_LIMIT = 3 // a scanned batch looks up only this many automatically (RentCast's free plan is 50 a month)

// A recording (webm or mp4) → 16 kHz mono WAV in base64, or null when it's silent.
async function toWavBase64(blob) {
  const AC = window.AudioContext || window.webkitAudioContext
  const ctx = new AC()
  let audio
  try { audio = await ctx.decodeAudioData(await blob.arrayBuffer()) } finally { try { ctx.close() } catch {} }
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(audio.duration * 16000)), 16000)
  const src = off.createBufferSource(); src.buffer = audio; src.connect(off.destination); src.start()
  const samples = (await off.startRendering()).getChannelData(0)
  let peak = 0; for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]))
  return peak < 0.012 ? null : toBase64(encodeWav(samples))
}

export function VoiceButton({ hosted, onText, onError }) {
  const [state, setState] = useState('idle') // idle · recording · working
  const [secs, setSecs] = useState(0)
  const rec = useRef(null)
  useEffect(() => () => { try { rec.current?.stop() } catch {} }, [])
  const start = async () => {
    if (!hosted) return onError('Voice capture works in the deployed app.')
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return onError('This browser can’t record audio.')
    let stream
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }) } catch { return onError('Microphone access was blocked. Allow it in the browser’s site settings.') }
    const r = new MediaRecorder(stream), chunks = []
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    r.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop())
      clearInterval(r.tick)
      setState('working')
      try {
        const wav = await toWavBase64(new Blob(chunks, { type: r.mimeType || 'audio/webm' }))
        if (!wav) { onError('Didn’t hear anything. Try again a little closer to the phone.'); return }
        const { text } = await transcribeLead(wav)
        if (!text) onError('Couldn’t make out any words. Try again.')
        else onText(text)
      } catch (e) { onError(e.message || 'Couldn’t transcribe that.') } finally { setState('idle') }
    }
    rec.current = r
    r.start()
    setSecs(0); setState('recording')
    const t0 = Date.now()
    r.tick = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); setSecs(s); if (s >= MAX_SECONDS) r.state === 'recording' && r.stop() }, 250)
  }
  const stop = () => { if (rec.current?.state === 'recording') rec.current.stop() }
  if (state === 'recording') return <button type="button" className="cap-btn rec" onClick={stop}><span className="rec-dot" />Stop · 0:{String(secs).padStart(2, '0')}</button>
  return (
    <button type="button" className="cap-btn" onClick={start} disabled={state === 'working'} title="Say the address, the asking price and anything worth noting">
      <Icon name="mic" size={16} />{state === 'working' ? 'Writing it down…' : <><span className="ai-star">✦</span> Say a lead</>}
    </button>
  )
}

export function ScanButton({ hosted, onError, dispatch, autoLookup }) {
  const input = useRef(null)
  const [busy, setBusy] = useState(false)
  const [found, setFound] = useState(null)
  const pick = async (file) => {
    if (!file) return
    setBusy(true)
    try {
      const { leads } = await scanList(file)
      if (!leads.length) onError('No street addresses found in that photo. Try a closer, straighter shot.')
      else setFound(leads)
    } catch (e) { onError(e.message || 'Couldn’t read the photo.') } finally { setBusy(false); if (input.current) input.current.value = '' }
  }
  return (
    <>
      <button type="button" className="cap-btn" disabled={busy} onClick={() => (hosted ? input.current?.click() : onError('Scanning works in the deployed app.'))} title="Photograph a printed list, a wholesaler’s email, a mailer or a flyer">
        <Icon name="camera" size={16} />{busy ? 'Reading the photo…' : <><span className="ai-star">✦</span> Scan a list</>}
      </button>
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
      {found && <ScanDialog leads={found} onClose={() => setFound(null)} dispatch={dispatch} autoLookup={autoLookup} />}
    </>
  )
}

function ScanDialog({ leads, onClose, dispatch, autoLookup }) {
  const [on, setOn] = useState(() => leads.map(() => true))
  const [source, setSource] = useState('')
  const n = on.filter(Boolean).length
  const add = () => {
    const picked = leads.filter((_, i) => on[i])
    const deals = picked.map((p) => newDeal({ address: p.address, asking: p.asking, source, notes: p.notes, facts: Object.fromEntries(['beds', 'baths', 'sqft'].filter((k) => p[k] != null).map((k) => [k, p[k]])) }))
    for (const deal of deals) dispatch({ type: 'deal/add', deal })
    if (autoLookup) deals.slice(0, LOOKUP_LIMIT).forEach((deal) => lookupAddress(deal.address).then(({ cached, errors, calls, ...data }) => dispatch({ type: 'deal/update', id: deal.id, patch: { lookup: { ...data, cached: !!cached } } })).catch(() => {}))
    notify(`Added ${deals.length} ${deals.length === 1 ? 'lead' : 'leads'}`, () => deals.forEach((d) => dispatch({ type: 'deal/remove', id: d.id })))
  }
  return (
    <Dialog title={`Found ${leads.length} ${leads.length === 1 ? 'property' : 'properties'}`} confirm={n ? `Add ${n} ${n === 1 ? 'lead' : 'leads'}` : 'Add'} onClose={onClose} onConfirm={() => n && add()}>
      <p className="dim small">Check each address against the photo before adding. {autoLookup && n > LOOKUP_LIMIT ? `The first ${LOOKUP_LIMIT} are looked up automatically; look up the rest from each lead.` : ''}</p>
      <ul className="scan-list">
        {leads.map((p, i) => (
          <li key={i}>
            <button type="button" className={`scan-row ${on[i] ? 'on' : ''}`} aria-pressed={on[i]} onClick={() => setOn((o) => o.map((x, j) => (j === i ? !x : x)))}>
              <span className="scan-check">{on[i] && <Icon name="check" size={13} />}</span>
              <span className="scan-main"><b>{p.address}</b><span className="dim small">{[p.asking != null && usd(p.asking), p.beds && `${p.beds} bd`, p.baths && `${p.baths} ba`, p.sqft && `${p.sqft.toLocaleString('en-US')} sq ft`, p.notes].filter(Boolean).join(' · ')}</span></span>
            </button>
          </li>
        ))}
      </ul>
      <Select label="Source for these" value={source} onChange={setSource} options={[{ value: '', label: 'None' }, ...SOURCES.map((s) => ({ value: s, label: s }))]} />
    </Dialog>
  )
}
