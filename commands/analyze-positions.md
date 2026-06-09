---
description: Analyze all DeFi positions for a wallet — show position overview, current values, risk status
---

# Analyze Positions

Comprehensive analysis of all DeFi positions across protocols for a given wallet.

## Usage

```
/analyze-positions [wallet_address]
```

If no wallet address is provided, use the connected wallet from the environment.

## Steps

### 1. Fetch Wallet Positions

Query position data from on-chain and indexed sources:

- **Helius API**: Fetch token accounts, program interactions, and position PDAs
- **Birdeye API**: Get current token prices and market data
- **Protocol-specific**: Query Raydium CLMM, Orca Whirlpool, Kamino, Marginfi positions

```typescript
const positions = await fetchAllPositions(walletAddress);
// Returns: { protocol, type, tokens, amounts, currentValue, ... }[]
```

### 2. Categorize by Type

Group positions into categories:

| Category | Protocols | Description |
|----------|-----------|-------------|
| **CLMM** | Raydium, Orca | Concentrated liquidity positions |
| **Standard AMM** | Meteora, Lifinity | Traditional liquidity pools |
| **Lending** | Kamino, Marginfi, Solend | Borrow/lend positions |
| **Staking** | Marinade, Jito, Sanctum | Liquid staking tokens |
| **Perps** | Drift, Jupiter Perps | Perpetual futures positions |

### 3. Calculate Current Values

For each position:

- Fetch current token prices from Birdeye/Jupiter
- Calculate position value = `tokenA_amount * priceA + tokenB_amount * priceB`
- For lending: position value = `supplied_value - borrowed_value`
- For staking: position value = `staked_amount * exchange_rate * price`

### 4. Check Risk Metrics

Evaluate each position against risk thresholds:

- **IL Risk**: Compare current price vs entry price range for CLMM
- **Liquidation Risk**: Health factor for lending positions (warn if < 1.5)
- **Concentration**: Check if >40% of portfolio in single protocol
- **Range Status**: Flag out-of-range CLMM positions

### 5. Generate Summary Table

Present a formatted overview:

```
┌─────────────┬──────────┬────────────┬──────────┬──────────┐
│ Protocol    │ Type     │ Value (SOL)│ P&L      │ Risk     │
├─────────────┼──────────┼────────────┼──────────┼──────────┤
│ Raydium     │ CLMM     │ 45.2       │ +12.3%   │ ⚠️ Range │
│ Kamino      │ Lending  │ 100.0      │ +5.1%    │ ✅ Safe  │
│ Marinade    │ Staking  │ 50.0       │ +6.8%    │ ✅ Safe  │
│ Orca        │ CLMM     │ 20.5       │ -3.2%    │ 🔴 OOR   │
├─────────────┼──────────┼────────────┼──────────┼──────────┤
│ TOTAL       │          │ 215.7      │ +7.4%    │          │
└─────────────┴──────────┴────────────┴──────────┴──────────┘
```

### 6. Flag Concerns

Highlight issues requiring attention:

- 🔴 **Out of range**: CLMM position no longer earning fees
- 🔴 **Low health factor**: Lending position at risk of liquidation
- ⚠️ **High concentration**: Over-allocated to single protocol
- ⚠️ **Stale position**: Position unchanged for >30 days
- ⚠️ **High IL**: Impermanent loss exceeds 5%

## Output

Return structured analysis with:
1. **Summary table** of all positions
2. **Total portfolio value** in SOL and USD
3. **Overall P&L** (realized + unrealized)
4. **Risk alerts** requiring action
5. **Suggested next steps** based on findings

## Notes

- Always use real-time on-chain data for valuations
- Cache prices for 30 seconds to avoid rate limits
- If a protocol query fails, mark positions as "unknown" rather than omitting
- Include transaction costs in any suggested actions
