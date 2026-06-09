---
description: CLMM position management for Orca Whirlpools, Raydium CLMM, and Meteora DLMM
---

# CLMM Position Management — Solana

## Overview

Concentrated Liquidity Market Maker (CLMM) positions let LPs provide liquidity
within a specific price range instead of across the full 0→∞ curve. This
capital-efficient design means higher fee earnings per dollar deployed — but
also means positions can go "out of range" and stop earning fees entirely.

---

## Supported Protocols (2026)

| Protocol | Program / DEX | Pool Type | Tick Spacing | Key Feature |
|----------|--------------|-----------|--------------|-------------|
| **Orca Whirlpools** | `whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc` | Whirlpool | 1, 2, 4, 8, 16, 64, 128 | Most popular CLMM on Solana; Token-2022 support |
| **Raydium CLMM** | `CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK` | Concentrated Pool | 1–300+ | Deep liquidity pairs; integrated with Raydium ecosystem |
| **Meteora DLMM** | `LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo` | DLMM (Dynamic Liquidity Market Maker) | Variable bin width | Discretized bins instead of continuous ticks; auto-rebalance option |

---

## Key Concepts

### Tick Ranges & Price Ranges

Every CLMM position is defined by a **lower tick** and **upper tick**. Ticks
map to discrete price points via:

```
price = 1.0001^tick
tick  = log(price) / log(1.0001)
```

For SOL/USDC where SOL = $180:
- `tick = ln(180) / ln(1.0001) ≈ 51,930`
- A range ±10% around current price: tick 47,200 → 56,650

**Tick spacing** (set per pool) determines valid tick boundaries. Position
ticks must be multiples of the pool's tick spacing.

### Liquidity Depth

Your position contributes a `liquidity` value proportional to the virtual
reserves within your tick range. Wider ranges → less liquidity per dollar.
Narrower ranges → more liquidity per dollar → higher share of fees.

```
fee_share = your_liquidity / total_liquidity_in_range
```

### Fee APR vs Price Range

| Range Width | Fee APR | Risk of Going OOR | Capital Efficiency |
|------------|---------|-------------------|--------------------|
| Ultra-narrow (±0.5%) | Very High (~200-1000%+) | Very High | Extreme |
| Narrow (±2-5%) | High (~50-200%) | High | High |
| Medium (±10-20%) | Moderate (~20-80%) | Moderate | Moderate |
| Wide (±30-50%) | Lower (~10-30%) | Low | Low |
| Full Range | Lowest (~5-15%) | Never | Minimal |

---

## Position Lifecycle

### 1. Open Position

```python
# Pseudocode: Open Orca Whirlpool position
open_position_ix = create_open_position_instruction(
    whirlpool=pool_address,
    owner=wallet,
    lower_tick=lower_tick_index,
    upper_tick=upper_tick_index,
    liquidity_amount=liquidity,
    token_max_a=max_token_a,  # slippage cap
    token_max_b=max_token_b,
)
```

**Pre-flight checklist:**
- [ ] Confirm current price is within your tick range
- [ ] Calculate expected token ratios at entry
- [ ] Set reasonable slippage limits (token_max_a/b)
- [ ] Check pool fee tier matches your strategy
- [ ] Verify tick spacing alignment

### 2. Monitor Position

Track these metrics continuously:

```
position_status:
  in_range: bool          # is current price within [lower_tick, upper_tick]
  current_price: float    # pool's current price
  lower_price: float      # position lower bound price
  upper_price: float      # position upper bound price
  token_a_amount: float   # tokens of A currently held by position
  token_b_amount: float   # tokens of B currently held by position
  uncollected_fees_a: float
  uncollected_fees_b: float
  fee_apr: float          # estimated annualized return
  impermanent_loss: float # vs holding
```

**In-range vs out-of-range detection:**
```python
def is_in_range(current_tick, lower_tick, upper_tick):
    return lower_tick <= current_tick <= upper_tick

def price_at_tick(tick):
    return 1.0001 ** tick
```

When out-of-range, the position holds 100% of the cheaper asset and earns
zero fees. This is the primary risk of narrow ranges.

### 3. Rebalance

Rebalancing = closing the old position and opening a new one around the
current price. Triggers:

- **Price drift**: Current price near range boundary (within 15-20%)
- **Time-based**: Scheduled rebalance every N hours/days
- **Threshold-based**: Fee APR dropped below target
- **Volatility-based**: High volatility period detected

```python
def should_rebalance(position, current_tick, config):
    tick_mid = (position.lower_tick + position.upper_tick) / 2
    drift = abs(current_tick - tick_mid) / (position.upper_tick - position.lower_tick)
    if drift > config.rebalance_threshold:  # e.g., 0.7
        return True
    if position.fee_apr < config.min_fee_apr:
        return True
    return False
```

**Rebalancing costs:**
- Transaction fees (~0.001 SOL)
- Slippage on swap portion (0.1-0.5%)
- Lost fees during rebalance window
- Consider: does expected fee gain exceed rebalance cost?

### 4. Close Position

Withdraw all liquidity + collect fees. Required when:
- Exiting the strategy entirely
- Pool is being deprecated
- Rebalancing (close + reopen)

---

## Position Sizing Strategies

### Single-Sided Entry
Deposit only one token type by setting range entirely above or below current
price. Useful for limit-order-style entries.

```
Example: Bullish on SOL
- Set range $185-$200 (above current $180)
- Deposit only USDC
- As SOL rises into range, USDC converts to SOL + earns fees
```

### Range Position
Standard LP with range around current price. Requires both tokens at entry.

### Full Range
Mimics traditional AMM. Maximum safety, minimum capital efficiency. Good for
pairs you want passive exposure to.

---

## Multi-Position Strategies

Deploy multiple positions across different price ranges:

```
Layer 1: Tight range ±3%  → 40% of capital → highest fee capture
Layer 2: Medium range ±10% → 35% of capital → moderate fees, more stable
Layer 3: Wide range ±25%  → 25% of capital → safety net, always in-range
```

**Benefits:**
- Some positions always in-range earning fees
- Tight positions generate outsized returns when price is stable
- Natural DCA effect as price moves through layers

---

## Fee Tracking

Collecting fees is separate from withdrawing liquidity. Uncollected fees sit
in the position account until claimed.

```python
# Query uncollected fees (Orca example via Helius DAS or direct RPC)
def get_position_fees(position_address, rpc_client):
    account = rpc_client.get_account_info(position_address)
    position = decode_whirlpool_position(account)
    return {
        "fee_owed_a": position.fee_owed_a,
        "fee_owed_b": position.fee_owed_b,
        "reward_owed": position.reward_infos,  # if pool has rewards
    }
```

**Collection strategy:**
- Auto-compound: Collect fees and add back to liquidity periodically
- Harvest: Collect fees to wallet, don't reinvest
- Threshold: Collect when accumulated fees exceed $X

---

## Protocol-Specific Quirks

### Orca Whirlpools
- Most mature CLMM on Solana
- Supports Token-2022 (transfer-fee tokens)
- WhirlpoolsConfig account controls fee tiers and protocol fee share
- Position NFTs are standard SPL tokens (can be transferred/sold)
- Reward emissions: pools can have up to 3 reward tokens
- Two-hop swaps for pairs without direct pool

### Raydium CLMM
- Uses `amm_config` accounts for fee tiers
- Positions are also NFT-based
- Often has deeper liquidity for major pairs
- Integrated with Raydium's broader ecosystem (AcceleRaytor, etc.)
- Supports oracle observation for TWAP

### Meteora DLMM
- **Different model**: Discretized "bins" instead of continuous ticks
- Each bin has a fixed price; liquidity sits in bins
- Variable bin widths (0.01% to 1%+ steps depending on pair)
- Can auto-rebalance via "dynamic fee" model
- Position = set of bins you provide liquidity across
- Generally higher base fees, but simpler rebalance mechanics
- `LiquidityBook` architecture: pairs have a `lb_pair` account
- Bin array accounts hold per-bin liquidity data

---

## Querying Positions via RPC/Helius

### List all CLMM positions for a wallet

```bash
# Helius DAS API — get all digital assets (includes LP position NFTs)
curl "https://api.helius.xyz/v0/addresses/${WALLET}/assets?api-key=${API_KEY}" \
  | jq '.items[] | select(.interface == "V1_NFT" or .interface == "ProgrammableNFT")'
```

### Get specific Orca Whirlpool position

```python
import struct

def decode_whirlpool_position(data: bytes):
    # Whirlpool position account layout (simplified)
    # Discriminator (8) + whirlpool (32) + deposit_timestamp (8)
    # + liquidity (16) + lower_tick (4) + upper_tick (4)
    # + fee_growth_a (16) + fee_growth_b (16)
    # + fee_owed_a (16) + fee_owed_b (16) + rewards (3×32)
    offset = 8  # skip discriminator
    whirlpool = data[offset:offset+32]; offset += 32
    liquidity = int.from_bytes(data[offset:offset+16], 'little'); offset += 16
    lower_tick = int.from_bytes(data[offset:offset+4], 'little', signed=True); offset += 4
    upper_tick = int.from_bytes(data[offset:offset+4], 'little', signed=True); offset += 4
    # ... fee growth and owed parsing
    return {"whirlpool": whirlpool, "liquidity": liquidity,
            "lower_tick": lower_tick, "upper_tick": upper_tick}
```

---

## Decision Framework

### When to Narrow Range
- Volatility is low (consolidation / range-bound market)
- You want maximum fee capture
- You can monitor frequently (every 1-4 hours)
- You're comfortable rebalancing often

### When to Widen Range
- High volatility / trending market
- You want "set and forget" (check daily or less)
- You prefer capital preservation over fee maximization
- The pair is highly correlated (e.g., stablecoin pairs)

### When to Use Full Range
- You want pure passive LP exposure
- The pair is very volatile and unpredictable
- You're LP-ing primarily for farming rewards, not fees

---

## Risk Checklist

- [ ] **Impermanent Loss**: Understand IL for your range width vs holding
- [ ] **Out-of-Range Risk**: Position earns nothing when OOR
- [ ] **Smart Contract Risk**: Protocol exploit possibility
- [ ] **Oracle Manipulation**: For reward-bearing token pools
- [ ] **Token-2022 Transfer Fees**: Can affect position economics
- [ ] **Rebalance Timing**: MEV/searchers may sandwich rebalance swaps
- [ ] **Gas Costs**: Frequent rebalancing on narrow ranges adds up
- [ ] **Protocol Fee Changes**: Protocols can adjust fee splits