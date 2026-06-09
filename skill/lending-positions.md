---
description: Lending and borrowing position management for Kamino, Solend, Marginfi, and Drift
---

# Lending Position Management — Solana

## Overview

Solana's lending protocols let users supply assets to earn interest and borrow
against collateral. Managing lending positions means monitoring health factors,
interest rates, and liquidation risk across protocols — especially during
volatile markets.

---

## Supported Protocols (2026)

| Protocol | Type | Key Feature |
|----------|------|-------------|
| **Kamino (Save/Lending)** | Leveraged lending | Automated vault strategies; concentrated liquidity lending |
| **Solend** | Classic lending | Oldest Solana lending market; multiple isolated pools |
| **Marginfi** | Cross-margin lending | Unified margin account; capital-efficient cross-collateral |
| **Drift** | Perp + lending | Integrated with perpetual futures; cross-margin |
| **Jupiter Lending** | Lending | Integrated with Jupiter aggregator ecosystem |

---

## Position Types

### Supply / Collateral Position
Deposit assets into a lending pool. Earns interest rate = utilization × borrow
rate × (1 - protocol reserve cut).

```python
supply_apy = pool_utilization * borrow_rate * (1 - reserve_factor)
# Example: 60% util × 8% borrow rate × (1 - 0.10) = 4.32% supply APY
```

### Borrow Position
Borrow assets against supplied collateral. Interest accrues continuously.

```python
borrow_interest = principal * (1 + borrow_rate / seconds_per_year) ** time_elapsed
```

### Leveraged Loop (Recursive Borrow-Supply)
Supply asset A → borrow asset B → swap B to A → supply more A → repeat.
Amplifies yield but also amplifies liquidation risk.

```
Example: SOL leveraged loop (3x)
1. Supply 10 SOL as collateral
2. Borrow 6 SOL worth of stablecoins (at 60% LTV)
3. Swap stablecoins → SOL
4. Supply 6 more SOL
5. Borrow again... net effect: ~30 SOL exposure from 10 SOL capital

Risk: If SOL drops 15%, liquidation cascade wipes position
```

---

## Health Factor

The critical metric. Health factor < 1.0 = liquidatable.

```
health_factor = sum(collateral_value_i × liquidation_threshold_i) / total_borrow_value
```

| Health Factor | Status | Action |
|--------------|--------|--------|
| > 2.0 | Safe | No action needed |
| 1.5 - 2.0 | Comfortable | Monitor during volatility |
| 1.2 - 1.5 | Caution | Consider adding collateral or repaying |
| 1.05 - 1.2 | Danger | Reduce borrow or add collateral NOW |
| < 1.0 | **Liquidatable** | Position may be liquidated by anyone |

```python
def health_factor(collaterals, borrows):
    total_collateral_weighted = sum(
        c.value * c.liquidation_threshold for c in collaterals
    )
    total_borrow = sum(b.value for b in borrows)
    if total_borrow == 0:
        return float('inf')
    return total_collateral_weighted / total_borrow
```

---

## Liquidation Thresholds (2026 Reference)

Each asset has protocol-specific parameters:

| Asset | Collateral Factor | Liquidation Threshold | Liquidation Bonus |
|-------|------------------|-----------------------|-------------------|
| SOL | 75-80% | 80-85% | 5-10% |
| USDC | 85-90% | 90-95% | 2-5% |
| USDT | 85-90% | 90-95% | 2-5% |
| mSOL | 75-80% | 80-85% | 5-10% |
| JitoSOL | 75-80% | 80-85% | 5-10% |
| BTC (wrapped) | 70-75% | 75-80% | 5-10% |
| ETH (wrapped) | 70-75% | 75-80% | 5-10% |
| Long-tail tokens | 40-60% | 50-70% | 10-20% |

*Values vary by protocol and market conditions. Always query live parameters.*

### Collateral Factor vs Loan-to-Value

- **Collateral Factor (CF)**: Max borrow power. E.g., SOL CF 80% means 10 SOL
  ($1,800) can support $1,440 in borrows.
- **Liquidation Threshold (LT)**: The actual trigger. Usually 5% above CF.
- **Loan-to-Value (LTV)**: Current borrow / max borrow. Keep below CF.

```
max_borrow = sum(collateral_value_i × collateral_factor_i)
current_ltv = total_borrow / max_borrow  # keep < 1.0
```

---

## Interest Rate Models

### Kinked Curve (Most Common)

Rates jump sharply at a "kink" utilization point:

```
if utilization < kink (e.g., 80%):
    rate = base_rate + (utilization / kink) × slope1
else:
    rate = base_rate + slope1 + ((utilization - kink) / (1 - kink)) × slope2
```

```
Example (USDC):
  base_rate = 1%, slope1 = 4%, slope2 = 40%, kink = 80%
  At 50% util: 1% + (0.5/0.8)×4% = 3.5%
  At 80% util: 1% + 4% = 5.0%
  At 95% util: 1% + 4% + (0.15/0.2)×40% = 35.0%  ← expensive!
```

**Implication**: Monitor pool utilization. High utilization = high borrow cost,
high supply APY, but also higher liquidation pressure if you're borrowing.

### Utilization-Based (Simpler)

Some pools use linear or step-function models.

---

## Borrow Utilization Tracking

```python
def pool_utilization(supplied, borrowed, reserves):
    total_supply = supplied + reserves
    if total_supply == 0:
        return 0.0
    return borrowed / total_supply
```

| Utilization | Meaning | Risk |
|------------|---------|------|
| < 50% | Low demand, low rates | Safe for borrowers |
| 50-80% | Normal, moderate rates | Normal conditions |
| 80-95% | High demand, steep rates | Watch for rate spikes |
| > 95% | Near-full utilization | Withdrawal risk for suppliers |

---

## Risk: Correlated Asset Liquidation Cascades

The most dangerous scenario on Solana:

1. SOL price drops sharply
2. SOL-collateral borrowers approach liquidation
3. Liquidators sell seized SOL, pushing price down further
4. mSOL/JitoSOL (highly correlated to SOL) also drop
5. Multi-asset collateral positions get liquidated
6. Cascade continues

**Mitigation:**
- Mix correlated and uncorrelated collateral (SOL + USDC)
- Keep health factor > 1.5 for correlated-asset positions
- Avoid max leverage on single volatile assets
- Monitor SOL/USD closely during high-volatility periods
- Have a "panic" transaction ready: repay borrows or add collateral

---

## Multi-Protocol Optimization

Spread risk and optimize yields across protocols:

```
Strategy Example:
  Kamino:  Supply SOL (best SOL supply APY due to vault strategies)
  Marginfi: Borrow USDC against SOL (best USDC borrow rates)
  Solend:  Isolated pool for long-tail collateral (deeper liquidation markets)
```

**Considerations:**
- Cross-protocol health factors are NOT unified — each protocol liquidates independently
- Moving collateral between protocols requires gas + slippage
- Keep reserves on each protocol for emergency top-ups
- Monitor protocol-specific risks (oracle lag, smart contract bugs)

---

## Emergency Unwind Procedure

When health factor drops dangerously:

```python
def emergency_unwind(position, urgency="high"):
    steps = []
    if urgency == "critical":
        # 1. Immediate partial repay using available wallet balance
        steps.append(("repay", min(wallet_balance, borrow_owed)))
        # 2. Withdraw collateral if health allows post-repay
        steps.append(("withdraw", available_withdrawal))
    elif urgency == "high":
        # 1. Add more collateral from wallet
        steps.append(("deposit_collateral", available_tokens))
        # 2. Partial repay
        steps.append(("repay_partial", borrow_owed * 0.2))
    else:
        # Planned unwind
        # 1. Swap assets to repay token
        # 2. Repay borrow
        # 3. Withdraw collateral
        steps.append(("swap_to_repay_token", borrow_owed))
        steps.append(("repay_full", borrow_owed))
        steps.append(("withdraw_all", collateral_balance))
    return steps
```

**Pre-signed emergency transactions:**
For critical positions, pre-build and sign (but don't submit) emergency
transactions. Store them. In a crisis, submit immediately without needing
to build the transaction under pressure.

---

## Querying Lending Positions

### Marginfi

```bash
# Marginfi accounts are grouped under a MarginfiGroup
# Each user has a MarginfiAccount with balances for each bank
curl -X POST "${RPC_URL}" -H "Content-Type: application/json" -d '{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "getProgramAccounts",
  "params": [
    "MFv2hWf31Z9kbCa1snEPYctwafyhdvnV7FZnsebVacA",
    {
      "filters": [
        {"memcmp": {"offset": 32, "bytes": "${WALLET_ADDRESS}"}}
      ]
    }
  ]
}'
```

### Kamino / Solend

```python
# Kamino lending positions
# Reserve accounts hold pool state; obligation accounts hold user positions
def get_kamino_obligation(rpc_client, obligation_address):
    account = rpc_client.get_account_info(obligation_address)
    data = account["result"]["value"]["data"]
    # Parse obligation: owner, deposits[], borrows[], deposited_value_usd,
    # borrowed_value_usd, allowed_borrow_value_usd, unhealthy_borrow_value_usd
    return decode_obligation(data)

def compute_health_from_obligation(obligation):
    if obligation.borrowed_value_usd == 0:
        return float('inf')
    return obligation.allowed_borrow_value_usd / obligation.borrowed_value_usd
```

### Health Factor APIs

```bash
# Kamino API
curl "https://api.kamino.finance/positions?owner=${WALLET}&env=mainnet-beta"

# Marginfi API
curl "https://app.marginfi.com/api/v1/accounts/${WALLET}"
```

---

## Monitoring Checklist

- [ ] Health factor > 1.5 for all positions
- [ ] Pool utilization < 90% for any pool you're borrowing from
- [ ] Interest rate not spiking (check kink position)
- [ ] Collateral asset prices stable (no flash crashes)
- [ ] Oracle prices updating correctly (no stale oracle risk)
- [ ] Sufficient wallet balance for emergency top-ups
- [ ] Emergency transactions pre-built for critical positions
- [ ] Protocol governance changes reviewed (risk parameter updates)