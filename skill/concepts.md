# CLMM / DLMM Concepts

> Fundamentals needed to reason precisely about concentrated-liquidity positions.
> Conventions used throughout this skill:
> **token0 = base (X), token1 = quote (Y). Price `P` = quote per base (Y/X).**
> A position holds amounts `(x, y)` and has value `V = x·P + y` (in quote).

## Concentrated liquidity in one paragraph
An LP supplies liquidity only within a price range `[Pa, Pb]` instead of `(0, ∞)`.
Inside the range the position behaves like a constant-product AMM with an outsized
effective reserve; outside it the position is 100% one asset and **earns no fees**.
Concentration multiplies both fee density *and* impermanent loss.

## Tick model (Orca Whirlpools, Raydium CLMM)
- Price is discretized into **ticks**: `P(tick) = 1.0001^tick`.
- Pools expose `sqrtPriceX64` (a Q64.64 fixed-point of `√P`); convert carefully:
  `√P = sqrtPriceX64 / 2^64`, then `P = (√P)^2`, adjusted for token decimals
  (`P_human = P_raw · 10^(dec0 − dec1)`).
- `tickSpacing` limits which ticks can bound a position; range = `[tickLower, tickUpper]`.

## Bin model (Meteora DLMM)
- Price is discretized into **bins**: `P(binId) = (1 + binStep/10000)^binId`.
- `binStep` is in basis points; `activeId` is the bin containing the current price.
- Liquidity is distributed across bins; a position spans `[minBinId, maxBinId]`.
- "In range" ⇔ `minBinId ≤ activeId ≤ maxBinId`.

## Liquidity `L` ↔ token amounts (the key formulas)
Let `√P, √Pa, √Pb` be square roots of current/lower/upper price (`Pa < Pb`).
For liquidity `L`:

- **Below range** (`P ≤ Pa`): all base.
  `x = L · (1/√Pa − 1/√Pb)`, `y = 0`
- **In range** (`Pa < P < Pb`):
  `x = L · (1/√P − 1/√Pb)`, `y = L · (√P − √Pa)`
- **Above range** (`P ≥ Pb`): all quote.
  `x = 0`, `y = L · (√Pb − √Pa)`

These are the canonical Uniswap-v3-style amounts; CLMMs on Solana use the same math.
They underpin valuation, IL, and rebalancing — see `impermanent-loss.md`.

## In-range vs out-of-range (why it matters)
- **In range** → earns trading fees proportional to its share of active liquidity.
- **Out of range** → fully one-sided, earns **zero** fees while idle. Detecting this
  fast is the single highest-value alert this skill provides → `rebalancing.md`.

## Fees (mental model)
- Fees accrue to in-range liquidity as swaps cross the active price.
- A position's fee yield ≈ `(its L / active L) · pool volume · feeTier`, over time in range.
- Net P&L = **fees − impermanent loss − costs**. Fees must beat IL to win.

## Cross-links
- IL / value math → `impermanent-loss.md` · Reading these fields per DEX → `protocols.md`
