# Pool Discovery — Find Pools Across Raydium, Orca, and Meteora

## Overview

Every position manager workflow starts with finding the right pool. Each DEX has its own pool registry and SDK pattern.

---

## Quick Reference

| DEX | Pool Types | SDK Package |
|-----|-----------|-------------|
| **Raydium** | CLMM (concentrated), CPMM (constant product), Standard | `@raydium-io/raydium-sdk-v2` |
| **Orca** | Whirlpools (concentrated), V2 (stable) | `@orca-so/whirlpools-sdk` |
| **Meteora** | DLMM (dynamic), DYN (dynamic) | `@meteora-ag/dlmm` |

---

## Method 1: DexScreener API (Best for Initial Discovery)

```typescript
// Fetch ALL pools for a token by contract address
async function findPoolsByToken(tokenAddress: string) {
  const url = `https://api.dexscreener.com/latest/dex/tokens/${tokenAddress}`;
  const res = await fetch(url);
  const data = await res.json();

  // Filter to Solana DEXes only
  return data.pairs.filter(p =>
    p.chainId === 'solana' &&
    ['raydium', 'orca', 'meteora'].includes(p.dexId)
  );
}

// Result shape includes:
// - pairAddress (pool ID)
// - baseToken / quoteToken (name, symbol, address)
// - priceUsd, priceNative
// - liquidity.usd
// - volume.h24
// - fee (tier info may be here)
// - url (DexScreener chart link)
```

### Filtering Tips

```typescript
// Ignore pools with negligible liquidity
const viable = pools.filter(p => parseFloat(p.liquidity.usd) > 10000);

// Sort by liquidity (deepest first)
const sorted = [...viable].sort(
  (a, b) => parseFloat(b.liquidity.usd) - parseFloat(a.liquidity.usd)
);

// Check pair age (pool created within last 7 days = risky)
const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;
const isNew = (pool) =>
  Date.now() - new Date(pool.pairCreatedAt).getTime() < SEVEN_DAYS;
```

---

## Method 2: Direct SDK Queries

### Raydium — Fetch Pool Info

```typescript
import { Raydium, Api } from '@raydium-io/raydium-sdk-v2';
import { Connection, PublicKey } from '@solana/web3.js';

const connection = new Connection(process.env.RPC_ENDPOINT);

// Initialize Raydium SDK
const raydium = await Raydium.load({
  connection,
  owner: ownerKeypair,
  loadToken: true,
});

// Get CLMM pool info from on-chain RPC
const { poolInfo, poolKeys, rpcData } =
  await raydium.clmm.getPoolInfoFromRpc(poolId);

// `poolInfo` includes:
// - mintA / mintB (token mints)
// - ammConfig.feeRate (e.g., 0.0025 = 0.25%)
// - currentPrice (sqrt price as string)
// - tickCurrent
// - observationId (for TWAP)

// Fetch ALL Raydium CLMM pools (for discovery)
const allPools = await raydium.api.fetchPoolPoolList({
  type: 'all',  // 'all' | 'stable' | 'concentrated' | 'standard'
});
```

### Raydium — Alternative: API Fetch

```typescript
const { data: poolList } = await Api.fetchPoolPoolList({
  type: 'concentrated',
  page: 1,
  pageSize: 100,
});
// Filter by token mints:
const relevantPools = poolList.filter(p =>
  p.mintA.address === tokenAddress || p.mintB.address === tokenAddress
);
```

### Orca — Fetch Whirlpool

```typescript
import { WhirlpoolClient, buildWhirlpoolClient } from '@orca-so/whirlpools-sdk';
import { ORCA_WHIRLPOOLS_CONFIG } from '@orca-so/whirlpools-sdk/dist/constants';

const ctx = WhirlpoolContext.withWallet(connection, wallet);
const client = buildWhirlpoolClient(ctx);

// Fetch a specific whirlpool
const whirlpool = await client.getWhirlpool(whirlpoolAddress);
const whirlpoolData = whirlpool.getData();

// whirlpoolData includes:
// - tokenMintA / tokenMintB
// - tickSpacing (e.g., 64 = 1% tier)
// - feeRate (as fraction, e.g., 3000 = 0.3%)
// - sqrtPrice
// - tickCurrentIndex

// Orca uses tickSpacing to determine fee tier:
// tickSpacing 1  = 0.01%  (ultra-tight)
// tickSpacing 8  = 0.05%
// tickSpacing 16 = 0.1%
// tickSpacing 64 = 1%
// tickSpacing 128 = 2%
```

### Orca — Find Whirlpools by Tokens

```typescript
// Orca doesn't have a direct "list all pools" SDK method.
// Use DexScreener for initial discovery, then fetch confirmed pools via SDK.

// Or use the Orca API:
const ORCA_API = 'https://api.orca.so/v1/whirlpool/list';
const { whirlpools } = await fetch(ORCA_API).then(r => r.json());
```

### Meteora — Fetch DLMM Pool

```typescript
import DLMM from '@meteora-ag/dlmm';

// Initialize a DLMM pool
const dlmm = await DLMM.create(connection, poolAddress);

const { tokenX, tokenY } = dlmm.tokenX;  // token info
const binStep = dlmm.lbPair.binStep;      // e.g., 20 (0.2% per bin)
const activeBin = dlmm.lbPair.activeId;   // current active bin
const baseFee = dlmm.lbPair.baseFeePercentage;  // base fee
const maxFee = dlmm.lbPair.maxFeePercentage;
const totalPositions = dlmm.lbPair.totalPositions;

// Meteora uses bins instead of ticks.
// Each bin is `binStep` bps wide.
// Price range = bin_width^(activeBin ± range)
```

---

## Pool Comparison Table

After discovery, build a comparison:

| Parameter | Raydium CLMM | Orca Whirlpool | Meteora DLMM |
|-----------|-------------|----------------|--------------|
| Core concept | Ticks + sqrt price | Whirlpool + ticks | Bins + dynamic fees |
| Fee tiers | 0.01%, 0.05%, 0.25%, 1% | 0.01%, 0.05%, 0.1%, 1%, 2% | 0.01%–10% (dynamic) |
| Price range | Custom tick range | Custom tick range | Bin range |
| SDK | `@raydium-io/raydium-sdk-v2` | `@orca-so/whirlpools-sdk` | `@meteora-ag/dlmm` |
| LP token | NFT (position) | NFT (position) | NFT (position) |
| Auto-compound | Manual | Manual | Manual |

---

## Pitfalls

- **DexScreener has rate limits** — cache results for frequently queried tokens
- **Copycat tokens** — DexScreener shows every pool with that ticker. Always cross-reference the contract address against CoinGecko/CMC
- **Raydium CPMM vs CLMM pools** — the SDK handles them differently. CPMM pools use `raydium.cpmm.*`, CLMM uses `raydium.clmm.*`
- **Meteora DLMM vs DYN pools** — DLMM has the full feature set (bins, dynamic fees). DYN pools are simpler. This skill focuses on DLMM
- **Pool may be uninitialized** — some pool addresses exist on scanners but have no liquidity. Always fetch on-chain state before building instructions
