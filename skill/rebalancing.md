# Out-of-Range Detection & Rebalancing

> Decide when a position needs action and propose a concrete, cost-justified rebalance.
> **Recommend only — never sign or broadcast.** Conventions from `concepts.md`.
> Defaults below are deliberately neutral and configurable.

## 1. Out-of-range detection
A position earns **zero fees** when price leaves `[lower, upper]`. For each position report:
- `inRange = lower ≤ P ≤ upper`
- **distance to nearest edge** as a fraction: `min(P/lower − 1, upper/P − 1)` (negative ⇒ already out)
- severity = idle capital × fee APR foregone (opportunity cost of staying out).
Flag out-of-range, and optionally "near-edge" when distance `< edgeBufferPct` (default 5%).

## 2. Range width — volatility-driven (default)
Set the new half-width from volatility over the planning horizon, in **log space**
(prices are multiplicative):

- Estimate per-period vol with **EWMA** (RiskMetrics `λ = 0.94`).
- Scale to the horizon: `σ_H = σ_period · √(periods_in_horizon)`.
- New range (default `k = 1`, configurable): `[P·e^(−k·σ_H), P·e^(+k·σ_H)]`.

Tighter `k` ⇒ higher fee density but more rebalances + more IL; wider `k` ⇒ the reverse.
Expose `k`, `λ`, horizon, and the vol measure as parameters — don't hard-code a style.

## 3. Rebalance trigger
Recommend a re-center only when **both**:
1. position is **out-of-range** (or near-edge), **and**
2. re-centering is **EV-positive** — expected added fees over the horizon beat the
   round-trip cost (swap slippage+fee, tx, rent).

Otherwise **hold**. If the pool's fee APR can't beat the position's break-even fee APR
(`impermanent-loss.md`), recommend **exit** instead of re-centering.

## 4. EV gate + reference implementation (TypeScript)
```ts
// Per-period EWMA volatility from a price series (oldest → newest). λ=0.94 default.
export function ewmaVol(prices: number[], lambda = 0.94): number {
  if (prices.length < 2) return 0;
  let v = 0;
  for (let i = 1; i < prices.length; i++) {
    const r = Math.log(prices[i] / prices[i - 1]);
    v = i === 1 ? r * r : lambda * v + (1 - lambda) * r * r;
  }
  return Math.sqrt(v); // per sample interval
}

// Scale per-period σ to the horizon, then propose a log-symmetric range around P.
export function suggestRange(P: number, sigmaPeriod: number, periodsInHorizon: number, k = 1) {
  const sigmaH = sigmaPeriod * Math.sqrt(periodsInHorizon);
  return { lower: P * Math.exp(-k * sigmaH), upper: P * Math.exp(k * sigmaH), sigmaH };
}

// EV of re-centering now vs holding an out-of-range (fee-idle) position.
export function rebalanceEV(p: {
  value: number;        // position value, quote
  feeApr: number;       // in-range fee APR, fraction (e.g. 0.30)
  horizonYears: number; // planning horizon
  swapValue: number;    // value swapped to reach the new ratio
  swapFee: number;      // swap fee + slippage, fraction (e.g. 0.001)
  txCost?: number;      // tx + rent in quote (tiny on Solana)
}) {
  const expectedAddedFees = p.feeApr * p.value * p.horizonYears;
  const roundTripCost = p.swapValue * p.swapFee + (p.txCost ?? 0);
  const ev = expectedAddedFees - roundTripCost;
  return { ev, expectedAddedFees, roundTripCost, recommend: ev > 0 };
}
```
> Refinement (TODO): weight `expectedAddedFees` by expected **time-in-range** (wider
> ranges stay in range longer); estimate it from `σ_H` and `k` via a normal-exit
> approximation. Add unit tests on a known price path before shipping.

## 5. Output contract
Never broadcast. Emit:
`current state (in/out, distance, IL, fee APR) → verdict {rebalance | hold | exit} →
proposed range [lower, upper] → expected added fees → round-trip cost → net EV →
the unsigned transaction(s) for the user to review and sign.`
