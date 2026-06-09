---
globs: ['**/*.ts', '**/*.tsx', '**/*.js']
---

# DeFi Calculation Standards

Standards for all financial calculations in DeFi position management.

## Precision

- **ALWAYS** use `decimal.js` or `BigNumber.js` for financial calculations
- NEVER use native JavaScript floating-point arithmetic for money
- Set precision to at least 18 decimal places for token amounts
- Use appropriate decimal places per token (SOL: 9, USDC: 6, etc.)

```typescript
import Decimal from 'decimal.js';
Decimal.set({ precision: 30 });

const amount = new Decimal(tokenAmount).div(new Decimal(10).pow(decimals));
```

## Slippage Handling

- **ALWAYS** account for slippage in swap calculations
- Default slippage: 0.5% for stable pairs, 1% for volatile pairs
- Calculate minimum received: `expectedAmount * (1 - slippageBps / 10000)`
- Warn user if expected slippage exceeds configured tolerance

```typescript
const minReceived = expectedAmount.mul(new Decimal(1).minus(new Decimal(slippageBps).div(10000)));
```

## Input Validation

- Validate all token amounts are positive numbers
- Verify token mints match expected tokens
- Check that amounts don't exceed wallet balance
- Validate price ranges: lower < current < upper for CLMM
- Reject positions with 0 or negative values

## Price Data

- **Critical calculations** (liquidation, position opening/closing) MUST use fresh on-chain prices
- Cached prices are acceptable only for display/estimation purposes (max 30s TTL)
- Always fetch from multiple sources when possible (Birdeye + Jupiter)
- If price sources disagree by >2%, flag the discrepancy

```typescript
// Critical path: always fresh
const price = await fetchOnChainPrice(tokenMint);

// Display only: cache acceptable
const displayPrice = cachedPrices.get(tokenMint) || await fetchPrice(tokenMint);
```

## Token Decimal Handling

- Fetch decimals from on-chain mint data, don't hardcode
- Use `getMint()` from `@solana/spl-token` for authoritative decimals
- Common decimals: SOL(9), USDC(6), USDT(6), BTC(8), ETH(8)

```typescript
const mintInfo = await getMint(connection, tokenMint);
const decimals = mintInfo.decimals;
const uiAmount = rawAmount.div(new Decimal(10).pow(decimals));
```

## Impermanent Loss Calculations

```typescript
function calculateIL(entryPrice: Decimal, currentPrice: Decimal): Decimal {
  const ratio = currentPrice.div(entryPrice);
  const sqrtRatio = ratio.sqrt();
  const il = sqrtRatio.mul(2).div(ratio.add(1)).sub(1);
  return il; // Negative value representing loss
}
```

## Health Factor (Lending)

```typescript
function healthFactor(
  collateralValue: Decimal,
  borrowValue: Decimal,
  liquidationThreshold: Decimal
): Decimal {
  if (borrowValue.isZero()) return new Decimal(Infinity);
  return collateralValue.mul(liquidationThreshold).div(borrowValue);
}
```

## Error Handling

- Never silently swallow calculation errors
- Log all precision-related warnings
- Return explicit error states rather than NaN/Infinity in UI
- Provide human-readable error messages for invalid inputs
