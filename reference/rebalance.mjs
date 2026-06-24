// Rebalancing helpers. Pure functions, zero deps.
// Runnable reference for the TS snippets in skill/rebalancing.md.

/** Per-period EWMA volatility from a price series (oldest -> newest). RiskMetrics lambda. */
export function ewmaVol(prices, lambda = 0.94) {
  if (prices.length < 2) return 0;
  let v = 0;
  for (let i = 1; i < prices.length; i++) {
    const r = Math.log(prices[i] / prices[i - 1]);
    v = i === 1 ? r * r : lambda * v + (1 - lambda) * r * r;
  }
  return Math.sqrt(v);
}

/** Log-symmetric range around P, width k * sigma scaled to the horizon. */
export function suggestRange(P, sigmaPeriod, periodsInHorizon, k = 1) {
  const sigmaH = sigmaPeriod * Math.sqrt(periodsInHorizon);
  return { lower: P * Math.exp(-k * sigmaH), upper: P * Math.exp(k * sigmaH), sigmaH };
}

/** EV of re-centering now vs holding an out-of-range (fee-idle) position. */
export function rebalanceEV({ value, feeApr, horizonYears, swapValue, swapFee, txCost = 0 }) {
  const expectedAddedFees = feeApr * value * horizonYears;
  const roundTripCost = swapValue * swapFee + txCost;
  const ev = expectedAddedFees - roundTripCost;
  return { ev, expectedAddedFees, roundTripCost, recommend: ev > 0 };
}
