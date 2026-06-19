# Position Lifecycle — Open, Monitor, Adjust, Close

## Overview

Managing a CLMM position involves four phases: **open → monitor → adjust (optional) → close**. Each DEX SDK follows a similar pattern but with different method signatures.

---

## Phase 1: Open a Position

### 1a. Raydium CLMM — Open Position

```typescript
import { Raydium, TxVersion, TxTip } from '@raydium-io/raydium-sdk-v2';
import { Connection, Keypair } from '@solana/web3.js';

const connection = new Connection(process.env.RPC_ENDPOINT);
const owner = Keypair.fromSecretKey(/* ... */);

const raydium = await Raydium.load({
  connection,
  owner,
  loadToken: true,
});

// Get pool info first
const { poolInfo, poolKeys } = await raydium.clmm.getPoolInfoFromRpc(poolId);

// Define your price range (as sqrt prices)
// Example: ±10% around current price
const currentSqrtPrice = poolInfo.currentPrice;
const lowerPrice = currentSqrtPrice * 0.9;   // -10%
const upperPrice = currentSqrtPrice * 1.1;   // +10%

// Convert prices to ticks (Raydium uses tick-based ranges)
// Alternatively, use the SDK's price ↔ tick conversion

// Open the position
const { txId, positionAddress } = await raydium.clmm.openPositionFromBase({
  poolInfo,
  poolKeys,
  ownerInfo: {
    useSOLBalance: true,      // Use SOL for fees
  },
  amountInput: {
    amountA: new BN(100_000),  // Token A amount (raw units)
    amountB: new BN(200_000),  // Token B amount (raw units)
    amountSlippage: 0.005,     // 0.5% slippage
    zeroForOne: true,          // true = token A → token B direction
  },
  price: {
    lowerPrice: lowerPrice.toString(),
    upperPrice: upperPrice.toString(),
  },
  txVersion: TxVersion.V0,    // Use versioned transactions
  computeBudgetConfig: {
    units: 200_000,
    microLamports: 100_000,
  },
});
```

### 1b. Orca Whirlpool — Open Position

```typescript
import {
  WhirlpoolContext, buildWhirlpoolClient,
  ORCA_WHIRLPOOLS_CONFIG, PDAUtil, PriceMath,
  increaseLiquidityQuoteByInputToken,
} from '@orca-so/whirlpools-sdk';
import { Connection, Keypair } from '@solana/web3.js';
import { TOKEN_PROGRAM_ID } from '@solana/spl-token';

const ctx = WhirlpoolContext.withWallet(connection, wallet);
const client = buildWhirlpoolClient(ctx);

const whirlpool = await client.getWhirlpool(whirlpoolAddress);
const data = whirlpool.getData();

// Calculate ticks for desired range
const tickSpacing = data.tickSpacing;
const currentTick = data.tickCurrentIndex;

// Price → tick conversion
const lowerTick = PriceMath.priceToTickIndex(priceLower, tickSpacing);
const upperTick = PriceMath.priceToTickIndex(priceUpper, tickSpacing);

// Derive position PDA
const positionPda = PDAUtil.getPosition(ORCA_WHIRLPOOLS_CONFIG, whirlpoolAddress);

// Open position via whirlpool's openPosition method
const { positionMint, tx } = await whirlpool.openPosition(
  lowerTick,
  upperTick,
  wallet.publicKey
);
```

### 1c. Meteora DLMM — Open Position

```typescript
import DLMM from '@meteora-ag/dlmm';

const dlmm = await DLMM.create(connection, poolAddress);

// Meteora uses bins — decide how many bins to cover
const activeBin = dlmm.lbPair.activeId;
const binStep = dlmm.lbPair.binStep;

// Example: Cover 20 bins above and below active bin
// Each bin = binStep bps wide
const minBinId = activeBin - 20;
const maxBinId = activeBin + 20;

// Get bin amounts
const quote = await dlmm.quoteCreatePosition({
  positionLookup: { minBinId, maxBinId },
  totalXAmount: tokenXAmount,  // raw units
  totalYAmount: tokenYAmount,
  slippage: { minBinId, maxBinId },
});

const { positionPubKey, tx } = await dlmm.createPosition(
  wallet,
  minBinId,
  maxBinId,
  quote.X_amount_to_swap,   // amount to swap if unbalanced
  quote.Y_amount_to_swap,
);
```

---

## Phase 2: Monitor a Position

### Fetch Current State

```typescript
// Raydium
const { poolInfo, positionInfo } = await raydium.clmm.getPoolInfoFromRpc(poolId);
// positionInfo contains:
// - liquidity (current liquidity in position)
// - tickLower / tickUpper
// - feeGrowthInside (accumulated fees)

// Orca
const position = await client.getPosition(positionMint);
const positionData = position.getData();
// positionData.liquidity, positionData.tickLowerIndex, positionData.tickUpperIndex

// Meteora — fetch all user positions in a pool
const { userPositions } = await dlmm.getPositionsByUserAndLbPair(wallet.publicKey);
```

### Check If In Range

```typescript
function isInRange(currentTick: number, lowerTick: number, upperTick: number): boolean {
  return currentTick >= lowerTick && currentTick <= upperTick;
}

// For Meteora (bins)
function isInBinRange(activeBin: number, minBin: number, maxBin: number): boolean {
  return activeBin >= minBin && activeBin <= maxBin;
}
```

### Calculate Position Value

```typescript
// You need the current price, position liquidity, and tick range
// For Raydium:
async function getPositionValue(
  raydium: Raydium,
  poolInfo: any,
  positionInfo: any,
  poolKeys: any
) {
  const { amountA, amountB } = await raydium.clmm.computeAmount(
    poolKeys,
    poolInfo,
    positionInfo
  );
  return { amountA, amountB };
}

// For Orca:
const quote = whirlpool.getQuote();
const amounts = quote.getTokenAmountsFromLiquidity(
  positionData.liquidity,
  positionData.tickLowerIndex,
  positionData.tickUpperIndex,
  true // round down
);
```

---

## Phase 3: Adjust Liquidity (Add/Remove)

### Raydium — Increase Liquidity

```typescript
const { txId } = await raydium.clmm.increasePositionFromBase({
  poolInfo,
  poolKeys,
  ownerInfo: { useSOLBalance: true },
  amountInput: {
    amountA: new BN(additionalA),
    amountB: new BN(additionalB),
    amountSlippage: 0.005,
    zeroForOne: true,
  },
  positionAddress: existingPositionAddress,
  txVersion: TxVersion.V0,
});
```

### Raydium — Decrease Liquidity

```typescript
const { txId } = await raydium.clmm.decreaseLiquidity({
  poolInfo,
  poolKeys,
  ownerInfo: { useSOLBalance: true },
  liquidityAmount: new BN(liquidityToRemove), // or '100%' for all
  amountMinA: new BN(0),
  amountMinB: new BN(0),
  positionAddress: existingPositionAddress,
});
```

### Orca — Increase Liquidity

```typescript
const increaseQuote = increaseLiquidityQuoteByInputToken(
  whirlpool,
  tokenMint,
  amount,      // raw units
  slippageTolerance,
);

const { tx } = await position.increaseLiquidity(increaseQuote);
```

---

## Phase 4: Close a Position

### Raydium CLMM — Close

```typescript
// Step 1: Remove all liquidity
const { txId } = await raydium.clmm.decreaseLiquidity({
  poolInfo,
  poolKeys,
  ownerInfo: { useSOLBalance: true },
  liquidityAmount: new BN(100),  // 100% — Raydium SDK interprets as percentage
  amountMinA: new BN(0),
  amountMinB: new BN(0),
  collectFee: true,              // Collect unharvested fees
  closePosition: true,           // Close and reclaim rent
  positionAddress: existingPositionAddress,
});
```

### Orca — Close

```typescript
// Close position and collect all fees
await position.close(positionMint, wallet.publicKey);
```

### Meteora — Close

```typescript
// Remove all liquidity
const { tx } = await dlmm.removeAllLiquidity(wallet.publicKey);

// If you have the position address, close it
await dlmm.closePosition(positionPubKey, wallet.publicKey);
```

---

## Fee Harvesting

Fees accumulate in the position and are collected when you decrease liquidity or close.

### Raydium — Harvest Fees Only (Without Removing Liquidity)

```typescript
const { txId } = await raydium.clmm.collectRemainingRewards({
  poolInfo,
  poolKeys,
  ownerInfo: { useSOLBalance: true },
  rewardInfos: poolInfo.rewardInfos,
  positionAddress: existingPositionAddress,
});
```

### Orca — Collect Fees

```typescript
await position.collectFees(positionMint);
```

### Meteora — Claim Rewards

```typescript
const { tx } = await dlmm.claimAllRewards(positionPubKey, wallet.publicKey);
```

---

## Pitfalls

- **Double-rebalance guard**: Always confirm the position is still in range before rebalancing. The price may have moved back between check and execution
- **TX size limits**: Complex multi-instruction transactions (close + swap + open) may exceed Solana's 1232-byte limit. Split into multiple transactions if needed
- **Concurrent operations**: Use a lock file or status check to prevent two rebalance operations from running simultaneously
- **Minimum liquidity**: Some DEXes enforce minimum liquidity amounts. Check `minLiquidity` in pool config
- **Rent exemption**: Closed positions can reclaim rent (~0.002 SOL for Raydium CLMM positions). Always close properly
