# Reading Positions per Protocol

> Fetch and decode open CLMM/DLMM positions per DEX, then normalize them.
> Function names below are verified against current SDK docs — **pin exact versions in
> `resources.md` before shipping**. Everything here is **read-only**.

## Normalized target (protocol-agnostic)
Every adapter maps into one shape so `impermanent-loss.md` / `rebalancing.md` don't
care which DEX a position came from:
```ts
type Position = {
  protocol: 'orca' | 'raydium' | 'meteora';
  pool: string; tokenA: string; tokenB: string;
  lowerPrice: number; upperPrice: number; currentPrice: number; // quote per base, decimal-adjusted
  liquidity: string; valueUsd?: number;
  inRange: boolean; unclaimedFeesUsd?: number;
};
```

## Orca Whirlpools — `@orca-so/whirlpools` (+ `@solana/kit`)
Modern SDK uses `@solana/kit` (not legacy web3.js). Fetch every position for a wallet:
```ts
import { fetchPositionsForOwner, setWhirlpoolsConfig } from '@orca-so/whirlpools';
import { createSolanaRpc, mainnet, address } from '@solana/kit';

await setWhirlpoolsConfig('solanaMainnet');
const rpc = createSolanaRpc(mainnet('<RPC_URL>'));
const positions = await fetchPositionsForOwner(rpc, address(owner)); // read-only

for (const p of positions) {
  if (p.isPositionBundle) continue; // also iterate p.positions for bundles
  // p.data.whirlpool, p.data.liquidity, p.data.tickLowerIndex, p.data.tickUpperIndex
}
```
- Ticks → price: `P = 1.0001^tick`, then decimal-adjust (`·10^(decA−decB)`). Current price
  from the whirlpool's `sqrtPrice`. Legacy alt: `getAllPositionAccountsByOwner`.

## Raydium CLMM — `@raydium-io/raydium-sdk-v2`
```ts
const raydium = await initSdk();                       // demo's initSdk pattern
const positions = await raydium.clmm.getOwnerPositionInfo({ programId }); // read-only
// each: position.poolId, position.tickLower, position.tickUpper, position.liquidity (BN)
const pool = (await raydium.api.fetchPoolById({ ids: position.poolId.toBase58() }))[0];
// pool gives current price, mintA/mintB decimals, fee tier (ApiV3PoolInfoConcentratedItem)
```
- Same tick math as Orca. Use `TickUtils`/`PoolUtils` for tick↔price helpers.

## Meteora DLMM — `@meteora-ag/dlmm` (bins, not ticks)
```ts
import DLMM from '@meteora-ag/dlmm';
// All positions across every DLMM pool in one call:
const all = await DLMM.getAllLbPairPositionsByUser(connection, user); // Map<pool, PositionInfo>
// Or per pair (gives the active bin / current price directly):
const { activeBin, userPositions } = await dlmmPool.getPositionsByUserAndLbPair(user);
// activeBin.price = current price; userPositions[i].positionData.positionBinData = per-bin liquidity
```
- Price comes straight from bins: `P(binId) = (1 + binStep/10000)^binId`; `inRange ⇔
  minBinId ≤ activeBin.binId ≤ maxBinId`. No tick math needed.

## Cross-protocol reference (study, don't vendor)
Kamino's [`@kamino-finance/kliquidity-sdk`](https://github.com/kamino-finance/kliquidity-sdk)
already manages CLMM positions across Orca + Raydium + Meteora with rebalancing — a strong
precedent for the unified abstraction and for sanity-checking your numbers.

## Adapter contract
Implement `fetchPositions(owner): Promise<Position[]>` per protocol; merge results.
Map ticks/bins → human prices (`concepts.md`), set `inRange`, value in quote.
TODO: per-protocol decimal handling, unclaimed-fee reads, optional Pyth USD valuation.
