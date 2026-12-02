// Tax and insurance estimators for a deal (like DealDesk's), tuned for Kansas. Pure; shown under Numbers.
//
// Property tax in Kansas: appraised (market) value × 11.5% assessment rate × the local mill levy ÷ 1,000. Counties
// reappraise at market value every year, so after a rehab the bill moves toward the after-repair value: the
// current bill is right for a short flip, the after-repair figure for a rental you keep.
//
// Insurance: premiums climb with dwelling coverage on a fixed base. Fitted to MoneyGeek's Kansas averages (Oct 2026:
// $2,057/yr at $100k of dwelling coverage, $3,714 at $250k, $6,504 at $500k), about $950 a year plus $11.10 per
// $1,000 of coverage. Those are homeowner policies; a landlord (DP-3) policy prices differently, so it's a
// placeholder until a quote.
export const KS_ASSESSMENT = 11.5 // % of appraised value, Kansas residential
export const INS_BASE_YR = 950
export const INS_PER_1K = 11.1
export const INS_SOURCE = 'Kansas averages: about $2,057/yr at $100k of dwelling coverage, $3,714 at $250k, $6,504 at $500k (MoneyGeek, Oct 2026).'

const r10 = (n) => Math.round(n)

// Effective tax rate (% of market value per year) from a mill levy.
export const rateFromMills = (mills) => (mills > 0 ? (KS_ASSESSMENT * mills) / 1000 : null)

// What the county record says: last year's bill, and the rate it implies. RentCast's assessment can be the
// appraised (market) value or the assessed value (11.5% of it); a bill above 6% of it means it's the assessed one.
export function countyRate(property = {}) {
  const bill = property.propertyTaxes > 0 ? property.propertyTaxes : null
  const assess = property.taxAssessment > 0 ? property.taxAssessment : null
  if (!bill || !assess) return { bill, ratePct: null, mills: null, appraised: null }
  const ratio = bill / assess
  if (ratio > 0.06) { // assessed value: bill / assessed = mills / 1000
    const mills = ratio * 1000
    return { bill, ratePct: rateFromMills(mills), mills, appraised: assess / (KS_ASSESSMENT / 100) }
  }
  return { bill, ratePct: ratio * 100, mills: (ratio * 100 * 1000) / KS_ASSESSMENT, appraised: assess }
}

// → { rows: [{ id, label, sub, monthly }], ratePct, rateFrom }
export function taxEstimate({ property = {}, purchase = null, arv = null, mills = null, defaultRatePct = 1.4 }) {
  const county = countyRate(property)
  const ratePct = mills > 0 ? rateFromMills(mills) : county.ratePct ?? defaultRatePct
  const rateFrom = mills > 0 ? `${mills} mills` : county.ratePct != null ? 'the county record' : 'your default rate'
  const rows = []
  if (county.bill) rows.push({ id: 'county', label: 'Current county bill', sub: 'Last year’s taxes, before your purchase or rehab. Right for a short flip.', monthly: r10(county.bill / 12) })
  if (purchase != null) rows.push({ id: 'purchase', label: 'At the purchase price', sub: `${ratePct.toFixed(2)}% of ${usdS(purchase)} once the county reappraises at what you paid.`, monthly: r10((purchase * ratePct) / 1200) })
  if (arv != null) rows.push({ id: 'arv', label: 'After rehab, at ARV', sub: `${ratePct.toFixed(2)}% of ${usdS(arv)}. Kansas reappraises yearly, so a rental you keep ends up here.`, monthly: r10((arv * ratePct) / 1200) })
  return { rows, ratePct, rateFrom, county }
}

// → { monthly, yearly, coverage }
export function insuranceEstimate({ coverage = null, base = INS_BASE_YR, per1k = INS_PER_1K }) {
  if (!(coverage > 0)) return null
  const yearly = base + (coverage / 1000) * per1k
  return { coverage, yearly: r10(yearly), monthly: r10(yearly / 12) }
}

const usdS = (n) => `$${Math.round(n).toLocaleString('en-US')}`
