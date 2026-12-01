// Pieces about a deal that more than one page shows.
import React, { useMemo, useState } from 'react'
import { analyze, VERDICTS } from '../../model/analyze.js'
import { lookupAddress } from '../../storage/api.js'
import { useStore } from '../../state/store.jsx'
import { Chip, Icon } from './ui.jsx'

export function useAnalysis(deal) {
  const { state } = useStore()
  return useMemo(() => (deal ? analyze(deal, state.settings) : null), [deal, state.settings])
}

const TONE = { works: 'good', negotiate: 'warn', no: 'bad', incomplete: 'quiet' }
export function VerdictChip({ verdict }) {
  return <Chip tone={TONE[verdict]}>{VERDICTS[verdict].label}</Chip>
}
export const verdictTone = (v) => TONE[v]


// Look an address up and keep the result on the deal. Returns [run, busy, message].
export function useLookup(deal) {
  const { dispatch } = useStore()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const run = async (force = false) => {
    if (!deal.address) { setMsg({ tone: 'bad', text: 'Add an address first.' }); return }
    setBusy(true); setMsg(null)
    try {
      const r = await lookupAddress(deal.address, force)
      const { cached, errors, calls, ...data } = r
      dispatch({ type: 'deal/update', id: deal.id, patch: { lookup: { ...data, cached: !!cached } } })
      setMsg(errors?.length ? { tone: 'warn', text: errors[0] } : { tone: 'quiet', text: cached ? 'From a lookup in the last 30 days, no call used.' : `Looked up. ${calls} calls used this month.` })
    } catch (e) {
      setMsg({ tone: 'bad', text: e.body?.needsKey ? 'Add your RentCast key in Settings to look addresses up.' : e.message })
    } finally { setBusy(false) }
  }
  return [run, busy, msg]
}

export function LookupButton({ deal, small }) {
  const [run, busy, msg] = useLookup(deal)
  return (
    <span className="lookup-btn">
      <button type="button" className={`btn ${small ? 'sm' : ''}`} disabled={busy} onClick={(e) => { e.stopPropagation(); run(!!deal.lookup) }}>
        <Icon name={deal.lookup ? 'refresh' : 'search'} size={15} />{busy ? 'Looking up…' : deal.lookup ? 'Refresh' : 'Look up'}
      </button>
      {msg && <span className={`note ${msg.tone}`}>{msg.text}</span>}
    </span>
  )
}
