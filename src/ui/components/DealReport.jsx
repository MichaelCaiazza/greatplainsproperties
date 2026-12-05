// The one-page deal report in the GPP brand, for print or Save as PDF. Hidden on screen; while printing it's the
// only thing on the page. The content comes from src/model/report.js.
import React, { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { usd } from '../../model/fmt.js'
import { tilesAround } from '../../model/osm.js'

const shortDate = (d) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : '')

// Print one sheet: mount it as the only thing on the printed page, wait for its images and fonts, open the print
// dialog (Save as PDF), and clean up after. The page title becomes the suggested file name.
export function PrintSheet({ fileName, onDone, children }) {
  const root = useRef(null)
  useEffect(() => {
    const title = document.title
    let done = false
    const finish = () => { if (done) return; done = true; document.title = title; document.body.classList.remove('printing'); onDone() }
    document.title = fileName
    document.body.classList.add('printing')
    window.addEventListener('afterprint', finish, { once: true })
    const imgs = [...(root.current?.querySelectorAll('img') || [])]
    const ready = Promise.race([Promise.all(imgs.map((i) => (i.complete ? null : i.decode().catch(() => null)))), new Promise((r) => setTimeout(r, 6000))])
    const fonts = document.fonts?.ready || Promise.resolve()
    // A picture that may not exist (no Street View there, or not set up) is left off rather than printed broken.
    const dropMissing = () => root.current?.querySelectorAll('[data-optional]').forEach((el) => { const i = el.querySelector('img'); if (!i || !i.complete || !i.naturalWidth) { el.style.display = 'none'; el.parentElement?.classList.add('solo') } })
    Promise.all([ready, fonts]).then(() => { dropMissing(); setTimeout(() => { try { window.print() } catch {} ; if (!('onafterprint' in window)) finish() }, 60) })
    const guard = setTimeout(finish, 120000)
    return () => { clearTimeout(guard); window.removeEventListener('afterprint', finish); document.title = title; document.body.classList.remove('printing') }
  }, [])
  return createPortal(<article ref={root} className="print-report" aria-hidden="true">{children}</article>, document.body)
}

export function SheetHead({ kicker, date }) {
  return (
    <header className="rp-head">
      <img src="/brand/logo-green.png" alt="Great Plains Properties" className="rp-logo" />
      <div className="rp-meta"><span className="rp-kicker">{kicker}</span><span>{date}</span></div>
    </header>
  )
}

// Where the property sits: OpenStreetMap tiles around it with a pin, credited as OpenStreetMap's policy asks.
export function LocationMap({ lat, lng, zoom = 15 }) {
  const tiles = tilesAround(lat, lng, zoom, 360, 140)
  if (!tiles.length) return null
  return (
    <figure className="rp-map">
      {tiles.map((t) => <img key={t.key} src={t.src} alt="" style={{ left: `calc(50% + ${t.dx}px)`, top: `calc(50% + ${t.dy}px)` }} />)}
      <span className="rp-pin" />
      <figcaption>© OpenStreetMap contributors</figcaption>
    </figure>
  )
}

export default function DealReport({ data, photos = [], streetView = null, coords = null, onDone }) {
  const d = data
  const rent = d.comps.kind === 'rent'
  return (
    <PrintSheet fileName={d.fileName} onDone={onDone}>
      <SheetHead kicker={`${d.strategy.label} summary`} date={d.date} />

      <section className="rp-title">
        <h1>{d.street}</h1>
        <p>{[d.place, ...d.facts].filter(Boolean).join('  ·  ')}</p>
      </section>

      {(streetView || Number.isFinite(coords?.lat)) && (
        <div className={`rp-hero ${streetView ? '' : 'solo'}`}>
          {streetView && <figure className="rp-street" data-optional><img src={streetView} alt="" /><figcaption>Street View © Google</figcaption></figure>}
          {Number.isFinite(coords?.lat) && <LocationMap lat={coords.lat} lng={coords.lng} />}
        </div>
      )}

      {photos.length > 0 && <div className={`rp-photos n${photos.length}`}>{photos.map((src) => <img key={src} src={src} alt="" />)}</div>}

      {d.figures.length > 0 && (
        <dl className="rp-figures" style={{ gridTemplateColumns: `repeat(${d.figures.length}, 1fr)` }}>
          {d.figures.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}
        </dl>
      )}

      <section className="rp-plan">
        <div>
          <span className="rp-kicker">{d.strategy.label} · {d.strategy.long}</span>
          <p>{d.headline}</p>
        </div>
        {d.result && <div className="rp-max"><span>{d.result.label}</span><b>{d.result.value}</b>{d.result.sub && <em>{d.result.sub}</em>}</div>}
      </section>

      {d.ready && (
        <div className="rp-cols">
          <section>
            <h2>The numbers</h2>
            <dl className="rp-metrics">{d.metrics.map((m) => <div key={m.label}><dt>{m.label}</dt><dd>{m.value}</dd></div>)}</dl>
          </section>
          {d.stress.length > 0 && (
            <section>
              <h2>If things go worse</h2>
              <dl className="rp-metrics rp-stress">{d.stress.map((t) => <div key={t.label} className={t.label.startsWith('All') ? 'all' : ''}><dt>{t.label}</dt><dd>{t.value}<span className={t.holds ? 'ok' : 'no'}>{t.holds ? 'Holds' : 'Misses'}</span></dd></div>)}</dl>
              <p className="rp-note">Holds: still meets the return target.</p>
            </section>
          )}
        </div>
      )}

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

      {d.comps.list.length > 0 && (
        <section className="rp-block">
          <h2>{rent ? 'Comparable rentals' : 'Comparable sales'}{d.comps.range && <span className="rp-h-note">{d.comps.range}</span>}</h2>
          <table className="rp-table">
            <thead><tr><th>Address</th><th className="num">{rent ? 'Rent' : 'Sold'}</th><th className="num">Bd / Ba</th><th className="num">Sq ft</th>{!rent && <th className="num">$/sq ft</th>}<th className="num">Distance</th>{!rent && <th className="num">Date</th>}</tr></thead>
            <tbody>
              {d.comps.list.map((c) => (
                <tr key={c.address + c.price}><td>{c.address}</td><td className="num">{rent ? `${usd(c.price)}/mo` : usd(c.price)}</td><td className="num">{c.bedBath}</td><td className="num">{c.sqft ? c.sqft.toLocaleString('en-US') : ''}</td>{!rent && <td className="num">{c.perSqft ? usd(c.perSqft) : ''}</td>}<td className="num">{c.distance}</td>{!rent && <td className="num">{shortDate(c.date)}</td>}</tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <footer className="rp-foot">
        <span>Great Plains Properties LLC  ·  Wichita, Kansas</span>
        <span>Projections for discussion. Not an appraisal, an offer or a guarantee of returns.</span>
      </footer>
    </PrintSheet>
  )
}
