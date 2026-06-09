---
description: Staking position management for Marinade, Jito, and Sanctum liquid staking
---

# Staking Position Management — Solana

## Overview

Solana staking earns yield by delegating SOL to validators who secure the
network. Options range from native staking (direct delegation) to liquid
staking tokens (LSTs) that remain liquid and composable in DeFi.

---

## Supported Protocols (2026)

| Protocol | Token | Type | Base APY | MEV Boost |
|----------|-------|------|----------|-----------|
| **Marinade** | mSOL | Liquid Staking | ~7-8% | No (standard) |
| **Jito** | JitoSOL | Liquid Staking | ~7-8% | Yes (+1-2%) |
| **Sanctum** | Various LSTs | LST Router/Aggregator | Varies | Depends on validator |
| **Native Staking** | — | Direct delegation | ~6-7% | Only via Jito validators |
| **BlazeStake** | bSOL | Liquid Staking | ~7-8% | Partial |
| **Jupiter Staked SOL** | JupSOL | Liquid Staking | ~7-8% | Yes |

---

## Liquid Staking vs Native Staking

| Factor | Native Staking | Liquid Staking (LST) |
|--------|---------------|----------------------|
| Liquidity | Locked during unstake (~2 days) | Liquid 24/7 via DEX |
| DeFi composability | None | Full (LP, lend, borrow) |
| MEV rewards | Only if delegating to Jito validators | JitoSOL captures MEV |
| Smart contract risk | Minimal | Present (pool contracts) |
| Slashing risk | Yes (minimal on Solana) | Shared across pool |
| Validator choice | Full control | Pool decides (or you choose via Sanctum) |
| APY spread | 6-7% | 7-9% (with MEV) |
| Unstaking delay | ~2 days (1 epoch) | Instant via DEX (at market price) |

### When to Use Native Staking
- Large holdings you won't need soon
- Want to support a specific validator
- Minimizing smart contract exposure
- Maximum simplicity

### When to Use Liquid Staking
- Want DeFi composability (use as collateral, LP, etc.)
- Want instant liquidity via DEX
- Want MEV rewards (JitoSOL)
- Comfortable with smart contract risk

---

## APY Comparison (2026 Estimates)

```
Native Staking (avg validator):     ~6.5-7.0% APY
JitoSOL:                            ~7.5-9.0% APY (includes MEV)
mSOL:                               ~7.0-7.5% APY
bSOL:                               ~7.0-7.5% APY
JupSOL:                             ~7.5-8.5% APY
Sanctum Infinity (INF):             ~7.5-8.5% APY (diversified)
```

*APYs fluctuate with network activity, validator performance, and MEV capture.*

---

## Stake Pool Mechanics

### Exchange Rate (LST → SOL)

LSTs accrue value over time. 1 mSOL today = ~1.07 SOL (it appreciates).

```python
lst_exchange_rate = total_sol_in_pool / total_lst_supply
# Example: Pool has 1,000,000 SOL staked, 930,000 mSOL outstanding
# Rate = 1,000,000 / 930,000 = 1.075 SOL per mSOL
```

The exchange rate increases as staking rewards compound into the pool.

### Pool Fees

| Protocol | Fee | Notes |
|----------|-----|-------|
| Marinade | ~2-6% of rewards | Split between treasury and insurance fund |
| Jito | ~4% of rewards | Plus MEV commission (~3-5% of MEV) |
| Sanctum | Varies by LST | Validator-level fees |
| BlazeStake | ~2-3% | Community-governed |

---

## Validator Selection Criteria

For native staking or Sanctum-based delegation:

| Criterion | Why It Matters |
|-----------|---------------|
| **Uptime** | Downtime = missed rewards |
| **Commission** | % of rewards kept by validator (0-10%) |
| **Vote Credits** | Voting accuracy; missed votes reduce rewards |
| **Stake Concentration** | Avoid over-concentration (decentralization) |
| **MEV Policy** | Do they run Jito? What's their MEV commission? |
| **Track Record** | History of slashing, misbehavior |
| **Client Diversity** | Prefer non-`agave` (formerly `solana`) clients for network health |

### Delegation Strategy

- Spread across 2-5 validators for redundancy
- Mix high-performance (< 2% commission) with trusted long-standing validators
- Avoid top-20 validators by stake weight (decentralization)
- Check `validators.app` or `stakewiz.com` for live metrics

---

## LST Price Premium/Discount Tracking

LSTs can trade above or below their fair exchange rate on DEXs:

```python
fair_value = lst_exchange_rate * sol_price
market_price = get_dex_price(lst_mint, sol_mint)
premium = (market_price - fair_value) / fair_value

# premium > 0: LST trading at premium (bullish demand)
# premium < 0: LST trading at discount (selling pressure)
```

| Premium | Meaning | Action |
|---------|---------|--------|
| +2-5% | High demand for LST in DeFi | Consider minting LST to sell at premium |
| ±0-1% | Normal | No action |
| -1-3% | Mild discount | Consider buying LST for instant unstake arbitrage |
| < -3% | Significant discount | Potential depeg risk; investigate |

---

## Unstaking Periods

| Method | Time | Cost |
|--------|------|------|
| Native unstake | ~2 days (1 epoch) | 0 |
| Sell LST on DEX | Instant | Slippage (0.01-0.5%) |
| Sanctum Instant Unstake | Near-instant | Small fee (0.1-0.3%) |
| Marinade delayed unstake | ~2 days | 0 |

---

## MEV Rewards (Jito)

Jito validators run a modified client that captures MEV (Maximal Extractable
Value) from arbitrage, liquidations, and other on-chain activity.

- **JitoSOL** holders receive a share of MEV tips automatically
- MEV adds ~1-2% APY on top of base staking rewards
- JitoSOL is the dominant LST for MEV-enhanced yield
- MEV yield varies: high during volatile markets, lower in calm periods

```python
jitosol_apy = base_staking_apy + mev_boost_apy
# base_staking_apy ≈ 6.5-7.0%
# mev_boost_apy ≈ 1.0-2.5% (varies with market activity)
# Total: ~7.5-9.5%
```

---

## Position Tracking Across Multiple LSTs

```python
def get_staking_positions(wallet, rpc_client):
    positions = []

    # 1. Check for native stake accounts
    stake_accounts = get_stake_accounts_for(wallet)  # RPC: getStakeAccountsByStakeAuth
    for sa in stake_accounts:
        positions.append({
            "type": "native",
            "validator": sa.delegation.voter_pubkey,
            "active_stake": sa.delegation.active_stake,
            "deactivating": sa.deactivating,
            "apy": estimate_validator_apy(sa.delegation.voter_pubkey),
        })

    # 2. Check for LST token balances
    lst_tokens = {
        "mSOL": "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So",
        "JitoSOL": "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn",
        "bSOL": "bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1",
        "JupSOL": "jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sNLdosBjAzgV",
    }
    for name, mint in lst_tokens.items():
        balance = get_token_balance(wallet, mint)
        if balance > 0:
            rate = get_lst_exchange_rate(mint)
            positions.append({
                "type": "liquid",
                "token": name,
                "lst_balance": balance,
                "sol_equivalent": balance * rate,
                "exchange_rate": rate,
            })

    return positions
```

---

## Querying Stake Accounts

### Native Stakes via RPC

```bash
# Get all stake accounts delegated by a wallet
curl -X POST "${RPC_URL}" -H "Content-Type: application/json" -d '{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "getStakeActivation",
  "params": ["${STAKE_ACCOUNT_PUBKEY}"]
}'
```

### LST Exchange Rates

```python
# mSOL exchange rate from Marinade reserve account
def get_msol_rate(rpc_client):
    # Marinade's State account holds the SOL/mSOL ratio
    marinade_state = "8szGkuLTAux9XMgZ2vtY39jVSowEcpBfFfD8hXSEqdGC"
    data = rpc_client.get_account_info(marinade_state)
    state = decode_marinade_state(data)
    return state.total_sol_balance / state.m_sol_supply

# JitoSOL exchange rate
def get_jitosol_rate(rpc_client):
    # StakedSolAccount or pool account holds the rate
    jito_pool = "J147bRgJd59ji5Qn4uGDkYKPr3bSTKt7V3Aj5vCmb3Ci"
    data = rpc_client.get_account_info(jito_pool)
    pool = decode_jito_pool(data)
    return pool.total_sol_staked / pool.jitosol_supply
```

---

## Strategy Recommendations

### Conservative
- 60% JitoSOL (liquid, MEV yield)
- 30% native staking to trusted validator
- 10% Sanctum INF (diversified LST)

### Yield-Maximizing
- 70% JitoSOL
- 20% mSOL (use as Kamino/Marginfi collateral)
- 10% active LST rotation based on APY spreads

### DeFi Composability
- 50% JitoSOL (as lending collateral)
- 30% mSOL (Orca/Solend integrations)
- 20% bSOL or JupSOL (pool diversity)

---

## Monitoring Checklist

- [ ] LST exchange rates trending correctly (monotonic increase)
- [ ] No depeg events (LST trading > 1% below fair value)
- [ ] Validator uptime > 99% for native stakes
- [ ] Commission rates haven't changed
- [ ] No slashing events on delegated validators
- [ ] MEV rewards flowing as expected (JitoSOL APY within range)
- [ ] Unstaking queues not congested (check epoch schedule)