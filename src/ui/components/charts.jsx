// Small charts for the dashboards, in plain HTML so they size with the page: columns over time, labeled bars, a
// segmented bar for a whole split into parts. One ink colour for data (the current item in copper); status colours
// only for verdicts, always with a legend. Each mark has a hover/focus tip and an accessible name.
import React, { useState } from 'react'

// Columns: [{ key, label, value, tip }]. The last column (this period) is highlighted.
export function Columns({ data, name, format = (n) => n }) {
  const [hover, setHover] = useState(null)
  const max = Math.max(1, ...data.map((d) => d.value))
  const ticks = niceTicks(max)
  const top = ticks[ticks.length - 1]
  return (
    <div className="ch-cols" role="img" aria-label={`${name}: ${data.map((d) => `${d.label} ${format(d.value)}`).join(', ')}`}>
      <div className="ch-plot">
        {ticks.map((t) => <div key={t} className="ch-grid" style={{ bottom: `${(t / top) * 100}%` }}><span>{format(t)}</span></div>)}
        <div className="ch-bars">
          {data.map((d, i) => (
            <div key={d.key} className={`ch-slot ${i === data.length - 1 ? 'now' : ''} ${hover === i ? 'hover' : ''}`}
              onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} tabIndex={0}
              aria-label={`${d.label}: ${d.tip || format(d.value)}`}>
              <div className="ch-col" style={{ height: d.value ? `max(3px, ${(d.value / top) * 100}%)` : 0 }} />
              {i === data.length - 1 && d.value > 0 && <span className="ch-cap" style={{ bottom: `${(d.value / top) * 100}%` }}>{format(d.value)}</span>}
              {hover === i && <div className="ch-tip" style={{ bottom: `calc(${(d.value / top) * 100}% + 8px)` }}><b>{d.label}</b>{d.tip || format(d.value)}</div>}
            </div>
          ))}
        </div>
      </div>
      <div className="ch-x">{data.map((d, i) => <span key={d.key}>{i % 2 === (data.length - 1) % 2 ? d.label : ''}</span>)}</div>
    </div>
  )
}

// Labeled horizontal bars: [{ key, label, value, text, note, now }]. text is printed at the bar's tip.
export function Bars({ rows, max, name }) {
  const m = max ?? Math.max(1, ...rows.map((r) => r.value))
  return (
    <ul className="ch-hbars" aria-label={name}>
      {rows.map((r) => (
        <li key={r.key} className={r.now ? 'now' : ''} title={r.tip || undefined}>
          <span className="ch-hl">{r.label}</span>
          <span className="ch-track">
            <span className="ch-hbar" style={{ width: r.value ? `max(4px, calc((100% - 40px) * ${r.value / m}))` : 0 }} />
            <span className="ch-hv">{r.text ?? r.value}</span>
          </span>
          {r.note != null && <span className="ch-note">{r.note}</span>}
        </li>
      ))}
    </ul>
  )
}

// A whole split into parts: [{ key, label, value, tone }]. Shares print inside when they fit; the legend names them.
export function Split({ parts, name }) {
  const total = parts.reduce((n, p) => n + p.value, 0)
  if (!total) return null
  return (
    <div className="ch-split">
      <div className="ch-seg" role="img" aria-label={`${name}: ${parts.map((p) => `${p.label} ${p.value}`).join(', ')}`}>
        {parts.filter((p) => p.value).map((p) => {
          const share = p.value / total
          return <span key={p.key} className={`seg tone-${p.tone}`} style={{ flexGrow: p.value }} title={`${p.label}: ${p.value} (${Math.round(share * 100)}%)`}>{share >= 0.14 ? `${Math.round(share * 100)}%` : ''}</span>
        })}
      </div>
      <ul className="ch-legend">
        {parts.map((p) => <li key={p.key}><i className={`sw tone-${p.tone}`} />{p.label}<b>{p.value}</b></li>)}
      </ul>
    </div>
  )
}

function niceTicks(max) {
  const step = max <= 4 ? 1 : max <= 10 ? 2 : max <= 25 ? 5 : max <= 50 ? 10 : Math.pow(10, Math.floor(Math.log10(max))) * (max / Math.pow(10, Math.floor(Math.log10(max))) > 5 ? 2 : 1)
  const out = []
  for (let t = 0; t < max + step; t += step) out.push(t)
  if (out[out.length - 1] < max) out.push(out[out.length - 1] + step)
  return out
}
