---
description: Analyze positions and suggest rebalancing actions with cost-benefit analysis
---

# Suggest Rebalance

Analyze current positions and suggest optimal rebalancing with cost-benefit tradeoffs.

## Usage

```
/suggest-rebalance [wallet_address] [--conservative|balanced|aggressive]
```

## Steps

### 1. Check Position Ranges

For each CLMM position, evaluate range efficiency:

- **In range & earning well**: Range covers current price with good fee APR
- **In range but thin**: Price near edge of range — may go out soon
- **Out of range**: Not earning fees — needs rebalance

Calculate range utilization:
```
range_utilization = (current_price - lower_tick) / (upper_tick - lower_tick)
```

### 2. Identify Suboptimal Positions

Flag positions that could be improved:

- Out-of-range CLMM positions
- Lending positions with suboptimal LTV (too conservative or risky)
- LP positions with high IL that won't recover
- Underperforming pools (APR below market average)

### 3. Calculate Rebalancing Costs

For each suggested rebalance, estimate costs:

- **Transaction fees**: SOL for each instruction
- **Slippage**: Expected price impact on swaps
- **Opportunity cost**: Time position is inactive during rebalance
- **Tax implications**: Realized gains/losses from closing

```
total_rebalance_cost = tx_fees + slippage_cost + opportunity_cost
```

### 4. Estimate Improvement

Project the benefit of each rebalance:

- **Fee APR improvement**: Expected increase in fee earnings
- **IL reduction**: Lower impermanent loss exposure
- **Risk reduction**: Better health factors or diversification

Calculate break-even time:
```
breakeven_days = total_rebalance_cost / daily_improvement
```

### 5. Present Options

Show rebalancing options with clear tradeoffs:

```
🔄 Rebalancing Suggestions
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Option 1: Rebalance Raydium SOL/USDC CLMM
  Current: Out of range (price at $142, range $120-$140)
  Action: Close → Re-open with range $130-$155
  Cost: ~0.05 SOL ($5) + 0.3% slippage
  Benefit: Resume earning ~45% APR on fees
  Break-even: 2 days
  Recommendation: ✅ HIGH PRIORITY

Option 2: Tighten Orca BTC/ETH Range
  Current: Wide range earning 12% APR
  Action: Narrow to $38k-$42k (currently $39.5k)
  Cost: ~0.03 SOL ($3) + 0.2% slippage
  Benefit: Increase to ~28% APR
  Break-even: 8 days
  Recommendation: ⚠️ MODERATE (BTC volatile)

Option 3: Diversify Kamino Borrow
  Current: 100% SOL borrow (single asset risk)
  Action: Split 50/50 SOL + mSOL borrow
  Cost: ~0.02 SOL ($2)
  Benefit: Reduce liquidation risk
  Break-even: N/A (risk reduction)
  Recommendation: ✅ RECOMMENDED

Portfolio Rebalance Cost: ~0.10 SOL ($10)
Projected Monthly Improvement: +2.3 SOL ($230)
```

### 6. Generate Transaction Instructions

For approved rebalances, generate step-by-step transaction instructions:

1. Close existing position (withdraw all liquidity)
2. Swap tokens to target allocation if needed
3. Open new position with optimized parameters
4. Verify position is active and earning

## Notes

- All costs are estimates — actual costs may vary
- Consider market conditions before rebalancing
- Don't rebalance during high volatility unless position is critical
- Conservative mode: Only suggest high-confidence changes
- Aggressive mode: Include tighter ranges and higher leverage suggestions
