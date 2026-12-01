// The financing request: first a card to set the loan(s) you're asking for (prefilled for the strategy), then one
// printed page in the GPP brand for a lender or private investor to quote from. Content: src/model/financing.js.
import React, { useState } from 'react'
import { usd } from '../../model/fmt.js'
import { LOAN_TYPES, defaultRequests, financingData } from '../../model/financing.js'
import { Dialog, NumField, Select } from './ui.jsx'
import { PrintSheet, SheetHead } from './DealReport.jsx'

const pct = (n) => (n == null ? '—' : `${n.toFixed(1)}%`)
const val = (label, v) => (v == null ? '—' : /LTV|Loan-to|DSCR/.test(label) ? (label.startsWith('DSCR') ? v.toFixed(2) : pct(v)) : usd(v))

export function FinancingDialog({ deal, a, strategy, contact, onClose, onPrint }) {
  const [reqs, setReqs] = useState(() => defaultRequests(deal, a, strategy))
  const set = (i, k) => (v) => setReqs((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)))
  const missingContact = !contact?.name || !(contact?.phone || contact?.email)
  return (
    <Dialog title="Financing request" confirm="Make the sheet" onClose={onClose} onConfirm={() => onPrint(reqs)}>
      <p className="dim">A one-page sheet a lender or investor can quote from. The amounts below are prefilled from common lender limits for {strategy === 'brrrr' ? 'a BRRRR' : strategy === 'flip' ? 'a flip' : 'a rental'}; change them to what you want to ask for.</p>
      <div className="step-fields">
        {reqs.map((r, i) => (
          <div key={i} className="fin-row">
            <Select label={`Loan ${reqs.length > 1 ? i + 1 : ''}`.trim()} value={r.type} onChange={set(i, 'type')} options={LOAN_TYPES.map((t) => ({ value: t.id, label: t.label }))} />
            <NumField label="Amount" unit="$" value={r.amount} onChange={set(i, 'amount')} />
          </div>
        ))}
      </div>
      {missingContact && <p className="dim small">Add your name and phone or email under Settings › General › Reports so lenders know who to reply to.</p>}
    </Dialog>
  )
}

export default function FinancingSheet({ deal, a, strategy, requests, contact, scope, onDone }) {
  const d = financingData(deal, a, { requests, contact, strategy, scope })
  const who = [d.borrower.name, d.borrower.phone, d.borrower.email].filter(Boolean)
  return (
    <PrintSheet fileName={d.fileName} onDone={onDone}>
      <SheetHead kicker="Financing request" date={d.date} />

      <section className="rp-title">
        <h1>{d.street}</h1>
        <p>{[d.place, ...d.facts].filter(Boolean).join('  ·  ')}</p>
      </section>

      <dl className="rp-figures fin-borrower" style={{ gridTemplateColumns: '1.2fr 1fr 1fr' }}>
        <div><dt>Borrower</dt><dd>{d.borrower.company}</dd></div>
        <div><dt>Contact</dt><dd className="fin-small">{who.length ? who.join('  ·  ') : '—'}</dd></div>
        <div><dt>Plan</dt><dd className="fin-small">{d.strategy}{d.closeOn ? ` · closing ${new Date(d.closeOn + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''}</dd></div>
      </dl>

      {d.loans.map((l) => (
        <section key={l.type} className="rp-plan fin-loan">
          <div>
            <span className="rp-kicker">Requesting · {l.label}</span>
            <p>{l.term}</p>
            <dl className="fin-metrics">{l.rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{val(k, v)}</dd></div>)}</dl>
          </div>
          <div className="rp-max"><span>Loan amount</span><b>{usd(l.amount)}</b></div>
        </section>
      ))}

      {d.loans.some((l) => l.rateNote) && <p className="rp-note fin-ratenote">{d.loans.find((l) => l.rateNote).rateNote}</p>}

      <div className="rp-cols">
        <section>
          <h2>The deal</h2>
          <dl className="rp-metrics">{d.deal.map((x) => <div key={x.label}><dt>{x.label}{x.note && !x.monthly ? <span className="fin-note">{x.note}</span> : null}</dt><dd>{usd(x.value)}{x.monthly ? '/mo' : ''}</dd></div>)}</dl>
        </section>
        <section>
          <h2>Exit</h2>
          <p className="fin-exit">{d.exit}</p>
          {d.scope.length > 0 && <>
            <h2 className="fin-h2">Rehab scope</h2>
            <dl className="rp-metrics">
              {d.scope.slice(0, 6).map((l) => <div key={l.label}><dt>{l.label}<span className="fin-note">{l.condition}</span></dt><dd>{usd(l.amount)}</dd></div>)}
              {d.scope.length > 6 && <div><dt className="fin-note" style={{ marginLeft: 0 }}>{d.scope.length - 6} more items</dt><dd>{usd(d.scope.slice(6).reduce((n, l) => n + l.amount, 0))}</dd></div>}
              {d.scopeTotal != null && <div className="fin-total"><dt>Total with contingency</dt><dd>{usd(d.scopeTotal)}</dd></div>}
            </dl>
          </>}
        </section>
      </div>

      <section className="fin-quote">
        <h2>Lender quote</h2>
        <div className="fin-blanks">
          {['Lender', 'Loan program', 'Loan amount', 'Interest rate', 'Points', 'Term', 'Max LTV / LTC', 'Lender fees', 'Prepayment penalty', 'Draw process', 'Quoted by', 'Date'].map((k) => <div key={k}><span>{k}</span><i /></div>)}
        </div>
      </section>

      <footer className="rp-foot">
        <span>Great Plains Properties LLC  ·  Wichita, Kansas</span>
        <span>Figures are the borrower’s estimates. Please quote rate, points, fees and terms.</span>
      </footer>
    </PrintSheet>
  )
}
