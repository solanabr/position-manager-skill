# Position Enumeration & Normalization

Goal: read every CLMM/LP position an owner holds across Orca / Raydium / Meteora / Kamino
and normalize into one `LpPosition` shape so the rest of the skill (alerts, backtest,
yield routing, rebalance, tax) is venue-agnostic.

## Canonical schema (templates/types.ts)

```ts
export interface LpPosition {
  venue: string;        // "orca" | "raydium" | "meteora" | "kamino"
  pool: string;         // pool / whirlpool / lbPair / strategy address
  tickLower: number;    // CLMM tick (orca/raydium/kamino) or RAW bin id (meteora)
  tickUpper: number;    // same units as tickLower; NOT comparable across venues
  inRange: boolean;     // half-open [lo, hi) for CLMM; inclusive for meteora bins
  unclaimedFees: bigint;// token-B raw units ONLY (never a sum of feeA + feeB)
  amounts: { a: bigint; b: bigint }; // current position token amounts, base units
}
```

Each adapter exports `fetchPositions(owner: Address): Promise<LpPosition[]>` and imports
`LpPosition` from `../types`. SDKs are imported LAZILY (dynamic `import()`) so the core
compiles and runs even when a given DEX SDK is absent. See `sdk-versions.md`.

## Orca Whirlpools (adapters/orca.ts)

Kit-native `@orca-so/whirlpools` v8. Use `fetchPositionsForOwner(rpc, owner)` from the
high-level package to list position accounts, then `fetchWhirlpool` from the
`@orca-so/whirlpools-CLIENT` subpackage for the pool's `tickCurrentIndex`. (In v8 the
generated account reads live in the client package, NOT the high-level one, and there is
no `setWhirlpoolsConfig` - the high-level functions take the `rpc` directly.)

```ts
import { address, type Address } from "@solana/kit";
import type { LpPosition } from "../types";

export async function fetchPositions(owner: Address): Promise<LpPosition[]> {
  const { createSolanaRpc } = await import("@solana/kit");
  const wp = await import("@orca-so/whirlpools");
  const { fetchWhirlpool } = await import("@orca-so/whirlpools-client");
  const rpc = createSolanaRpc(process.env.RPC_URL!);
  const positions = await wp.fetchPositionsForOwner(rpc, owner);
  // fetchPositionsForOwner gives the position's OWN bounds/fees + the whirlpool
  // ADDRESS only - NOT the pool's tickCurrentIndex. Fetch each distinct pool once.
  const owned = positions.filter((p) => "data" in p); // skip bundles you do not own
  const tickByPool = new Map<string, number>();
  for (const addr of new Set(owned.map((p) => p.data.whirlpool))) {
    const pool = await fetchWhirlpool(rpc, address(addr));
    tickByPool.set(addr, pool.data.tickCurrentIndex);
  }
  return owned.map((p) => {
    const cur = tickByPool.get(p.data.whirlpool);
    return {
      venue: "orca",
      pool: p.data.whirlpool,
      tickLower: p.data.tickLowerIndex,
      tickUpper: p.data.tickUpperIndex,
      // inRange is false (not "always true") when the pool tick is unknown.
      inRange: cur != null && cur >= p.data.tickLowerIndex && cur < p.data.tickUpperIndex,
      unclaimedFees: BigInt(p.data.feeOwedB), // token-B only; do NOT sum A + B
      amounts: { a: 0n, b: 0n }, // resolve a/b via decreaseLiquidityQuote if needed
    } satisfies LpPosition;
  });
}
```

If you skip the separate `fetchWhirlpool` and fall back to the position's own
`tickLowerIndex` as the "current" tick, `inRange` collapses to
`tickLowerIndex >= tickLowerIndex` and is ALWAYS true - the bug this pattern avoids.
Exact token amounts (a/b) at the current price come from `@orca-so/whirlpools-CORE`'s
positional `decreaseLiquidityQuote(liquidityDelta, slippageBps, currentSqrtPrice,
tickLower, tickUpper)` (wasm; NOT a method on the high-level package); the backtest and
rebalance leaves recompute from sqrt-price bounds.

## Raydium CLMM (adapters/raydium.ts)

`@raydium-io/raydium-sdk-v2` (alpha, pin exact). Load the SDK, then enumerate CLMM
positions for the owner. v2 surfaces positions via the CLMM module after `Raydium.load`.

```ts
export async function fetchPositions(owner: Address): Promise<LpPosition[]> {
  const { Raydium } = await import("@raydium-io/raydium-sdk-v2");
  const { Connection, PublicKey } = await import("@solana/web3.js"); // v1 boundary, via @solana/compat upstream
  const connection = new Connection(process.env.RPC_URL!);
  const r = await Raydium.load({ connection, owner: new PublicKey(owner) });
  // getOwnerPositionInfo returns a bare ARRAY of positions (numeric tickLower/
  // tickUpper, poolId) WITHOUT the live pool tickCurrent. Fetch pool state per
  // distinct poolId to get tickCurrent. (Verified 2026-06 vs 0.2.53-alpha.)
  const all = await r.clmm.getOwnerPositionInfo({ programId: CLMM_PROGRAM_ID });
  const tickByPool = new Map<string, number>();
  for (const id of new Set(all.map((p) => p.poolId.toBase58()))) {
    const info = await r.clmm.getRpcClmmPoolInfo({ poolId: id });
    tickByPool.set(id, Number(info.tickCurrent));
  }
  return all.map((pos) => {
    const id = pos.poolId.toBase58();
    const cur = tickByPool.get(id);
    return {
      venue: "raydium",
      pool: id,
      tickLower: pos.tickLower,
      tickUpper: pos.tickUpper,
      inRange: cur != null && cur >= pos.tickLower && cur < pos.tickUpper,
      unclaimedFees: BigInt(pos.tokenFeesOwedB.toString()), // token-B only; no A+B sum
      amounts: { a: BigInt(pos.amountA?.toString() ?? "0"), b: BigInt(pos.amountB?.toString() ?? "0") },
    } satisfies LpPosition;
  });
}
```

Raydium SDK is v1 (`@solana/web3.js`)-based; convert any Kit `Address` at the boundary
with `@solana/compat` (`toLegacyPublicKey`). Pin the alpha version exactly (drift between
alpha builds breaks method/return shapes).

## Meteora DLMM (adapters/meteora.ts)

`@meteora-ag/dlmm`. Bins, not ticks: a position spans `lowerBinId..upperBinId`; "in range"
means the pair's `activeId` is inside that span. Use `getAllLbPairPositionsByUser` to read
ALL of a user's positions across EVERY pair in ONE call - do NOT pull the full pair list
and `DLMM.create()` per pair (thousands of RPC-heavy loads; it rate-limits/times out).

```ts
export async function fetchPositions(owner: Address): Promise<LpPosition[]> {
  const DLMM = (await import("@meteora-ag/dlmm")).default;
  const { Connection, PublicKey } = await import("@solana/web3.js");
  const connection = new Connection(process.env.RPC_URL!);
  // ONE cross-pair call -> Map<lbPairAddress, { lbPair, lbPairPositionsData }>.
  const byPair = await DLMM.getAllLbPairPositionsByUser(connection, new PublicKey(owner));
  const out: LpPosition[] = [];
  for (const [pair, p] of byPair) {
    try {
      const active = p.lbPair.activeId; // NOTE: lbPair.activeId, NOT lbPair.account.activeId
      for (const up of p.lbPairPositionsData) {
        const d = up.positionData;
        out.push({
          venue: "meteora",
          pool: pair,
          tickLower: d.lowerBinId,        // RAW bin id (not binId*binStep)
          tickUpper: d.upperBinId,
          inRange: active >= d.lowerBinId && active <= d.upperBinId,
          unclaimedFees: BigInt(d.feeY.toString()), // token-B only; no feeX + feeY sum
          amounts: { a: BigInt(d.totalXAmount.toString()), b: BigInt(d.totalYAmount.toString()) },
        });
      }
    } catch { /* known feeAmountXPerTokenStored bug on some pairs: skip & flag */ }
  }
  return out;
}
```

Note the bin span is INCLUSIVE on both ends (`<= upperBinId`), unlike Orca/Raydium tick
ranges which are half-open. Store RAW bin ids in `tickLower/tickUpper` (they are bin ids,
not CLMM ticks - do not compare across venues; rely on `inRange`). DAMM v2 (cp-amm) is a
separate Meteora product with its own adapter (`adapters/meteora-damm.ts`).

## Kamino (adapters/kamino.ts)

`@kamino-finance/kliquidity-sdk`. Kamino vaults are managed strategies, not raw tick
positions; map a user's vault shares to an `LpPosition` whose range is the strategy's
current range. See `kamino-vaults.md` for the full vault API and the kliquidity->klend
`KaminoVault` migration note.

kliquidity-sdk v13 is **Kit-native**: build the client with a Kit `rpc`
(`createSolanaRpc`), not a web3.js `Connection`. List LIVE strategies with
`getAllStrategiesWithFilters`, then read the user's share balance per strategy with
`getUserSharesBalanceForStrategy` (these are the real methods; `getUserShares` /
`getUserSharesForStrategy` / `getStrategies` do not exist on this class).

```ts
export async function fetchPositions(owner: Address): Promise<LpPosition[]> {
  const { Kamino } = await import("@kamino-finance/kliquidity-sdk");
  const { createSolanaRpc, address } = await import("@solana/kit");
  const rpc = createSolanaRpc(process.env.RPC_URL!);
  const kamino = new Kamino("mainnet-beta", rpc); // Kit-native, NOT a Connection
  const ownerAddr = address(owner);
  const strategies = await kamino.getAllStrategiesWithFilters({ strategyCreationStatus: "LIVE" });
  const out: LpPosition[] = [];
  for (const s of strategies) {
    const shares = await kamino.getUserSharesBalanceForStrategy(ownerAddr, s.address);
    if (!shares || BigInt(shares.toString().split(".")[0]) === 0n) continue;
    const strat = await kamino.getStrategyByAddress(s.address);
    if (!strat) continue;
    const cp = strat.currentPosition ?? strat.position;
    out.push({
      venue: "kamino",
      pool: s.address.toString(),
      tickLower: cp?.tickLowerIndex ?? 0, // underlying CLMM range; (0,0) if unmapped
      tickUpper: cp?.tickUpperIndex ?? 0,
      inRange: false, // derive from strat.tickCurrentIndex vs range; see adapters/kamino.ts
      unclaimedFees: 0n, // fees auto-compound into share price
      amounts: { a: 0n, b: 0n }, // estimate via (shares/sharesIssued) * tokenAAmounts/B
    });
  }
  return out;
}
```

Kamino auto-compounds fees into share price, so `unclaimedFees` is conventionally `0n`;
the yield/tax leaves derive earned value from `getStrategySharePrice` changes over time.
See `adapters/kamino.ts` for the full share-to-amount estimate and in-range derivation.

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
