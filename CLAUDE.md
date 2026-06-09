# CLAUDE.md — Position Manager Configuration

Configuration for Claude Code and Codex when working with DeFi positions.

## Progressive Disclosure: Position Data

When analyzing DeFi positions, load data in this order:

| Level | Data | When |
|-------|------|------|
| 1 | Position list (protocol, type, value) | Always on query |
| 2 | P&L details (cost basis, fees, returns) | On `/track-pnl` or P&L questions |
| 3 | Risk metrics (IL, health factor, alerts) | On `/check-risk` or risk questions |
| 4 | Transaction history | On detailed analysis or disputes |
| 5 | Raw on-chain data | Only for debugging or verification |

## Agent Routing

Route tasks to the appropriate agent:

| Task | Agent | Description |
|------|-------|-------------|
| Position overview | `position-analyst` | Fetch and display all positions |
| Value calculation | `position-analyst` | Current values, totals |
| P&L computation | `position-analyst` | Cost basis, realized/unrealized |
| IL calculation | `risk-manager` | Impermanent loss analysis |
| Liquidation check | `risk-manager` | Health factor monitoring |
| Concentration risk | `risk-manager` | Portfolio diversification |
| Rebalance suggestions | `rebalance-advisor` | Range/parameter optimization |
| New position setup | `rebalance-advisor` | Protocol/range selection |
| Trade journaling | `rebalance-advisor` | Record actions and reasoning |

## Commands Quick Reference

| Command | Agent | Description |
|---------|-------|-------------|
| `/analyze-positions` | position-analyst | Full position analysis |
| `/track-pnl` | position-analyst | P&L with cost basis |
| `/check-risk` | risk-manager | Risk assessment |
| `/suggest-rebalance` | rebalance-advisor | Rebalancing suggestions |
| `/open-position` | rebalance-advisor | New position guide |

## Development Workflow

### When Working on Position Analysis

1. Always fetch fresh on-chain data (no stale prices for valuations)
2. Use `decimal.js` for all calculations — never native JS math
3. Handle missing positions gracefully (protocol API failures)
4. Present data in tables for readability
5. Flag anomalies (sudden large changes, unknown tokens)

### When Working on Risk Calculations

1. Calculate IL using the standard formula (see `rules/defi-calculations.md`)
2. Health factor: `collateral * threshold / borrow`
3. Risk score: weighted composite of all risk factors
4. Always show the breakdown, not just the final score
5. Conservative defaults — warn more, not less

### When Working on Rebalancing

1. Calculate all costs: tx fees, slippage, opportunity cost
2. Show break-even time for each suggestion
3. Present multiple options (conservative to aggressive)
4. Never auto-execute — always require user approval
5. Consider market conditions (high vol = wider ranges)

## Security Reminders

### Critical Rules

- **NEVER** expose private keys or seed phrases
- **NEVER** auto-execute transactions without user approval
- **ALWAYS** verify transaction details before presenting
- **ALWAYS** show exact amounts and destinations
- **ALWAYS** warn about slippage and price impact

### Price Data Integrity

- Critical operations (open/close positions) require fresh prices (<30s old)
- Never use cached prices for liquidation risk assessment
- Cross-reference prices from multiple sources when possible
- Flag significant price discrepancies between sources

### Calculation Integrity

- All financial math uses `decimal.js` with at least 18 decimal places (28+ precision recommended)
- Validate all inputs before calculation
- Return explicit errors, never NaN or silent failures
- Log precision warnings for debugging

## Supported Protocols Reference

### CLMM (Concentrated Liquidity)

| Protocol | Program ID | Key Fields |
|----------|------------|------------|
| Raydium CLMM | `CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK` | Position NFT, tick range |
| Orca Whirlpool | `whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc` | Position PDA, tick range |
| Meteora DLMM | `LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo` | Position PDA, bin range |

### Lending

| Protocol | Program ID | Risk Metric |
|----------|------------|-------------|
| Kamino | `KendFsFG6vFpYMV1QubitgVCZGKawdGQXeFbMYqKLGWE` | Health factor |
| Marginfi | `MFv2hWf31Z9kbCa1snEPYctwafyhdvnV7FZnsebVacA` | Health factor |
| Solend | `So1endDq2YkqhipRh3WViPa8hdiSpxWy6z3Z6tMCpAo` | Health factor |

### Staking

| Protocol | Token | Exchange Rate |
|----------|-------|---------------|
| Marinade | mSOL | mSOL/SOL |
| Jito | JitoSOL | JitoSOL/SOL |
| Sanctum | Various | Per-LST rate |

## Environment Variables

```
# Required
HELIUS_API_KEY=         # Helius RPC + API
BIRDEYE_API_KEY=        # Birdeye price data

# Optional
WALLET_ADDRESS=         # Default wallet to analyze
RISK_ALERT_THRESHOLD=   # Risk score threshold for alerts (default: 60)
DEFAULT_SLIPPAGE_BPS=   # Default slippage in basis points (default: 50)
```
