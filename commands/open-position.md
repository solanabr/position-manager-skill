---
description: Guide through opening a new DeFi position with risk assessment and optimal parameters
---

# Open Position

Interactive guide to opening a new DeFi position with risk analysis and parameter optimization.

## Usage

```
/open-position [protocol] [pair] [--amount SOL_AMOUNT] [--risk conservative|moderate|aggressive]
```

## Steps

### 1. Understand User Goal

Clarify the user's intent:

- **Goal**: Yield farming, directional bet, hedging, passive income
- **Capital**: Amount available to deploy
- **Risk tolerance**: Conservative, moderate, aggressive
- **Time horizon**: Short-term (<1 week), medium (1-3 months), long (3+ months)
- **Preferred protocol**: If any

### 2. Select Protocol and Parameters

Recommend optimal protocol and parameters based on goal:

| Goal | Protocol | Type | Risk |
|------|----------|------|------|
| Passive yield | Kamino/Marginfi | Lending | Low |
| Fee income | Raydium/Orca | CLMM | Medium |
| Max yield | Meteora DLMM | CLMM | High |
| Hedging | Drift | Perps | Medium |

For CLMM positions, calculate optimal range:
- Conservative: ±20% from current price
- Moderate: ±10% from current price
- Aggressive: ±5% from current price

### 3. Calculate Expected Returns

Estimate returns based on historical data:

```
expected_apr = base_fee_apr + incentive_apr - estimated_il
monthly_return = capital * (expected_apr / 12)
```

Present projected returns for each option:
- Best case (favorable price movement)
- Base case (sideways market)
- Worst case (significant price movement)

### 4. Assess Risk

Evaluate position-specific risks:

- **IL Risk**: Based on range width and pair volatility
- **Smart contract risk**: Protocol audit status and track record
- **Counterparty risk**: Protocol TVL and decentralization
- **Market risk**: Token fundamentals and liquidity

Risk score: 0-100 with breakdown by factor.

### 5. Present Recommendation

Clear recommendation with rationale:

```
📋 Position Recommendation
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Protocol: Raydium CLMM
Pair: SOL/USDC
Amount: 50 SOL ($5,000)
Range: $130 — $155 (current: $142)

Expected Performance:
  Base APR:     42% ($175/month)
  Incentive:    +8% ($33/month)
  Est. IL:      -3% (monthly avg)
  Net Expected: ~47% APR ($208/month)

Risk Assessment:
  IL Risk:      ⚠️ Medium (20% range)
  SC Risk:      ✅ Low (audited, $2B TVL)
  Overall:      35/100 ✅ Acceptable

Break-even: 3 days (including entry costs)
```

### 6. Generate Transaction Instructions

Provide executable transaction steps:

1. **Prepare tokens**: Swap to target allocation
   ```
   Swap 25 SOL → USDC via Jupiter
   ```
2. **Open position**: Deposit into CLMM
   ```
   Raydium CLMM: deposit(SOL/USDC, lower=130, upper=155, amountA=25SOL, amountB=3500USDC)
   ```
3. **Verify**: Confirm position is active
   ```
   Check position PDA: [address]
   Confirm fee earning: YES
   ```

## Notes

- Always verify current on-chain state before executing
- Start with smaller positions to test
- Set up monitoring alerts after opening
- Consider tax implications of new positions
- This is guidance, not financial advice
