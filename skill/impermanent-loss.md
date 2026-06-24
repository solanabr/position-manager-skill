# Impermanent Loss for Concentrated Liquidity

> The quant core of the skill. Be exact, name the baseline, and show the numbers.
> Conventions (from `concepts.md`): token0 = base (X), token1 = quote (Y),
> price `P` = quote per base, position value `V = x·P + y` in quote.

## Pick a baseline (and always say which)
- **IL vs HODL** — LP value vs holding the *entry basket* `(x0, y0)`, both valued at
  the new price. This is the number traders mean by "impermanent loss."
- **vs full-range** — extra "divergence loss" caused by *concentrating* into `[Pa, Pb]`
  rather than `(0, ∞)`. Useful to explain why a tight range is risky.

## Amounts for liquidity `L` (recap)
With `√P, √Pa, √Pb`:
- `P ≤ Pa`: `x = L(1/√Pa − 1/√Pb)`, `y = 0`
- `Pa < P < Pb`: `x = L(1/√P − 1/√Pb)`, `y = L(√P − √Pa)`
- `P ≥ Pb`: `x = 0`, `y = L(√Pb − √Pa)`

## IL vs HODL — definition
At entry price `P0` the position holds `(x0, y0)`. At a later price `P1`:
- `V_hodl(P1) = x0·P1 + y0`        (hold the entry basket)
- `V_lp(P1)  = x1·P1 + y1`         (same `L`, recompute amounts at `P1`)
- **`IL = V_lp(P1) / V_hodl(P1) − 1`**   (≤ 0; 0 means no divergence)

Because a concentrated position converts entirely to the losing asset by the time
price reaches a range edge, **|IL| at the edges is larger than a full-range LP** for
the same price move — that amplification is the price you pay for higher fee density.

## Break-even fee yield (the decision number)
A position is only worth holding if fees cover IL:
- Over holding period `T` (years): **`breakEvenAPR = max(0, −IL) / T`**.
- Compare to the pool's realized fee APR. If `feeAPR < breakEvenAPR`, the position is
  losing on a risk-adjusted basis — flag it. (Net P&L = fees + IL − costs.)

## Always report
- IL % at current price, **baseline named**, plus `(x0,y0) → (x1,y1)` composition shift.
- IL at each **range edge** (`P=Pa`, `P=Pb`) as a worst-in-range sensitivity.
- Break-even fee APR vs the pool's actual fee APR.

## Reference implementation (TypeScript)
```ts
// Concentrated-liquidity IL. Pure math; no SDK. token0=base(X), token1=quote(Y),
// P = quote per base. All prices are human/decimal-adjusted (see concepts.md).

export function amountsForLiquidity(L: number, P: number, Pa: number, Pb: number) {
  const sp = Math.sqrt(P), spa = Math.sqrt(Pa), spb = Math.sqrt(Pb);
  if (P <= Pa) return { x: L * (1 / spa - 1 / spb), y: 0 };
  if (P >= Pb) return { x: 0, y: L * (spb - spa) };
  return { x: L * (1 / sp - 1 / spb), y: L * (sp - spa) };
}

// Recover L from a deposit (x,y) made at P0 in [Pa,Pb]; use the binding leg.
export function liquidityForAmounts(x: number, y: number, P0: number, Pa: number, Pb: number) {
  const sp = Math.sqrt(P0), spa = Math.sqrt(Pa), spb = Math.sqrt(Pb);
  if (P0 <= Pa) return x / (1 / spa - 1 / spb);
  if (P0 >= Pb) return y / (spb - spa);
  return Math.min(x / (1 / sp - 1 / spb), y / (sp - spa));
}

export const positionValue = (L: number, P: number, Pa: number, Pb: number) => {
  const { x, y } = amountsForLiquidity(L, P, Pa, Pb);
  return x * P + y; // quote terms
};

export function estimateIL(p: {
  Pa: number; Pb: number; P0: number; P1: number;
  L?: number; deposit?: { x: number; y: number };
}) {
  const L = p.L ?? liquidityForAmounts(p.deposit!.x, p.deposit!.y, p.P0, p.Pa, p.Pb);
  const { x: x0, y: y0 } = amountsForLiquidity(L, p.P0, p.Pa, p.Pb);
  const vHodl = x0 * p.P1 + y0;
  const vLp = positionValue(L, p.P1, p.Pa, p.Pb);
  return {
    il: vLp / vHodl - 1,                 // ≤ 0
    vLp, vHodl,
    ilAtLower: positionValue(L, p.Pa, p.Pa, p.Pb) / (x0 * p.Pa + y0) - 1,
    ilAtUpper: positionValue(L, p.Pb, p.Pa, p.Pb) / (x0 * p.Pb + y0) - 1,
  };
}

export const breakEvenAPR = (il: number, years: number) => Math.max(0, -il) / years;
```

> ⚠️ Validate against a known case before trusting output: a symmetric range around
> `P0` with a small move should give small IL; pushing `P1` to an edge should match
> the `ilAtLower/ilAtUpper` figures. Add unit tests before shipping (TODO).

## Cross-links
Position inputs (`P0,P1,Pa,Pb,L`) come from `protocols.md`. Rebalance EV consumes
these IL numbers → `rebalancing.md`.
