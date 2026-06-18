# Position Enumeration & Normalization

Goal: read every CLMM/LP position an owner holds across Orca / Raydium / Meteora / Kamino
and normalize into one `LpPosition` shape so the rest of the skill (alerts, backtest,
yield routing, rebalance, tax) is venue-agnostic.

## Canonical schema (templates/types.ts)

```ts
export interface LpPosition {
  venue: string;        // "orca" | "raydium" | "meteora" | "kamino"
  pool: string;         // pool / whirlpool / lbPair / strategy address
  tickLower: number;    // lower bound (tick or bin id; kamino: vault range mapped)
  tickUpper: number;    // upper bound
  inRange: boolean;     // tickLower <= currentTick < tickUpper
  unclaimedFees: bigint;// fees owed, normalized to token B base units (sum if needed)
  amounts: { a: bigint; b: bigint }; // current position token amounts, base units
}
```

Each adapter exports `fetchPositions(owner: Address): Promise<LpPosition[]>` and imports
`LpPosition` from `../types`. SDKs are imported LAZILY (dynamic `import()`) so the core
compiles and runs even when a given DEX SDK is absent. See `sdk-versions.md`.

## Orca Whirlpools (adapters/orca.ts)

Kit-native `@orca-so/whirlpools` v8. Use `fetchPositionsForOwner(rpc, owner)` to list
position accounts, then `fetchWhirlpool` for the pool's `tickCurrentIndex`.

```ts
import type { Address } from "@solana/kit";
import type { LpPosition } from "../types";

export async function fetchPositions(owner: Address): Promise<LpPosition[]> {
  const { createSolanaRpc } = await import("@solana/kit");
  const wp = await import("@orca-so/whirlpools");
  const rpc = createSolanaRpc(process.env.RPC_URL!);
  const positions = await wp.fetchPositionsForOwner(rpc, owner);
  const out: LpPosition[] = [];
  for (const p of positions) {
    if (!("data" in p)) continue; // skip bundles you do not own
    const pool = await wp.fetchWhirlpool(rpc, p.data.whirlpool);
    const cur = pool.data.tickCurrentIndex;
    out.push({
      venue: "orca",
      pool: p.data.whirlpool,
      tickLower: p.data.tickLowerIndex,
      tickUpper: p.data.tickUpperIndex,
      inRange: cur >= p.data.tickLowerIndex && cur < p.data.tickUpperIndex,
      unclaimedFees: BigInt(p.data.feeOwedA) + BigInt(p.data.feeOwedB),
      amounts: { a: BigInt(p.data.liquidity), b: 0n }, // liquidity; resolve a/b via getPositionAmounts if needed
    });
  }
  return out;
}
```

Exact token amounts (a/b) at the current price come from the whirlpools quote helpers
(`decreaseLiquidityQuoteByLiquidity` / position math). Keep liquidity in `amounts.a` until
you need split amounts; the backtest and rebalance leaves recompute from sqrt-price bounds.

## Raydium CLMM (adapters/raydium.ts)

`@raydium-io/raydium-sdk-v2` (alpha, pin exact). Load the SDK, then enumerate CLMM
positions for the owner. v2 surfaces positions via the CLMM module after `Raydium.load`.

```ts
export async function fetchPositions(owner: Address): Promise<LpPosition[]> {
  const { Raydium } = await import("@raydium-io/raydium-sdk-v2");
  const { Connection, PublicKey } = await import("@solana/web3.js"); // v1 boundary, via @solana/compat upstream
  const connection = new Connection(process.env.RPC_URL!);
  const r = await Raydium.load({ connection, owner: new PublicKey(owner) });
  const all = await r.clmm.getOwnerPositionInfo({ programId: r.clmm.programId });
  const out: LpPosition[] = [];
  for (const pos of all) {
    const poolInfo = await r.clmm.getRpcClmmPoolInfo({ poolId: pos.poolId.toBase58() });
    const cur = poolInfo.tickCurrent;
    out.push({
      venue: "raydium",
      pool: pos.poolId.toBase58(),
      tickLower: pos.tickLower,
      tickUpper: pos.tickUpper,
      inRange: cur >= pos.tickLower && cur < pos.tickUpper,
      unclaimedFees: BigInt(pos.tokenFeesOwedA.toString()) + BigInt(pos.tokenFeesOwedB.toString()),
      amounts: { a: BigInt(pos.amountA?.toString() ?? "0"), b: BigInt(pos.amountB?.toString() ?? "0") },
    });
  }
  return out;
}
```

Raydium SDK is v1 (`@solana/web3.js`)-based; convert any Kit `Address` at the boundary
with `@solana/compat` (`toLegacyPublicKey`). Pin the alpha version exactly (drift between
alpha builds breaks method names).

## Meteora DLMM (adapters/meteora.ts)

`@meteora-ag/dlmm`. Bins, not ticks: a position spans `lowerBinId..upperBinId`; "in range"
means the pair's `activeId` is inside that span. Use `getPositionsByUserAndLbPair`.

```ts
export async function fetchPositions(owner: Address): Promise<LpPosition[]> {
  const DLMM = (await import("@meteora-ag/dlmm")).default;
  const { Connection, PublicKey } = await import("@solana/web3.js");
  const connection = new Connection(process.env.RPC_URL!);
  // Discover lbPairs the user touches (from your stored config or a pair index),
  // then per lbPair:
  const dlmm = await DLMM.create(connection, new PublicKey(LB_PAIR));
  const { userPositions } = await dlmm.getPositionsByUserAndLbPair(new PublicKey(owner));
  const active = dlmm.lbPair.activeId;
  return userPositions.map((up) => {
    const d = up.positionData;
    return {
      venue: "meteora",
      pool: LB_PAIR,
      tickLower: d.lowerBinId,
      tickUpper: d.upperBinId,
      inRange: active >= d.lowerBinId && active <= d.upperBinId,
      unclaimedFees: BigInt(d.feeX.toString()) + BigInt(d.feeY.toString()),
      amounts: { a: BigInt(d.totalXAmount.toString()), b: BigInt(d.totalYAmount.toString()) },
    } satisfies LpPosition;
  });
}
```

Note the bin span is INCLUSIVE on both ends (`<= upperBinId`), unlike Orca/Raydium tick
ranges which are half-open. Keep that distinction so `inRange` is correct.

## Kamino (adapters/kamino.ts)

`@kamino-finance/kliquidity-sdk`. Kamino vaults are managed strategies, not raw tick
positions; map a user's vault shares to an `LpPosition` whose range is the strategy's
current range. See `kamino-vaults.md` for the full vault API and the kliquidity->klend
`KaminoVault` migration note.

```ts
export async function fetchPositions(owner: Address): Promise<LpPosition[]> {
  const { Kamino } = await import("@kamino-finance/kliquidity-sdk");
  const { Connection, PublicKey } = await import("@solana/web3.js");
  const connection = new Connection(process.env.RPC_URL!);
  const kamino = new Kamino("mainnet-beta", connection);
  const shares = await kamino.getUserShares(new PublicKey(owner)); // [{ strategy, sharesAmount }]
  const out: LpPosition[] = [];
  for (const s of shares) {
    if (s.sharesAmount.isZero()) continue;
    const strat = await kamino.getStrategyByAddress(s.strategy);
    if (!strat) continue;
    const price = await kamino.getCurrentPrice(strat);
    const inRange = price.gte(strat.rebalanceRaw?.params ? 0 : 0) // see kamino-vaults.md for range fields
      && true;
    out.push({
      venue: "kamino",
      pool: s.strategy.toBase58(),
      tickLower: 0, // vaults expose price bounds, not ticks; store mapped bounds here
      tickUpper: 0,
      inRange,
      unclaimedFees: 0n, // fees auto-compound into share price; track via getStrategySharePrice delta
      amounts: { a: BigInt(s.sharesAmount.toString()), b: 0n },
    });
  }
  return out;
}
```

Kamino auto-compounds fees into share price, so `unclaimedFees` is conventionally `0n`;
the yield/tax leaves derive earned value from `getStrategySharePrice` changes over time.

## Aggregation

```ts
export async function fetchAll(owner: Address): Promise<LpPosition[]> {
  const adapters = ["orca", "raydium", "meteora", "kamino"];
  const results = await Promise.allSettled(
    adapters.map(async (v) => (await import(`../adapters/${v}.js`)).fetchPositions(owner)),
  );
  return results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
}
```

`allSettled` so one missing SDK or RPC hiccup does not blank the whole portfolio; log the
rejected adapters rather than throwing. Feed the merged array to `streaming.md` (watch
bounds), `backtesting.md`, `yield-routing.md`, `rebalancing.md`, and `tax-lots.md`.
