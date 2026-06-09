---
description: Protocol-specific reference for 11 Solana DeFi protocols
---

# Protocol-Specific Reference for Solana DeFi

Detailed reference for protocols relevant to position management on Solana.

## Orca Whirlpools

### Architecture
Concentrated liquidity AMM built on Solana. Liquidity is allocated within price ticks.

### Key Concepts
- **Tick spacing**: Defines minimum price granularity. Common: 1 (stable pairs), 8, 64, 128 (volatile pairs).
- **Fee tiers**: 0.01%, 0.02%, 0.04%, 0.16%, 0.65%, 1.0%, 2.0%. Lower fees = tighter spreads = more volume but higher IL risk.
- **Position NFTs**: Each LP position is represented by an NFT (PDA account). The NFT holds range, liquidity, and fee info.
- **Reward farms**: Whirlpools can have reward tokens distributed to in-range positions proportionally.

### Position Data Layout
```python
# Whirlpool account (simplified)
{
    "whirlpool_address": "...",
    "token_mint_a": "...",
    "token_mint_b": "...",
    "tick_current_index": 1234,
    "sqrt_price": "...",
    "liquidity": "...",
    "fee_rate": 300,  # in hundredths of a bp
    "protocol_fee_rate": 300,
}

# Position account (simplified)
{
    "position_mint": "...",
    "liquidity": "...",
    "tick_lower_index": 1000,
    "tick_upper_index": 2000,
    "fee_growth_checkpoint_a": "...",
    "fee_growth_checkpoint_b": "...",
    "reward_infos": [...],
}
```

### Common Gotchas
- Position NFT must be fetched to read position state — no simple list endpoint.
- Fees are not auto-compounded; must be claimed manually (costs gas).
- Tick arrays must be initialized before creating positions at certain ranges.
- Minimum liquidity requirement for position creation.

### SDK/References
- `@orca-so/whirlpools-sdk` (TypeScript)
- `orca_whirlpools` (Rust)
- Program ID: `whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc`

---

## Raydium CLMM

### Architecture
Concentrated liquidity market maker, similar concept to Uniswap V3. Raydium also operates a standard AMM (legacy).

### Key Concepts
- **Concentrated vs Standard**: CLMM for concentrated ranges; legacy AMM for full-range.
- **Fee structures**: Variable fee tiers. Protocol takes a portion.
- **Position NFTs**: Similar to Orca, positions are NFT accounts.

### Position Data
```python
# CLMM Pool state (simplified)
{
    "mint_a": "...",
    "mint_b": "...",
    "observation_index": 0,
    "sqrt_price_x64": "...",
    "tick_current": 0,
    "liquidity": "...",
    "fee_rate": 2500,  # in hundredths of bp
}

# Personal position
{
    "pool_id": "...",
    "tick_lower": -1000,
    "tick_upper": 1000,
    "liquidity": "...",
    "fee_growth_inside_a": "...",
    "fee_growth_inside_b": "...",
}
```

### Common Gotchas
- Raydium CLMM accounts use different data layout than Orca — don't mix decoders.
- Need to handle both legacy AMM and CLMM positions separately.
- Reward farming may require staking the position NFT into a separate farm contract.

### SDK/References
- `@raydium-io/raydium-sdk` (TypeScript)
- Program ID: `CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK` (CLMM)

---

## Meteora DLMM

### Architecture
Dynamic Liquidity Market Maker — bins discrete price ranges into buckets. Liquidity within a bin has a single exchange rate. More capital-efficient than traditional AMMs for many pairs.

### Key Concepts
- **Bin-based pricing**: Each bin has a fixed price. Liquidity deposited into bins.
- **DLMM pools**: Dynamic fee adjustment based on volatility.
- **Position structure**: Positions span multiple bins.

### Key Addresses
- Program ID: `LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo`

### Common Gotchas
- Bins can be empty — no liquidity at certain prices means no swaps possible.
- Rebalancing involves moving liquidity across bins (higher gas than Orca/Raydium).
- Dynamic fees can spike during volatility, affecting expected returns.

---

## Jupiter

### Architecture
DEX aggregator + DeFi super-app on Solana.

### Features
- **Swap aggregation**: Routes across all major DEXs for best price.
- **Limit orders**: On-chain limit orders via Jupiter.
- **DCA**: Dollar-cost averaging into positions.
- **Perpetuals**: Jupiter perpetual futures (on-chain order book).

### API
```
GET https://quote-api.jup.ag/v6/quote
GET https://quote-api.jup.ag/v6/swap
GET https://api.jup.ag/price/v2?ids=SOL,USDC,...
```

### Key Addresses
- Program ID (v6): `JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4`

### Common Gotchas
- Slippage tolerance must be set correctly or transactions fail.
- Price impact for large swaps can be significant — always check.
- Jupiter price API may lag briefly during high volatility.

---

## Kamino

### Architecture
Automated DeFi vaults + lending protocol on Solana.

### Features
- **Automated vaults**: Managed LP positions (Orca, Raydium, Meteora). Auto-rebalance, auto-compound fees.
- **Lending**: Supply/borrow against collateral. Similar to Aave model.
- **Multiply**: Leveraged LP positions via borrow loops.

### Key Addresses
- Program ID: `Kamino...` (multiple programs for vaults and lending)

### Common Gotchas
- Vault shares may deviate from NAV due to rebalancing timing.
- Multiply positions amplify IL — risk management is critical.
- Lending utilization spikes can cause high borrow rates suddenly.

---

## Solend

### Architecture
Lending/borrowing protocol. Users supply assets to earn interest; borrowers pay interest.

### Key Concepts
- **Reserves**: Each asset has a reserve with interest rate model, oracle, and LTV parameters.
- **Obligation accounts**: User's borrow/supply positions aggregated.
- **Liquidation engine**: When health factor < 1, liquidators can repay debt and seize collateral at a discount.

### Health Factor
```
health_factor = sum(collateral_value × liquidation_threshold) / total_borrow_value
```
Liquidation triggers when health_factor < 1.0.

### Common Gotchas
- Utilization rate affects supply/borrow APY dynamically.
- Some reserves have borrow caps — can't borrow unlimited amounts.
- Oracle staleness can cause inaccurate health factors.

---

## Marginfi

### Architecture
Lending protocol with group-based risk management.

### Key Concepts
- **Group accounts**: Risk groups that share collateral.
- **Bank model**: Each asset has a "bank" with its own parameters.
- **Isolated vs Cross-margin**: Isolated positions have independent risk; cross-margin shares collateral.

### Common Gotchas
- Weighted assets value differs from spot price (discount applied to volatile assets).
- Liquidation involves a two-step process that may have slippage.

---

## Marinade

### Architecture
Liquid staking protocol. Stake SOL → receive mSOL (appreciating token).

### Key Concepts
- **mSOL**: Appreciates vs SOL as staking rewards accrue.
- **Instant unstake**: Swap mSOL→SOL via liquidity pool (small fee, ~0.3%).
- **Delayed unstake**: Unstake directly from validators (1-2 epochs, no fee).

### Key Addresses
- mSOL mint: `mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So`

### Common Gotchas
- mSOL/SOL rate always increases — selling mSOL at market may get less than fair value during low liquidity.
- Unstaking delay means capital is locked during the unstaking period.

---

## Jito

### Architecture
Liquid staking + MEV infrastructure.

### Key Concepts
- **JitoSOL**: LST that earns staking rewards + MEV tips.
- **Bundle transactions**: Jito bundles allow atomic multi-tx execution, reducing sandwich attack risk.
- **MEV tips**: Validators receive tips from Jito searchers.

### Key Addresses
- JitoSOL mint: `J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn`

### Common Gotchas
- JitoSOL may trade at slight premium to SOL due to MEV component.
- Bundle landing is not guaranteed during congestion.

---

## Sanctum

### Architecture
LST infrastructure: router, infinity pool, and validator LSTs.

### Key Concepts
- **LST Router**: Swap between any LSTs at fair value.
- **Infinity Pool**: Multi-LST liquidity pool.
- **Validator LSTs**: Custom LSTs for individual validators.

### Common Gotchas
- Newer validator LSTs may have thin liquidity.
- Router pricing depends on oracle accuracy.

---

## Drift

### Architecture
Decentralized perpetual futures exchange + spot lending.

### Key Concepts
- **Perpetuals**: Trade with up to 10x leverage on SOL, BTC, ETH, and more.
- **Spot lending**: Supply/borrow assets.
- **Insurance fund**: Covers bad debt from liquidations.

### Common Gotchas
- Funding rates can be volatile and significantly affect PnL.
- Liquidation slippage during volatile markets can be severe.