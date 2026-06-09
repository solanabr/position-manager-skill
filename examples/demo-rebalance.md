# Rebalancing Suggestions — Portfolio Optimization

> **Wallet**: `Hx9bK...4mQv` on Solana
> **Generated**: 2026-06-19 14:32 UTC
> **Current Portfolio**: $48,273.56

---

## Current vs. Target Allocation

| Category       | Current    | Current % | Target % | Target     | Delta      |
|----------------|-----------|-----------|----------|-----------|------------|
| CLMM / DLMM    | $10,255.91| 21.2%     | 18.0%    | $8,689.24 | -$1,566.67 |
| Lending Supply | $20,802.43| 43.1%     | 38.0%    | $18,343.95| -$2,458.48 |
| Lending Borrow | -$5,200.00| -10.8%    | -8.0%    | -$3,861.88| +$1,338.12 |
| Staking        | $7,484.39 | 15.5%     | 18.0%    | $8,689.24 | +$1,204.85 |
| Stablecoin     | $187.22   | 0.4%      | 8.0%     | $3,861.88 | +$3,674.66 |
| Other Tokens   | $579.69   | 1.2%      | 2.0%     | $965.47   | +$385.78   |
| Buffer / Gas   | —         | —         | 2.0%     | $965.47   | +$965.47   |

**Target allocation rationale**:
- Reduce lending over-concentration from 43% → 38%
- Reduce borrow to lower liquidation surface
- Increase stablecoin buffer for rebalancing and gas
- Increase staking for passive, low-risk yield
- Slight CLMM reduction to de-risk IL exposure

---

## Proposed Rebalance Transactions

### Transaction 1: Close USDT Borrow Position
**Priority**: 🔴 High | **Est. Savings**: ~$170/year

```
Protocol:  Kamino
Action:    Repay USDT borrow
Amount:    5,200 USDT
Source:    Kamino USDC supply (withdraw partial)
```

**Why**: The USDT borrow at 11.84% APY is costing ~$615/year. The USDC supply earns 8.42% on the same collateral. Net negative carry = ~$170/year unless the borrowed USDT is deployed elsewhere (it isn't).

**Steps**:
1. Withdraw 5,200 USDC from Kamino supply
2. Swap 5,200 USDC → USDT (via Jupiter, est. slippage: <0.01%)
3. Repay 5,200 USDT on Kamino
4. Net effect: Lending supply drops to $15,602, borrow drops to $0

---

### Transaction 2: Collect Uncollected CLMM Fees
**Priority**: 🔴 High | **Est. Value**: $125.35

```
Positions to harvest:
  - Raydium SOL/USDC:   $97.41 in fees
  - Raydium JUP/SOL:    $20.17 in fees
  - Orca mSOL/SOL:      $4.65 in fees
  - Meteora BONK/SOL:   $3.12 in fees
  ─────────────────────────────────────
  Total:                $125.35
```

**Steps**:
1. Call `collectFees` on each CLMM position NFT
2. Swap collected tokens to desired allocation (or leave as-is)
3. Consider compounding back into the same positions

**Gas cost**: ~0.005 SOL ($0.78) for all four transactions.

---

### Transaction 3: Rebalance JUP/SOL Range
**Priority**: 🟡 Medium | **Risk Reduction**: Significant

**Current range**: 0.0015 – 0.0045 SOL/JUP (200% width, skewed 68% low)

**Proposed range**: 0.0019 – 0.0032 SOL/JUP (68% width, centered)

```
Current:   |████░░░░░░░░░░░░░░░░|  0.0015 ──── 0.00238 ──── 0.0045
                                   ▲ lower      ▲ current    ▲ upper
Proposed:  |░░░░░░████░░░░░░░░░░|  0.0019 ──── 0.00238 ──── 0.0032
                                   ▲ lower      ▲ current    ▲ upper
```

**Impact**:
- Reduces IL exposure from -6.4% to -2.8% at -30% move
- Fee APR may decrease slightly (narrower range = more concentrated = higher fees per unit, but rebalancing resets position)
- Position becomes symmetric around current price

**Steps**:
1. Remove liquidity from current JUP/SOL position
2. Collect remaining fees
3. Re-add liquidity with new range (0.0019 – 0.0032)
4. Deposit JUP and SOL in new ratio

---

### Transaction 4: Stake Idle SOL
**Priority**: 🟡 Medium | **Est. Yield**: +$172/year

```
Current idle SOL:   2.34 SOL ($363.46)
Action:             Liquid stake via Jito
New JitoSOL:        ~2.20 JitoSOL (1:1.064 ratio)
Expected APY:       8.12%
Annual yield:       ~$29.50 + MEV tips
```

**Why Jito**: Already holding JitoSOL, familiar protocol, MEV tip bonus, liquid so it can be used as collateral if needed.

**Alternative**: Stake to Marinade (7.24% APY) if wanting native staking exposure, but Jito is preferred for liquidity.

---

### Transaction 5: Deploy Idle USDC Buffer
**Priority**: 🟢 Low | **Est. Yield**: +$58/year

```
Current idle USDC:  $187.22
Source:             Wallet balance (not from lending)
Action:             Supply to Kamino USDC market
Expected APY:       8.42%
Annual yield:       ~$15.76
```

**Why**: Small amount but it's free yield with no additional risk beyond existing Kamino exposure.

---

### Transaction 6: Diversify Stablecoin Buffer
**Priority**: 🟢 Low | **Risk Reduction**: Moderate

After closing the USDT borrow (Tx 1), build a stablecoin buffer:

```
Target stablecoin allocation:  $3,861.88 (8% of portfolio)
Current stablecoins:           $187.22 USDC
Gap:                           $3,674.66

Source (partial):
  - Reduce Kamino USDC supply by $2,000 (keep $8,000 in Kamino)
  - Keep $1,674.66 as target for next rebalance cycle
```

Hold stablecoins as:
- 60% USDC ($2,317) — most liquid
- 25% USDT ($965) — diversification
- 15% PYUSD ($579) — emerging stablecoin with yield programs

---

## Execution Order

| Step | Transaction              | Gas (est.) | Value Impact    | Risk Change    |
|------|--------------------------|-----------|-----------------|----------------|
| 1    | Collect CLMM fees        | $0.78     | +$125.35        | None           |
| 2    | Repay USDT borrow        | $0.45     | Save $170/yr    | ↓ Liquidation  |
| 3    | Rebalance JUP/SOL range  | $1.20     | Neutral         | ↓ IL risk      |
| 4    | Stake idle SOL → JitoSOL | $0.30     | +$29.50/yr      | None           |
| 5    | Supply idle USDC         | $0.15     | +$15.76/yr      | ↑ Kamino exp.  |
| 6    | Build stablecoin buffer  | $0.60     | Neutral         | ↓ Concentration|

**Total estimated gas**: ~$3.48 (0.022 SOL)
**Total annual yield improvement**: ~$215/year
**Total immediate value unlocked**: $125.35 in fees

---

## Post-Rebalance Portfolio

| Category       | Value        | % of Portfolio | Change         |
|----------------|-------------|----------------|----------------|
| CLMM / DLMM    | $8,689.24   | 18.0%          | -1.5% (reduced IL) |
| Lending Supply | $13,843.95  | 28.7%          | -14.4%         |
| Lending Borrow | $0.00       | 0.0%           | +10.8% (closed) |
| Staking        | $9,053.74   | 18.8%          | +3.3%          |
| Stablecoins    | $3,861.88   | 8.0%           | +7.6%          |
| Other Tokens   | $579.69     | 1.2%           | 0%             |
| Buffer / Gas   | $965.47     | 2.0%           | +2.0%          |

**Risk score improvement**: 58 → **72** (estimated)

---

## What NOT to Change

| Position              | Reason                                       |
|-----------------------|----------------------------------------------|
| SOL/USDC CLMM         | Solid range, healthy APR, well-centered      |
| mSOL/SOL CLMM         | Low IL, stable pair, good delta-neutral      |
| Marinade native stake  | Diversification from liquid staking          |
| BONK/SOL DLMM         | Too small to matter ($130), let it ride      |
| MarginFi JitoSOL      | Good collateral asset, no borrow risk        |

---

## Monitoring Schedule

| Frequency | Check                                        |
|-----------|----------------------------------------------|
| Daily     | JUP/SOL range position (if not rebalanced)   |
| Daily     | Kamino LTV ratio                             |
| Weekly    | CLMM fee accumulation — collect if > $50     |
| Weekly    | Target allocation drift                      |
| Monthly   | Protocol risk reassessment                   |
| Monthly   | Full rebalance review                        |
