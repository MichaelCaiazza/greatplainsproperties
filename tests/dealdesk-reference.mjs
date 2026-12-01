// DealDesk's engine, copied verbatim from dealdesk-app/src/DealDesk.jsx (Dec 1 2026), as an independent reference for tests/math.test.js.
function monthlyPI(principal, annualRatePct, years) {
  const r = annualRatePct / 100 / 12;
  const n = years * 12;
  if (n <= 0) return 0;
  if (r === 0) return principal / n;
  return (principal * r) / (1 - Math.pow(1 + r, -n));
}
function runCalc(p) {
  const downPayment = p.purchasePrice * (p.downPct / 100);
  const existingLoanPayoff = p.purchasePrice - downPayment;
  const holdingCosts = p.holdingCostMonthly * (p.rehabMonths + p.seasoningMonths);
  const totalCashInvested = downPayment + p.closingCostsBuy + p.rehabBudget + holdingCosts;

  const refiLoanAmount = p.arv * (p.refiLtv / 100);
  const cashOutAtRefi = refiLoanAmount - existingLoanPayoff - p.refiClosingCosts;
  const cashLeftInDeal = totalCashInvested - cashOutAtRefi;

  const refiPI = monthlyPI(refiLoanAmount, p.refiRate, p.refiTerm);

  const mgmtFee = p.rent * (p.mgmtPct / 100);
  const maintenance = p.rent * (p.maintPct / 100);
  const vacancy = p.rent * (p.vacancyPct / 100);
  const capex = p.rent * (p.capexPct / 100);

  const noiMonthly = p.rent - p.taxesMonthly - p.insuranceMonthly - mgmtFee - maintenance - vacancy - capex;
  const noiAnnual = noiMonthly * 12;
  const capRate = p.arv > 0 ? (noiAnnual / p.arv) * 100 : 0;

  const monthlyCashFlow = noiMonthly - refiPI;
  const annualCashFlow = monthlyCashFlow * 12;
  const cocReturn = cashLeftInDeal > 0 ? (annualCashFlow / cashLeftInDeal) * 100 : null;
  const dscr = refiPI > 0 ? noiMonthly / refiPI : null;

  // Break-even occupancy. Management is a percentage of COLLECTED rent, so it falls
  // with vacancy; maintenance and capex are property obligations that don't. Treating
  // management as fixed (the common shortcut) understates break-even.
  const fixedCosts = p.taxesMonthly + p.insuranceMonthly + maintenance + capex + refiPI;
  const collectedShare = 1 - p.mgmtPct / 100;
  const breakEvenOccupancyPct =
    p.rent > 0 && collectedShare > 0 ? (fixedCosts / (p.rent * collectedShare)) * 100 : 0;

  const pass = monthlyCashFlow >= p.targetCashFlow;

  return {
    totalCashInvested, refiLoanAmount, existingLoanPayoff, cashOutAtRefi, cashLeftInDeal,
    refiPI, noiMonthly, noiAnnual, capRate, monthlyCashFlow, annualCashFlow, cocReturn, dscr,
    pass, breakEvenOccupancyPct,
  };
}
export { monthlyPI, runCalc }
