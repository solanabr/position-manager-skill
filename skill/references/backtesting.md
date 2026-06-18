# Backtesting: IL-vs-HODL + fee-APR

Maps to `templates/il-backtest.ts` -> `backtestRange(params)` returning net P&L
vs HODL + break-even range width. Results are DIRECTIONAL estimates, not a
promise of returns.

## Data requirement (state this every time)

There is no on-chain "historical price/volume" feed. You MUST supply a time
series. Acceptable sources:

- Birdeye OHLCV + pool volume (API key) - `public-api.birdeye.so`.
- DefiLlama pools/yields (`yields.llama.fi`) for coarse fee-APR sanity checks.
- Event-replay: decode swap logs from your own Yellowstone gRPC capture
  (see `streaming.md`) for the exact pool - most accurate, most work.

Assumptions baked into the model (surface them in output):
1. Fees accrue pro-rata to in-range liquidity share (your L / active L).
2. Price path uses sampled closes; intra-bar swings under/over-state range exits.
3. No rebalancing during the window unless `params.rebalances` is provided.
4. Gas/priority fees and rebalance slippage are added only if supplied.

## Math

`d = priceEnd / priceStart` (ratio of quote-per-base, both at same decimals).

Full-range constant-product IL (vs HODL), as a negative fraction:

```
IL_cp(d) = 2*sqrt(d)/(1 + d) - 1
```

Concentrated range `[pLower, pUpper]` (Uniswap-v3 / CLMM style). Work in
sqrt-price space. Let `sL = sqrt(pLower)`, `sU = sqrt(pUpper)`,
`s0 = sqrt(p0)`, `s1 = sqrt(p1)`, with each `s*` clamped to `[sL, sU]`.

For unit liquidity `L = 1`, token amounts at sqrt-price `s` are:
```
amountBase  = 1/clamp(s) - 1/sU        (base, e.g. token A)
amountQuote = clamp(s) - sL            (quote, e.g. token B)
```
Position value in quote terms at price `p = s^2`:
```
V(s) = amountBase(s)*p + amountQuote(s)
```
HODL value = hold the START composition at the END price:
```
V_hodl = amountBase(s0)*p1 + amountQuote(s0)
IL_conc = V(s1)/V_hodl - 1     (negative => LP underperforms HODL)
```
Concentration amplifies both fees and IL: a tighter range raises capital
efficiency (more fee share while in range) but exits range sooner.

## Fee accrual

```
feesQuote = sum over bars( volume_bar * feeRate * inRangeShare_bar * myLiqShare )
```
- `feeRate` from pool (e.g. 0.0001..0.01).
- `inRangeShare_bar` = 1 if `pLower <= price_bar <= pUpper` else 0 (or a partial
  fraction if you model the bar's high/low crossing).
- `myLiqShare` = your L / total active L in range (estimate; supply it).

Fee APR (annualized, simple):
```
feeApr = (feesQuote / positionValueQuote) * (365 / windowDays)
```

## Net P&L vs HODL + break-even width

```
netVsHodl = IL_conc * V0  +  feesQuote  -  gasQuote  -  rebalanceCostQuote
```
Break-even width = the symmetric range half-width `w` (as a fraction of p0,
`pLower=p0*(1-w)`, `pUpper=p0*(1+w)`) where `netVsHodl == 0`. Solve by scanning
`w` over a grid and bisecting the sign change; report the smallest profitable
width for the given path.

## Template signature

```ts
// templates/il-backtest.ts (canonical exports)
export interface PricePoint {
  t: number;       // unix seconds
  price: number;   // price of token A in token B
  volume: number;  // pool volume for the interval ending at t, in token B
}
export interface BacktestParams {
  series: PricePoint[];
  pLow: number; pHigh: number;        // range bounds (token B per token A)
  depositValue: number;               // initial deposit value in token B
  feeBps: number;                     // pool fee tier in basis points (30 = 0.30%)
  activeShare?: number;               // your fraction of active in-range liquidity (0..1, default 1)
}
export interface BacktestResult {
  lpValue: number;          // final LP value (principal + fees), token B
  hodlValue: number;        // final HODL value, token B
  feesEarned: number;       // fees over the series, token B
  ilFraction: number;       // lpPrincipal/hodlValue - 1 (negative = underperform HODL)
  netVsHodl: number;        // lpValue - hodlValue, token B
  feeApr: number;           // annualized fee APR over the series (fraction)
  inRangeFraction: number;  // fraction of steps price stayed in range (0..1)
  breakEvenWidth: number;   // symmetric break-even half-width (fraction of p0); NaN if none
}
export function backtestRange(params: BacktestParams): BacktestResult;
// Also exported: constantProductIl(d) -> 2*sqrt(d)/(1+d) - 1  (full-range reference)
```

Label every run a "directional estimate, depends on input data quality," and
surface the model assumptions (fees pro-rata to in-range liquidity, sampled
closes, no mid-window rebalancing unless modeled).

See `sdk-versions.md` for data-source pins, `streaming.md` for event-replay,
`rebalancing.md` to act on a favorable backtest.
