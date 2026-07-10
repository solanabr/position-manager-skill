/**
 * IL-vs-HODL + fee-APR backtest for a concentrated-liquidity range.
 *
 * Pure compute: feed a price/volume series, get net P&L vs HODL and the
 * break-even range width. No network, no SDK, fully unit-testable.
 *
 * MATH (token A priced in token B; d = priceEnd / priceStart):
 *   Constant-product (full-range) IL multiple vs HODL:
 *       IL_cp = 2 * sqrt(d) / (1 + d) - 1            (<= 0)
 *   Concentrated range [pLow, pHigh] with current price p:
 *     Uniswap-v3 style virtual reserves clamp value accumulation to the
 *     sqrt-price band [sqrt(pLow), sqrt(pHigh)]. Position value (in B) for L:
 *       p <= pLow :  V = L * (1/sqrt(pLow) - 1/sqrt(pHigh)) * p
 *       p >= pHigh:  V = L * (sqrt(pHigh) - sqrt(pLow))
 *       else      :  V = L * (2*sqrt(p) - sqrt(pLow) - p/sqrt(pHigh))
 *   IL_conc = V_lp(pEnd) / V_hodl(pEnd) - 1, where V_hodl holds the initial
 *   token split at p0 (no rebalancing).
 *
 * Fees: each step's volume in-range earns feeBps of notional, pro-rated by
 * this position's share of active liquidity (activeShare). Out-of-range steps
 * earn zero (concentrated LP only earns while price is inside the band).
 */

export interface PricePoint {
  /** Unix seconds. */
  t: number;
  /** Price of token A in token B. */
  price: number;
  /** Pool volume for the interval ending at t, denominated in token B. */
  volume: number;
}

export interface BacktestParams {
  series: PricePoint[];
  /** Range lower price (token B per token A). */
  pLow: number;
  /** Range upper price. */
  pHigh: number;
  /** Initial deposit value denominated in token B. */
  depositValue: number;
  /** Pool fee tier in basis points (e.g. 30 = 0.30%). */
  feeBps: number;
  /** This position's fraction of active in-range liquidity (0..1). Default 1. */
  activeShare?: number;
}

export interface BacktestResult {
  /** Final LP value in token B (principal + fees). */
  lpValue: number;
  /** Final HODL value in token B (initial split held). */
  hodlValue: number;
  /** Fees earned over the series, in token B. */
  feesEarned: number;
  /** Impermanent loss vs HODL as a fraction (negative = loss). */
  ilFraction: number;
  /** Net P&L vs HODL in token B: (lpValue - hodlValue). */
  netVsHodl: number;
  /** Annualized fee APR over the series duration (fraction, e.g. 0.42). */
  feeApr: number;
  /** Fraction of steps the price stayed in range (0..1). */
  inRangeFraction: number;
  /** Symmetric break-even half-width w where fees offset IL (fraction, e.g. 0.18). */
  breakEvenWidth: number;
}

const sqrt = Math.sqrt;

/** Liquidity L for a deposit value V at price p within band [pLow, pHigh]. */
function liquidityForValue(V: number, p: number, pLow: number, pHigh: number): number {
  const valuePerL = lpValueInB(1, p, pLow, pHigh);
  return valuePerL > 0 ? V / valuePerL : 0;
}

/** Value (in token B) of liquidity L at price p, clamped to the band. */
function lpValueInB(L: number, p: number, pLow: number, pHigh: number): number {
  const sL = sqrt(pLow);
  const sH = sqrt(pHigh);
  if (p <= pLow) return L * (1 / sL - 1 / sH) * p;
  if (p >= pHigh) return L * (sH - sL);
  return L * (2 * sqrt(p) - sL - p / sH);
}

/** Full-range constant-product IL multiple vs HODL (Math reference). */
export function constantProductIl(d: number): number {
  return (2 * sqrt(d)) / (1 + d) - 1;
}

/**
 * Backtest a concentrated range over a price/volume series.
 * Returns net P&L vs HODL, fee APR, and the symmetric break-even width.
 */
export function backtestRange(params: BacktestParams): BacktestResult {
  const { series, pLow, pHigh, depositValue, feeBps } = params;
  if (series.length === 0) throw new Error("backtestRange: empty series");
  if (!(pLow > 0 && pHigh > pLow)) throw new Error("backtestRange: require 0 < pLow < pHigh");
  if (depositValue <= 0) throw new Error("backtestRange: depositValue must be > 0");
  const activeShare = params.activeShare ?? 1;

  const p0 = series[0].price;
  const L = liquidityForValue(depositValue, p0, pLow, pHigh);

  // HODL baseline: split deposit at p0 into the same A/B amounts the LP starts
  // with, then hold. amountA (in A) and amountB (in B) from CLMM reserves.
  const sL = sqrt(pLow), sH = sqrt(pHigh), s0 = Math.min(Math.max(sqrt(p0), sL), sH);
  const amountA = L * (1 / s0 - 1 / sH); // token A units
  const amountB = L * (s0 - sL);         // token B units

  let feesEarned = 0;
  let inRangeSteps = 0;
  for (let i = 1; i < series.length; i++) {
    const { price, volume } = series[i];
    const inRange = price >= pLow && price < pHigh;
    if (inRange) {
      inRangeSteps++;
      feesEarned += volume * (feeBps / 10_000) * activeShare;
    }
  }
  const inRangeFraction = series.length > 1 ? inRangeSteps / (series.length - 1) : 0;

  const pEnd = series[series.length - 1].price;
  const lpPrincipal = lpValueInB(L, pEnd, pLow, pHigh);
  const lpValue = lpPrincipal + feesEarned;
  const hodlValue = amountA * pEnd + amountB;

  const ilFraction = hodlValue > 0 ? lpPrincipal / hodlValue - 1 : 0;
  const netVsHodl = lpValue - hodlValue;

  const durSec = series[series.length - 1].t - series[0].t;
  const years = durSec > 0 ? durSec / (365 * 24 * 3600) : 0;
  const feeApr = years > 0 && depositValue > 0 ? feesEarned / depositValue / years : 0;

  const breakEvenWidth = solveBreakEvenWidth(params, p0);

  return {
    lpValue,
    hodlValue,
    feesEarned,
    ilFraction,
    netVsHodl,
    feeApr,
    inRangeFraction,
    breakEvenWidth,
  };
}

/**
 * Symmetric break-even half-width: the w (as a fraction of p0) for a band
 * [p0*(1-w), p0*(1+w)] at which net P&L vs HODL crosses zero over this series.
 * Bisection on netVsHodl(w); returns the tightest w >= 1e-3 that breaks even,
 * or NaN if the position never breaks even within the search bounds.
 */
function solveBreakEvenWidth(params: BacktestParams, p0: number): number {
  const net = (w: number): number => {
    const r = backtestRangeNoBreakEven({
      ...params,
      pLow: p0 * (1 - w),
      pHigh: p0 * (1 + w),
    });
    return r.netVsHodl;
  };
  let lo = 1e-3, hi = 0.99;
  const fLo = net(lo), fHi = net(hi);
  if (fLo === 0) return lo;
  if (fLo > 0) return lo; // already profitable at the tightest band
  if (fHi < 0) return NaN; // never breaks even within search bounds
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    const fm = net(mid);
    if (Math.abs(fm) < 1e-9) return mid;
    if (fm < 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Same as backtestRange but without the recursive break-even solve. */
function backtestRangeNoBreakEven(params: BacktestParams): { netVsHodl: number } {
  const { series, pLow, pHigh, depositValue, feeBps } = params;
  const activeShare = params.activeShare ?? 1;
  if (!(pLow > 0 && pHigh > pLow)) return { netVsHodl: -Infinity };

  const p0 = series[0].price;
  const L = liquidityForValue(depositValue, p0, pLow, pHigh);
  const sL = sqrt(pLow), sH = sqrt(pHigh), s0 = Math.min(Math.max(sqrt(p0), sL), sH);
  const amountA = L * (1 / s0 - 1 / sH);
  const amountB = L * (s0 - sL);

  let feesEarned = 0;
  for (let i = 1; i < series.length; i++) {
    const { price, volume } = series[i];
    if (price >= pLow && price < pHigh) feesEarned += volume * (feeBps / 10_000) * activeShare;
  }
  const pEnd = series[series.length - 1].price;
  const lpValue = lpValueInB(L, pEnd, pLow, pHigh) + feesEarned;
  const hodlValue = amountA * pEnd + amountB;
  return { netVsHodl: lpValue - hodlValue };
}
