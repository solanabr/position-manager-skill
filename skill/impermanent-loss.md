# Impermanent Loss — Calculation, Tracking, and Mitigation

## Overview

Impermanent loss (IL) is the opportunity cost of providing liquidity versus simply holding the two tokens. In CLMM positions, IL is **magnified** compared to traditional constant-product pools because concentrated ranges mean more aggressive divergence.

---

## The IL Problem for CLMM

| Scenario | IL Impact |
|----------|-----------|
| Price stays in range → small moves | Minimal IL — fees usually cover it |
| Price moves **within** range | Partial IL — proportional to move |
| Price moves **out of** range | Max IL for that range — one token fully converted |
| Price moves back into range | IL reduces (impermanent, not permanent!) |

**Key Insight**: IL is only realized when you close the position. If you can wait for the price to return, IL shrinks or disappears.

---

## IL Calculation

### Formula (for a two-token position)

```
IL = (hold_value - lp_value) / hold_value × 100

where:
  hold_value = initial_token_A × current_price_A + initial_token_B
  lp_value   = current_token_A × current_price_A + current_token_B
```

### Code Implementation

```typescript
import Decimal from 'decimal.js';

interface ILResult {
  ilPercent: number;     // e.g., -0.05 = 5% loss
  holdValueUsd: number;
  lpValueUsd: number;
  differenceUsd: number;
}

function calculateImpermanentLoss(
  initialTokenA: Decimal,   // Token A amount at deposit
  initialTokenB: Decimal,   // Token B amount at deposit
  currentTokenA: Decimal,   // Current Token A in position
  currentTokenB: Decimal,   // Current Token B in position
  tokenAPriceUsd: Decimal,
  tokenBPriceUsd: Decimal
): ILResult {
  // Value if you had simply held
  const holdValue = initialTokenA.mul(tokenAPriceUsd)
    .plus(initialTokenB.mul(tokenBPriceUsd));

  // Current value of the position
  const lpValue = currentTokenA.mul(tokenAPriceUsd)
    .plus(currentTokenB.mul(tokenBPriceUsd));

  const difference = lpValue.minus(holdValue);
  const ilPercent = difference.div(holdValue).toNumber();

  return {
    ilPercent,
    holdValueUsd: holdValue.toNumber(),
    lpValueUsd: lpValue.toNumber(),
    differenceUsd: difference.toNumber(),
  };
}
```

### Price Change → IL Table (CPMM baseline)

| Price Change | IL (CPMM) | IL (CLMM ±10%) |
|-------------|-----------|-----------------|
| ±1%         | -0.01%    | -0.02%          |
| ±5%         | -0.11%    | -0.25%          |
| ±10%        | -0.48%    | -1.2%           |
| ±25%        | -2.8%     | -8.5%           |
| ±50%        | -10.1%    | -30%+           |
| ±100%       | -33.3%    | -100% (fully out of range) |

> CLMM positions amplify IL proportionally to how narrow the range is. A ±5% range sees ~2x the IL of CPMM at the same price move.

---

## Tracking IL Over Time

### Store Historical Snapshots

```typescript
interface PositionSnapshot {
  timestamp: number;
  price: number;
  tokenA: number;
  tokenB: number;
  feesAccruedUsd: number;
  ilPercent: number;
  netReturnUsd: number; // fees - IL
}

// Take a snapshot every N minutes
async function takeSnapshot(
  position: PositionInfo,
  pool: PoolInfo,
  initialA: Decimal,
  initialB: Decimal
): Promise<PositionSnapshot> {
  const { amountA, amountB } = await getCurrentAmounts(position, pool);
  const price = await getCurrentPrice(pool);
  const fees = await getAccruedFees(position);

  const il = calculateImpermanentLoss(
    initialA, initialB, amountA, amountB,
    price, new Decimal(1)  // quote token price
  );

  return {
    timestamp: Date.now(),
    price: price.toNumber(),
    tokenA: amountA.toNumber(),
    tokenB: amountB.toNumber(),
    feesAccruedUsd: fees.usdValue,
    ilPercent: il.ilPercent,
    netReturnUsd: fees.usdValue + il.differenceUsd,
  };
}
```

### IL Alert Threshold

```typescript
const IL_ALERT_THRESHOLD = -0.10; // 10% IL triggers alert

function checkILAlert(snapshot: PositionSnapshot): string | null {
  if (snapshot.ilPercent < IL_ALERT_THRESHOLD) {
    return `⚠️ IL Alert: ${(snapshot.ilPercent * 100).toFixed(1)}% — `
      + `net return: $${snapshot.netReturnUsd.toFixed(2)}`;
  }
  return null;
}
```

---

## Net Return = Fees − IL

The key metric isn't IL alone — it's whether fees **compensate** for IL.

```typescript
function isPositionProfitable(
  totalFeesUsd: number,
  ilUsd: number,
  daysHeld: number,
  targetApr: number  // e.g., 0.20 for 20%
): boolean {
  const netPnl = totalFeesUsd - Math.abs(ilUsd);
  return netPnl > 0;
}

// But the real question: is the net return competitive with just holding?
function compareToHold(
  positionReturnUsd: number,
  holdReturnUsd: number
): string {
  const diff = positionReturnUsd - holdReturnUsd;
  return diff >= 0
    ? `LP outperformed holding by $${diff.toFixed(2)}`
    : `LP underperformed holding by $${Math.abs(diff).toFixed(2)} (IL exceeded fees)`;
}
```

---

## IL Mitigation Strategies

| Strategy | How it works | Best for |
|----------|-------------|----------|
| **Wider range** | ±20% instead of ±5% → less IL but lower fee capture | Stable pairs |
| **Volatile pairs → tighter range but shorter duration** | Accept IL but harvest higher fees | High-volume volatile pairs |
| **Hedging** | Short one token perp on Drift/Zeta to offset IL | Large positions |
| **DCA rebalance** | Rebalance gradually instead of all at once | Avoiding single bad timing |
| **Stable-stable pairs** | USDC-USDT has near-zero IL | Low-risk yield |

### Hedging Example (Conceptual)

If you're LPing a SOL-USDC pair, you're long SOL (bullish). To hedge:

```
Position: 100 SOL + 10,000 USDC
Net: Long 100 SOL (exposed to SOL price)

Hedge: Short 100 SOL on Drift/Mango/Zeta
Result: Delta-neutral (no SOL price exposure)
```

> **Note**: Hedging adds complexity (funding rates, liquidation risk). Only recommended for positions >$10k.

---

## Tracking Dashboard (Simple Console)

```typescript
function printPositionReport(
  snapshots: PositionSnapshot[],
  position: PositionInfo
) {
  const latest = snapshots[snapshots.length - 1];

  console.log(`
┌─────────────────────────────────┐
│ Position Report: ${position.address.slice(0, 8)}...     │
├─────────────────────────────────┤
│ Held for:     ${formatDuration(position.openedAt)}     │
│ Current IL:   ${(latest.ilPercent * 100).toFixed(2)}%  │
│ Total Fees:   $${latest.feesAccruedUsd.toFixed(2)}     │
│ Net Return:   $${latest.netReturnUsd.toFixed(2)}       │
│ In Range:     ${latest.ilPercent > -1 ? '✅ Yes' : '❌ No'}    │
└─────────────────────────────────┘`);
}
```

---

## Pitfalls

- **IL is not realized until you close** — don't panic close during a dip if you believe the price will recover
- **CLMM magnifies IL** — a ±5% range on a volatile pool can lose 20%+ in a single daily candle
- **Fees lag IL** — it takes days/weeks of fees to offset a sudden IL event
- **Oracle-based pricing**: Use the pool's own price for IL calculation, not an external oracle — the pool's price determines your actual token composition
