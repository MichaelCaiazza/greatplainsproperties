// The one-page deal report in the GPP brand, for print or Save as PDF. Hidden on screen; while printing it's the
// only thing on the page. The content comes from src/model/report.js.
import React, { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { usd } from '../../model/fmt.js'

const money = (n, unit) => (n == null ? '—' : unit === '$/mo' ? `${usd(n)}/mo` : usd(n))
const shortDate = (d) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : '')

// Mount → wait for the logo and photos → print → onDone.
export default function DealReport({ data, photos = [], onDone }) {
  const root = useRef(null)
  useEffect(() => {
    const title = document.title
    let done = false
    const finish = () => { if (done) return; done = true; document.title = title; document.body.classList.remove('printing'); onDone() }
    document.title = data.fileName
    document.body.classList.add('printing')
    window.addEventListener('afterprint', finish, { once: true })
    const imgs = [...(root.current?.querySelectorAll('img') || [])]
    const ready = Promise.race([Promise.all(imgs.map((i) => (i.complete ? null : i.decode().catch(() => null)))), new Promise((r) => setTimeout(r, 4000))])
    const fonts = document.fonts?.ready || Promise.resolve()
    Promise.all([ready, fonts]).then(() => { setTimeout(() => { try { window.print() } catch {} ; if (!('onafterprint' in window)) finish() }, 60) })
    const guard = setTimeout(finish, 120000)
    return () => { clearTimeout(guard); window.removeEventListener('afterprint', finish); document.title = title; document.body.classList.remove('printing') }
  }, [])

  const d = data
  return createPortal(
    <article ref={root} className="print-report" aria-hidden="true">
      <header className="rp-head">
        <img src="/brand/logo-green.png" alt="Great Plains Properties" className="rp-logo" />
        <div className="rp-meta"><span className="rp-kicker">Deal summary</span><span>{d.date}</span></div>
      </header>

      <section className="rp-title">
        <h1>{d.street}</h1>
        <p>{[d.place, ...d.facts].filter(Boolean).join('  ·  ')}</p>
      </section>

      {photos.length > 0 && <div className={`rp-photos n${photos.length}`}>{photos.map((src) => <img key={src} src={src} alt="" />)}</div>}

      {d.figures.length > 0 && (
        <dl className="rp-figures">
          {d.figures.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{money(f.value, f.unit)}</dd></div>)}
        </dl>
      )}

      {d.plan && (
        <section className="rp-plan">
          <div>
            <span className="rp-kicker">{d.plan.chosen ? 'Plan' : 'Best fit'} · {d.plan.label}</span>
            {d.plan.headline && <p>{d.plan.headline}</p>}
          </div>
          {d.plan.maxOffer != null && <div className="rp-max"><span>Max offer</span><b>{usd(d.plan.maxOffer)}</b></div>}
        </section>
      )}

      <div className="rp-cols">
        <section>
          <h2>Four ways to run it</h2>
          <table className="rp-table">
            <thead><tr><th>Strategy</th><th className="num">Max offer</th><th>At this price</th></tr></thead>
            <tbody>
              {d.strategies.map((s) => (
                <tr key={s.id} className={s.plan ? 'is-plan' : ''}>
                  <td>{s.label}{s.plan && <span className="rp-tag">{d.plan?.chosen ? 'Plan' : 'Best'}</span>}</td>
                  <td className="num">{s.ready ? (s.maxOffer != null ? usd(s.maxOffer) : 'None') : '—'}</td>
                  <td className="rp-res">{s.result}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="rp-note">Max offer: the highest price at which the strategy still meets its return targets.</p>
        </section>
        {d.metrics.length > 0 && (
          <section>
            <h2>{d.plan?.label} numbers</h2>
            <dl className="rp-metrics">{d.metrics.map((m) => <div key={m.label}><dt>{m.label}</dt><dd>{m.value}</dd></div>)}</dl>
          </section>
        )}
      </div>

      {d.rehab && (
        <section className="rp-block">
          <h2>Rehab scope</h2>
          <dl className="rp-scope">
            {d.rehab.lines.map((l) => <div key={l.label}><dt>{l.label}<span>{l.condition}</span></dt><dd>{usd(l.amount)}</dd></div>)}
            {d.rehab.contingency > 0 && <div className="rp-sub"><dt>Contingency</dt><dd>{usd(d.rehab.contingency)}</dd></div>}
          </dl>
          <div className="rp-scope-total"><span>Total rehab</span><b>{usd(d.rehab.total)}</b></div>
        </section>
      )}

      {d.comps.length > 0 && (
        <section className="rp-block">
          <h2>Comparable sales{d.valueRange && <span className="rp-h-note">Value range {usd(d.valueRange[0])} – {usd(d.valueRange[1])}</span>}</h2>
          <table className="rp-table">
            <thead><tr><th>Address</th><th className="num">Sold</th><th className="num">Bd / Ba</th><th className="num">Sq ft</th><th className="num">$/sq ft</th><th className="num">Distance</th><th className="num">Date</th></tr></thead>
            <tbody>
              {d.comps.map((c) => (
                <tr key={c.address + c.price}><td>{c.address}</td><td className="num">{usd(c.price)}</td><td className="num">{c.bedBath}</td><td className="num">{c.sqft ? c.sqft.toLocaleString('en-US') : ''}</td><td className="num">{c.perSqft ? usd(c.perSqft) : ''}</td><td className="num">{c.distance}</td><td className="num">{shortDate(c.date)}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <footer className="rp-foot">
        <span>Great Plains Properties LLC  ·  Wichita, Kansas</span>
        <span>Estimates for discussion. Not an appraisal or an offer.</span>
      </footer>
    </article>,
    document.body,
  )
}
