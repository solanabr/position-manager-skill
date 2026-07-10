# Cross-DEX Yield Routing

Compare a pair's LP economics across Orca / Raydium / Meteora / Kamino, normalize each
venue's fee convention, and rank by RISK-ADJUSTED net yield (fee APR minus modeled IL).
This leaf RECOMMENDS. It never moves funds. Acting on a recommendation goes through
`rebalancing.md` (simulate-first + typed human confirm).

`yield-compare.ts` exports `compareYields(pair)`.

## Inputs per venue

Pull live pool metrics. Prefer each venue's stats endpoint; fall back to on-chain reads.

| Venue   | Source for fee/TVL/volume                                   |
|---------|------------------------------------------------------------|
| Orca    | `api.orca.so` pools (or whirlpools SDK `fetchWhirlpool`)    |
| Raydium | `api-v3.raydium.io/pools/info/...` (day fee, tvl, volume)   |
| Meteora | `dlmm-api.meteora.ag/pair/all` (fees_24h, tvl, volume_24h)  |
| Kamino  | kliquidity `getStrategySharePrice` delta + vault TVL        |

## Fee convention normalization

Venues quote differently. Normalize ALL to a single `feeApr` (annualized fraction of TVL):

- 24h fees -> APR: `feeApr = fees24h / tvl * 365`.
- Some endpoints already return a `feeApr`/`apr` field; trust it only if you can confirm it
  excludes reward emissions. Strip emissions to compare LP fee economics like-for-like, or
  keep `rewardApr` as a SEPARATE field (emissions are higher-risk / time-limited yield).
- Meteora DLMM fees are bin-based; the pair endpoint's `fees_24h` already aggregates the
  active range, so the same `fees24h/tvl*365` applies.
- Kamino has no per-tx fee field; derive realized APR from share-price growth:
  `feeApr = (sharePriceNow / sharePriceAgo - 1) * (365 / daysElapsed)`.

```ts
export interface VenueYield {
  venue: string;
  pool: string;
  tvlUsd: number;
  volume24hUsd: number;
  feeApr: number;        // fraction, e.g. 0.42 = 42%
  rewardApr: number;     // emissions, kept separate
  modeledIlApr: number;  // see below
  netApr: number;        // feeApr - modeledIlApr (rewards excluded from "net")
  score: number;         // risk-adjusted rank key
}

export interface PairQuery { tokenA: string; tokenB: string; rangeWidthPct?: number; }

export async function compareYields(pair: PairQuery): Promise<VenueYield[]> {
  const venues = await Promise.allSettled([
    fetchOrca(pair), fetchRaydium(pair), fetchMeteora(pair), fetchKamino(pair),
  ]);
  const rows = venues.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  for (const v of rows) {
    v.modeledIlApr = modelIl(v, pair.rangeWidthPct ?? 0.20);
    v.netApr = v.feeApr - v.modeledIlApr;
    v.score = riskAdjust(v);
  }
  return rows.sort((a, b) => b.score - a.score);
}
```

## Modeled IL

For a concentrated range of half-width `w` (fraction, e.g. 0.20 = +/-20%), divergence loss
grows faster than full-range because liquidity is leveraged inside the band. Approximate the
expected IL drag using realized volatility of the pair and time-in-range:

```ts
// Constant-product reference IL for price ratio d = P1/P0: 2*sqrt(d)/(1+d) - 1.
// Concentrated leverage factor ~ 1/(1 - sqrt(1/(1+w))) grows as range narrows.
function modelIl(v: VenueYield, w: number): number {
  const leverage = 1 / (1 - Math.sqrt(1 / (1 + w))); // tighter range -> higher IL drag
  // sigma: annualized vol of the pair (feed from your vol source / backtest)
  const sigma = (globalThis as any).__pairSigma ?? 0.6;
  // Rough annualized IL drag ~ 0.5 * sigma^2 * leverage (delta-hedged LP approximation)
  return 0.5 * sigma * sigma * leverage;
}
```

This is DIRECTIONAL, not a guarantee. For an exact range-specific IL-vs-HODL figure with a
break-even fee-APR width, use `backtesting.md` (`backtestRange`), which simulates real price
paths instead of a closed-form approximation. Yield routing uses the cheap model to rank
candidates; the backtest confirms the top pick.

## Risk adjustment

Rank by net APR penalized for thin liquidity and emission dependence:

```ts
function riskAdjust(v: VenueYield): number {
  const tvlPenalty = Math.min(1, v.tvlUsd / 250_000);        // thin pools = execution/peg risk
  const turnover = v.tvlUsd > 0 ? v.volume24hUsd / v.tvlUsd : 0; // fee sustainability proxy
  const emissionDiscount = v.feeApr / (v.feeApr + v.rewardApr + 1e-9); // prefer real-fee yield
  return v.netApr * tvlPenalty * Math.min(1.5, 0.5 + turnover) * emissionDiscount;
}
```

## Output contract

`compareYields` returns venues sorted best-first by `score`. The CLI/agent presents the
ranking with a one-line rationale per venue (e.g. "Orca: 38% fee APR, deep TVL, low
emissions") and STOPS. Moving funds = close+reopen elsewhere = a rebalance plan, which is
subject to the safety gate in `safety-rails.md` and `rebalancing.md`. Never auto-route
capital from a yield comparison.
