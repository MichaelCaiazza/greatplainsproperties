// Learn: how Great Plains Properties works, the math behind every number, the stages, the smart features, gestures and keys, and
// what's new. Signal's Reference, for deals. The tour replays from the top.
import React from 'react'
import { useStore } from '../../state/store.jsx'
import { ASSUMPTIONS, DEFAULTS, STAGE_DEFS, stagesFor, SMART } from '../../model/schema.js'
import { VERSION, CHANGELOG } from '../../model/version.js'
import { PageHead, Starred } from '../components/ui.jsx'
import { MOD } from '../components/Search.jsx'
import { startTour } from '../components/Tour.jsx'

const Sec = ({ title, children }) => <section className="learn-sec"><h2 className="group-h">{title}</h2><div className="learn-body">{children}</div></section>
const road = (s) => stagesFor(s).map((x) => STAGE_DEFS[x].label).join(' → ')
// 200 + '$/mo' → '$200 a month'; 8 + '%' → '8%'; 4 + 'mo' → '4 mo'.
const show = (v, u = '') => {
  if (u.startsWith('$')) { const rest = u.slice(1).replace('/mo', ' a month').replace('/sqft', ' per sq ft'); return `$${Number(v).toLocaleString('en-US')}${rest}` }
  return u.startsWith('%') ? `${v}${u}` : `${v} ${u}`.trim()
}

export default function Learn() {
  const { state } = useStore()
  const a = { ...DEFAULTS, ...state.settings.assumptions }
  return (
    <div className="page learn">
      <PageHead title="Learn" />
      <div className="learn-hero">
        <div><h2>How Great Plains Properties works</h2><p className="dim">Version {VERSION}. The method, the math, and every shortcut.</p></div>
        <button type="button" className="btn primary" onClick={startTour}>Take the tour</button>
      </div>

      <Sec title="The method">
        <p>Every address gets underwritten four ways the moment it has numbers. For each way out, Great Plains Properties finds the <b>max offer</b>: the most you could pay and still meet your criteria. The strategy that can pay the most is the best use of the property, and the deal meets your criteria when the price is at or under it.</p>
        <div className="learn-steps">
          <span><b>Capture</b>an address, the asking price, where it came from</span><i>→</i>
          <span><b>Look up</b>value, rent, taxes and the house itself</span><i>→</i>
          <span><b>Underwrite</b>four max offers, the best one leads</span><i>→</i>
          <span><b>Execute</b>offer, contract, then the stages for the selected strategy</span>
        </div>
      </Sec>

      <Sec title="The verdict">
        <table className="ltable"><tbody>
          <tr><td><span className="chip good">Meets criteria</span></td><td>The price is at or under the best max offer.</td></tr>
          <tr><td><span className="chip warn">Above max offer</span></td><td>Over the best max offer by less than 15%: worth an offer at the max.</td></tr>
          <tr><td><span className="chip bad">Below criteria</span></td><td>More than 15% over, or no strategy meets your criteria at any price.</td></tr>
          <tr><td><span className="chip quiet">Pending data</span></td><td>No ARV or rent yet. Look it up or type them in.</td></tr>
        </tbody></table>
      </Sec>

      <Sec title="The four strategies">
        <p className="dim small">With your current investment criteria. Change them in Settings › Investment criteria.</p>
        <table className="ltable"><tbody>
          <tr><td><b>BRRRR</b></td><td>Buy, rehab, rent, refinance. The new loan pays off any short-term loan and gives your cash back, and stops there: never more than {a.refiLtv}% of ARV (the lender’s limit). Borrowing more would only raise the payment, so the spare borrowing power is shown instead. Meets criteria when cash flow after the new loan is at least ${a.cashFlowTarget}/mo and no more than ${a.maxCashLeft.toLocaleString('en-US')} stays in the deal. A lower price means less to borrow back, so a better cash flow.</td></tr>
          <tr><td><b>Buy &amp; hold</b></td><td>{a.holdDownPct}% down on a {a.loanTerm}-year loan at {a.loanRate}%. Cash flow at least ${a.cashFlowTarget}/mo and cash-on-cash at least {a.cocTarget}%.</td></tr>
          <tr><td><b>Flip</b></td><td>Rehab for {a.rehabMonths} months, sell in {a.monthsToSell} more, {a.sellingPct}% to sell. Profit at least ${a.flipProfitTarget.toLocaleString('en-US')} after every holding and selling cost.</td></tr>
          <tr><td><b>Wholesale</b></td><td>A cash buyer pays {a.buyerPct}% of ARV less the rehab. Your fee is that minus your contract price: at least ${a.assignFeeTarget.toLocaleString('en-US')}.</td></tr>
        </tbody></table>
        <p>Holding costs count taxes, insurance, utilities while vacant, and the interest on a short-term loan when you don’t pay cash. The stress test reruns the selected strategy with one thing going wrong at a time (rent, vacancy, rate, appraisal, rehab), then all of them together.</p>
      </Sec>

      <Sec title="Stages">
        <p>Every deal starts <b>{road(null)}</b>. After the contract, the stages depend on the selected strategy:</p>
        <table className="ltable"><tbody>
          <tr><td><b>BRRRR</b></td><td>{stagesFor('brrrr').slice(4).map((x) => STAGE_DEFS[x].label).join(' → ')}</td></tr>
          <tr><td><b>Buy &amp; hold</b></td><td>{stagesFor('hold').slice(4).map((x) => STAGE_DEFS[x].label).join(' → ')}</td></tr>
          <tr><td><b>Flip</b></td><td>{stagesFor('flip').slice(4).map((x) => STAGE_DEFS[x].label).join(' → ')}</td></tr>
          <tr><td><b>Wholesale</b></td><td>{stagesFor('wholesale').slice(4).map((x) => STAGE_DEFS[x].label).join(' → ')}</td></tr>
        </tbody></table>
        <p>The deal page shows its stages as a track, with one button for the next step: <b>Make offer</b>, <b>Offer accepted</b>, <b>Close on purchase</b>, <b>Mark rented</b>, <b>List for sale</b>, <b>Sold</b> and so on. Each step asks for the number that just became real (the offer price, the contract price and closing date, the rent, the sale price) and fills it in for you. The strategy is chosen when the offer is accepted. Click a stage on the track to jump to it, and every move can be undone. <b>Kill deal</b> takes a deal out of play (with an optional reason) without deleting anything; a killed lead goes under Leads › Killed, a deal killed in the pipeline under Pipeline › Killed, and <b>Restore</b> puts it back at the stage it left.</p>
        <p><b>Insights</b> on Leads and Pipeline chart what's coming in, where it comes from, how deals convert stage to stage, how long each stage takes, and the closings and offers coming up. Fold them away with the Insights heading.</p>
        <p>The <b>Analysis</b> card holds everything the numbers say about a deal: pick a strategy along its top (or <b>All four</b> to compare them side by side), and the verdict, the max offer, any warnings, the targets, every number and <b>If things go worse</b> are all for that strategy. The strategy can change freely until the contract, when it sets the stages.</p>
        <p><b>Deal report</b>, at the top of a deal, makes a one-page summary of the selected strategy in the GPP brand, the way you’d present it to an investor: the property, the numbers that strategy runs on, its return, what happens if things go worse, the rehab scope and the comps (rentals for buy &amp; hold). No max offers, other strategies, notes or internal verdicts. Print it or choose Save as PDF. Export CSV still has everything.</p>
        <p><b>Financing request</b>, also at the top of a deal, makes a one-page sheet for a lender or private investor to quote a loan from: the property, the borrower, the loan you’re asking for with its loan-to-cost, loan-to-ARV and DSCR, the deal’s numbers, the exit and the rehab scope, and a blank Lender quote box for rate, points, term, fees and the rest. A flip asks for a fix-and-flip loan, a BRRRR for a bridge loan and then the DSCR refinance, a buy &amp; hold for a 30-year rental loan; amounts start from common lender limits (90% of the price plus the rehab, no more than 70% of ARV) and you can change them first. Your name, phone and email come from Settings › Reports.</p>
        <p><b>Scope of work</b>, at the bottom of a deal’s rehab scope, makes a document for contractors to bid on: every item to refresh or replace with the work spelled out, grouped by area, with rough quantities and your notes per line, how to get in and the schedule, standard job terms (permits, insurance, cleanup, change orders, draws with lien waivers) and a bid block to sign. Your budget stays off it unless you turn it on.</p>
        <p><b>Estimate taxes and insurance</b>, under a deal’s Numbers, works like DealDesk’s, for Kansas. Property tax is the market value × 11.5% × the mill levy ÷ 1,000: enter the mills from the tax bill (or let the county record supply them) and it shows the current county bill, the tax at your purchase price, and the tax after rehab at the ARV. Kansas reappraises every year, so a rental you keep ends up at the ARV figure. Insurance uses Kansas average premiums for the dwelling coverage (blank uses the ARV). <b>Use</b> puts a figure in the deal. Both are placeholders for the real bill and a landlord policy quote.</p>
        <p><b>Drive folder</b>, next to the quick links on a deal, opens that property’s own folder of documents. Tap <b>+ Drive folder</b> once to paste the folder’s link (Google Drive, or any https link such as Dropbox or OneDrive); the pencil beside it changes or removes it.</p>
        <p>As each number becomes real (the purchase price, the rehab, the rent, the appraisal or the sale) put it under <b>Actuals</b>. Actuals replace estimates everywhere, and show how far off the projection was.</p>
      </Sec>

      <Sec title={<><span className="ai-star">✦</span> Smart features</>}>
        <p>Anything marked <span className="ai-star">✦</span> is the app working for you. Switch each one in Settings › Smart features.</p>
        <table className="ltable"><tbody>
          {SMART.map(([k, l, about]) => <tr key={k}><td><b><Starred text={l} /></b></td><td>{about}</td></tr>)}
          <tr><td><b><Starred text="✦ Rehab estimator" /></b></td><td>On a deal’s Numbers: light, medium or heavy, at your $/sq ft, plus {a.oldHousePct}% for a house built before 1960.</td></tr>
          <tr><td><b><Starred text="✦ Rehab scope" /></b></td><td>Add photos to a deal and the AI marks the room, each item it sees (cabinets, counters, flooring, bath, roof…) and its condition: good, refresh or replace. Each line is priced from your cost table in Settings, sized from the house, plus {a.rehabContingency}% contingency. Change any line, then use the total as the rehab budget. Roof, foundation, wiring, plumbing and the sewer line stay on a verify list.</td></tr>
          <tr><td><b><Starred text="✦ What the comps say" /></b></td><td>Against the sold comps: a missing bathroom or bedroom the comps pay for (with the cost and the ARV it adds), an ARV no comp supports, finishes a rental won’t earn back, and the kitchen and baths a flip has to win on.</td></tr>
          <tr><td><b><Starred text="✦ Say a lead" /></b></td><td>Under Add lead: tap, say the address, the asking price and anything worth noting (“1427 North Sample Avenue, Wichita, asking 79 thousand, needs a roof”), tap Stop. The add bar fills in for you to check, then Add. Up to a minute.</td></tr>
          <tr><td><b><Starred text="✦ Scan a list" /></b></td><td>Photograph a printed list, a wholesaler’s email, a mailer or a flyer. Every property with a street address comes back to check off and add in one go, with a source for the batch.</td></tr>
          <tr><td><b><Starred text="✦ Deal review" /></b></td><td>An AI second opinion: risks, due diligence and the next step. The figures stay the analysis engine’s.</td></tr>
          <tr><td><b><Starred text="✦ Offer letter" /></b></td><td>An offer email at your max offer, ready to copy. With AI on, it’s refined using your notes.</td></tr>
        </tbody></table>
      </Sec>

      <Sec title="Gestures and keys">
        <table className="ltable"><tbody>
          <tr><td><b>Swipe a lead</b></td><td>Right to advance it to the pipeline, left to kill it. Undo shows for six seconds.</td></tr>
          <tr><td><b>Swipe a pipeline card</b></td><td>Right for the next stage, left back one. On a computer, drag it between columns.</td></tr>
          <tr><td><b>Back</b></td><td>The phone’s back gesture or the browser’s back closes what’s open first, then goes back a page. Installed on a phone, swipe in from the left edge.</td></tr>
          <tr><td><kbd>N</kbd></td><td>Add a lead from anywhere.</td></tr>
          <tr><td><kbd>{MOD}F</kbd> or <kbd>/</kbd></td><td>Search every deal. Press {MOD}F again inside Search for the browser’s own find.</td></tr>
          <tr><td><kbd>?</kbd></td><td>Open Learn.</td></tr>
          <tr><td><kbd>Esc</kbd></td><td>Close a list, a dialog or search.</td></tr>
        </tbody></table>
      </Sec>

      <Sec title="Assumptions">
        <table className="ltable"><tbody>
          {ASSUMPTIONS.map((x) => <tr key={x.key}><td>{x.label}</td><td>{show(a[x.key], x.unit)}{state.settings.assumptions[x.key] != null ? <span className="dim"> (yours; default {show(DEFAULTS[x.key], x.unit)})</span> : ''}{x.tip ? <span className="dim"> · {x.tip}</span> : ''}</td></tr>)}
        </tbody></table>
      </Sec>

      <Sec title="What’s new">
        <ul className="changelog">{CHANGELOG.map(([v, d, t]) => <li key={v}><b>{v}</b> <span className="dim">{d}</span> · {t}</li>)}</ul>
      </Sec>
    </div>
  )
}
