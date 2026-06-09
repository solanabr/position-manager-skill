---
description: Track and calculate P&L for DeFi positions with cost basis and fee income
---

# Track P&L

Calculate profit and loss across all DeFi positions including cost basis, fee income, and IL.

## Usage

```
/track-pnl [wallet_address] [--period 7d|30d|all]
```

## Steps

### 1. Fetch Transaction History

Retrieve all relevant transactions for the wallet:

- Position opens (deposits, swaps into LP)
- Position closes (withdrawals, swaps out of LP)
- Fee claims and rewards
- Token transfers in/out

```typescript
const txHistory = await getTransactionHistory(wallet, {
  programs: ['CLMM', 'Kamino', 'Marginfi', 'Marinade'],
  period: selectedPeriod,
});
```

### 2. Reconstruct Cost Basis

For each position, calculate the cost basis:

- **CLMM/AMM**: Sum of tokens deposited at time of deposit (using historical prices)
- **Lending**: Amount of tokens supplied minus any withdrawals
- **Staking**: SOL deposited at time of staking

Track cost basis in both token amounts and USD value at time of entry.

### 3. Calculate Fee Income

Aggregate all fee-related transactions:

- CLMM fee claims
- AMM trading fee rewards
- Lending interest earned
- Staking rewards (native + MEV tips)
- Token incentives and emissions

```typescript
const feeIncome = txHistory
  .filter(tx => tx.type === 'fee_claim')
  .reduce((sum, tx) => sum + tx.usdValue, 0);
```

### 4. Compute Realized & Unrealized P&L

**Realized P&L** = (proceeds from closed positions) - (cost basis of closed positions) + (fees collected)

**Unrealized P&L** = (current value of open positions) - (cost basis of open positions)

**Total P&L** = Realized + Unrealized

For each position:
```
P&L = currentValue + totalFeesCollected - costBasis
P&L% = (P&L / costBasis) * 100
```

### 5. Generate P&L Report

Present results in a clear format:

```
📊 P&L Report — Last 30 Days
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Position: Raydium SOL/USDC CLMM
  Cost Basis:    50.0 SOL ($5,000)
  Current Value: 56.2 SOL ($5,620)
  Fees Earned:   3.1 SOL ($310)
  Realized P&L:  —
  Unrealized:    +6.2 SOL (+12.4%)
  Total Return:  +9.3 SOL (+18.6%)

Position: Kamino SOL Lending
  Cost Basis:    100.0 SOL ($10,000)
  Current Value: 100.0 SOL + 5.1 interest
  Fees Earned:   5.1 SOL ($510)
  Realized P&L:  —
  Unrealized:    —
  Total Return:  +5.1 SOL (+5.1%)

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Portfolio Summary:
  Total Invested:  150.0 SOL ($15,000)
  Current Value:   161.3 SOL ($16,130)
  Total P&L:       +11.3 SOL (+7.5%)
```

## Notes

- Historical prices fetched from Birdeye/Jupiter history API
- Partial closes are prorated across cost basis
- Gas fees are excluded from P&L (tracked separately)
- Rewards claimed vs compounded are distinguished
