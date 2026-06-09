---
description: Run risk analysis on current positions — IL, liquidation, concentration, protocol risk
---

# Check Risk

Comprehensive risk analysis across all active DeFi positions.

## Usage

```
/check-risk [wallet_address] [--alert-level all|high|critical]
```

## Steps

### 1. Get All Active Positions

Fetch current positions and their parameters:

- Token pairs and amounts
- Price ranges (for CLMM)
- Collateral and borrow amounts (for lending)
- Protocol and pool details

### 2. Calculate Impermanent Loss

For each LP/CLMM position:

```
IL = 2 * sqrt(price_ratio) / (1 + price_ratio) - 1

where price_ratio = current_price / entry_price
```

Flag positions with:
- IL > 2%: ⚠️ Warning
- IL > 5%: 🔴 High risk
- IL > 10%: 🔴 Critical — consider closing

### 3. Check Health Factors (Lending)

For each lending/borrow position:

```
health_factor = (collateral_value * liquidation_threshold) / borrow_value
```

Risk levels:
- HF > 2.0: ✅ Safe
- HF 1.5–2.0: ⚠️ Monitor closely
- HF 1.2–1.5: 🔴 At risk — add collateral or repay
- HF < 1.2: 🔴 Critical — immediate action needed

### 4. Assess Concentration Risk

Evaluate portfolio distribution:

- **Protocol concentration**: No single protocol > 40% of portfolio
- **Token concentration**: No single token > 30% of portfolio
- **Strategy concentration**: Diversify across CLMM, lending, staking

### 5. Score Overall Risk

Calculate composite risk score (0-100):

| Factor | Weight | Score Range |
|--------|--------|-------------|
| IL exposure | 25% | 0-100 |
| Liquidation risk | 30% | 0-100 |
| Concentration | 20% | 0-100 |
| Protocol risk | 15% | 0-100 |
| Smart contract risk | 10% | 0-100 |

Overall risk levels:
- 0-30: ✅ Low risk
- 31-60: ⚠️ Medium risk
- 61-80: 🔴 High risk
- 81-100: 🔴 Critical

### 6. Generate Alerts

Present actionable alerts:

```
🛡️ Risk Analysis — 2026-01-15
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Overall Risk Score: 45/100 ⚠️ Medium

🔴 CRITICAL:
  • Orca SOL/USDC — IL at 8.2%, out of range 3 days

⚠️ WARNING:
  • Kamino health factor dropped to 1.6
  • 52% portfolio in Raydium (concentration)

✅ HEALTHY:
  • Marinade staking — stable, no issues
  • Drift perps — well within margin

Suggested Actions:
  1. Rebalance Orca position or close and re-enter
  2. Add collateral to Kamino or reduce borrow
  3. Diversify away from Raydium concentration
```

## Notes

- Risk scores are estimates, not financial advice
- On-chain data only — no off-chain positions tracked
- Alerts refresh every 5 minutes when active
