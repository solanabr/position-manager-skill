# Rebalance Logic — Out-of-Range Detection, Rebalance Suggestions, Auto-Management

## Overview

The core loop of a position manager: **monitor price → detect out-of-range → decide whether to rebalance → close old position → open new position → compound rewards**.

---

## The Rebalance Decision

### When to Rebalance

| Condition | Action |
|-----------|--------|
| Price **outside** your tick range | Rebalance if you want to be in range again |
| Price is **still inside** range | Do nothing — fees are accruing |
| Price **near the edge** (<10% from boundary) | Optional: consider tightening range on next rebalance |
| IL has exceeded your threshold | Rebalance regardless of range |

### When NOT to Rebalance

- Price briefly spiked out of range and is likely to return (look at 1h TWAP, not spot)
- Transaction costs exceed the expected fees for another day in range
- You've rebalanced recently (cooldown period — minimum 1 hour between rebalances)
- The position was opened <1 hour ago (not enough fee accumulation to justify tx costs)

---

## Core Rebalance Loop

```typescript
const MIN_REBALANCE_INTERVAL_MS = 60 * 60 * 1000; // 1 hour
const RANGE_WIDTH = 0.1; // ±10%
const MIN_REWARD_TO_COMPOUND_SOL = 0.01; // 0.01 SOL worth of rewards

async function rebalanceLoop(
  dexs: DexManager,
  position: PositionInfo,
  pool: PoolInfo,
  wallet: Keypair
) {
  const currentPrice = await dexs.getCurrentPrice(pool);
  const inRange = isInRange(currentPrice, position);

  if (inRange) {
    console.log(`Position in range — sleeping (current: ${currentPrice})`);
    return; // Nothing to do
  }

  // Check cooldown
  const timeSinceLastRebalance = Date.now() - position.lastRebalanceAt;
  if (timeSinceLastRebalance < MIN_REBALANCE_INTERVAL_MS) {
    console.log('Cooldown active — skipping rebalance');
    return;
  }

  // Check drift — is price stable outside range or just wicking?
  const driftCheck = await checkPriceDrift(pool, 5); // Check last 5 minutes
  if (!driftCheck.isStableOutside) {
    console.log('Price not stable outside range — wait for confirmation');
    return;
  }

  // Phase 1: Close existing position
  console.log('Closing position...');
  const { tokenAReceived, tokenBReceived, feesCollected } =
    await dexs.closePosition(position);

  // Phase 2: Optionally compound rewards
  let totalTokenA = tokenAReceived;
  let totalTokenB = tokenBReceived;

  if (feesCollected.valueInSOL > MIN_REWARD_TO_COMPOUND_SOL) {
    console.log('Compounding rewards...');
    // Swap accrued reward tokens to LP token pair via Jupiter
    const swapResult = await swapToLPTokens(feesCollected);
    totalTokenA += swapResult.tokenA;
    totalTokenB += swapResult.tokenB;
  }

  // Phase 3: Open new position at current price
  const newLowerPrice = currentPrice * (1 - RANGE_WIDTH);
  const newUpperPrice = currentPrice * (1 + RANGE_WIDTH);

  console.log(`Opening new position: ${newLowerPrice} – ${newUpperPrice}`);
  const newPosition = await dexs.openPosition(
    pool,
    totalTokenA,
    totalTokenB,
    newLowerPrice,
    newUpperPrice
  );

  console.log(`Rebalanced — new position: ${newPosition.address}`);
  return newPosition;
}
```

---

## Price Drift Check

Before committing to a rebalance, confirm the price has actually moved and isn't just wicking:

```typescript
interface DriftResult {
  isStableOutside: boolean;
  avgPrice: number;
  volatility: number;
}

async function checkPriceDrift(
  pool: PoolInfo,
  minutesToCheck: number
): Promise<DriftResult> {
  const intervals = minutesToCheck * 12; // Every 5 seconds
  const prices: number[] = [];

  for (let i = 0; i < intervals; i++) {
    const price = await fetchCurrentPrice(pool);
    prices.push(price);
    await sleep(5000); // 5 second intervals
  }

  const avgPrice = prices.reduce((a, b) => a + b, 0) / prices.length;
  const maxDeviation = Math.max(...prices.map(p => Math.abs(p - avgPrice) / avgPrice));

  return {
    isStableOutside: maxDeviation < 0.02, // <2% deviation = stable
    avgPrice,
    volatility: maxDeviation,
  };
}
```

---

## Rebalance Cost Analysis

Every rebalance burns SOL in transaction fees. Only rebalance when the math works:

```typescript
function shouldRebalance(
  currentApr: number,           // Current APR from fees
  expectedAprInRange: number,   // APR if we rebalance into range
  txCostSol: number,            // Total tx cost (close + swap + open)
  positionValueUsd: number,     // Value of position in USD
  solPriceUsd: number           // Current SOL price
): { decision: boolean; reason: string } {
  const breakEvenDays = (txCostSol * solPriceUsd) /
    ((expectedAprInRange - currentApr) * positionValueUsd / 365);

  if (currentApr === 0) {
    // Position earning nothing — rebalance is free option
    return { decision: true, reason: 'Position earning 0 fees (fully out of range)' };
  }

  if (breakEvenDays > 7) {
    return {
      decision: false,
      reason: `Break-even in ${breakEvenDays.toFixed(1)} days — too long`
    };
  }

  return {
    decision: true,
    reason: `Break-even in ${breakEvenDays.toFixed(1)} days — rebalancing`
  };
}
```

---

## Rebalance Strategy Options

### Strategy A: Simple ±X% (Default)

Keep it simple — always rebalance to a fixed percentage range around current price.

```
Range: ±10% → +10% price move → new range is current ±10%
Range: ±20% → wider, fewer rebalances, lower fee concentration
Range: ±5%  → tighter, more rebalances, higher fee concentration
```

### Strategy B: Volatility-Adjusted Range

Widen the range when volatility is high, tighten when it's low:

```typescript
function getAdaptiveRange(
  historicalVolatility: number,  // 30-day rolling
  currentVolatility: number,
  baseRange: number              // e.g., 0.10 for ±10%
) {
  const volRatio = currentVolatility / historicalVolatility;
  // Widen range up to 2x during high volatility
  return Math.min(baseRange * volRatio, baseRange * 2);
}
```

### Strategy C: Fee-Optimized Range

Analyze recent swap volume distribution and position the range where most volume occurs:

```typescript
async function findOptimalRange(
  pool: PoolInfo,
  lookback: number = 24 * 60 // 24 hours in minutes
): Promise<{ lower: number; upper: number }> {
  // Fetch recent swap events
  const swaps = await fetchRecentSwaps(pool.address, lookback);

  // Bin prices into ticks
  const priceBins = new Map<number, number>();
  for (const swap of swaps) {
    const tick = priceToTick(swap.price);
    priceBins.set(tick, (priceBins.get(tick) || 0) + swap.volumeUsd);
  }

  // Find the densest 20-tick range
  return findDensestRange(priceBins, 20);
}
```

---

## Safety & Error Recovery

```typescript
const MAX_CONSECUTIVE_FAILURES = 3;

class RebalanceManager {
  private consecutiveFailures = 0;

  async rebalanceWithSafety(args: RebalanceArgs) {
    try {
      await this.rebalance(args);
      this.consecutiveFailures = 0;
    } catch (error) {
      this.consecutiveFailures++;
      console.error(`Rebalance failed (${this.consecutiveFailures}/${MAX_CONSECUTIVE_FAILURES})`, error);

      if (this.consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
        console.error('MAX FAILURES REACHED — disabling auto-rebalance. Manual intervention required.');
        this.sendAlert('Rebalance disabled — too many consecutive failures');
        // Stop the loop
      }
    }
  }
}
```

---

## Pitfalls

- **Drift check required**: Your position may have drifted back in range between check and execution. Always re-check before sending the close transaction
- **Partial fill risk on Jupiter**: Large swaps during volatile conditions may get partial fills. Use `computeBudget` for proper prioritization
- **Gas estimation**: Solana tx fees are deterministic (5000 lamports/sig), but priority fees vary. Keep 0.01 SOL buffer per tx
- **Timing**: Avoid rebalancing during high-volume events (new pairs, migrations, hacks) when RPC nodes are overloaded
- **Lock mechanism**: If running as a daemon, use a file lock to prevent concurrent rebalance executions
