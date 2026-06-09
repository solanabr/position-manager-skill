---
name: position-manager
description: DeFi position management for Solana — CLMM tracking, impermanent loss monitoring, rebalancing, lending positions, staking, P&L tracking, and portfolio analytics across Orca Whirlpools, Raydium CLMM, Meteora DLMM, Jupiter, Kamino, Marinade, and Jito.
user-invocable: true
---

# Solana DeFi Position Manager

Comprehensive position management and analytics for Solana DeFi protocols. Track concentrated liquidity positions, monitor impermanent loss, manage lending/borrowing exposure, stake efficiently, and maintain a full P&L picture across your entire DeFi portfolio.

## What This Skill Does

This skill provides actionable intelligence for DeFi position management on Solana. It covers:

- **CLMM Position Tracking** — Real-time monitoring of concentrated liquidity positions across Orca Whirlpools, Raydium CLMM, and Meteora DLMM
- **Risk Metrics** — Impermanent loss calculations, liquidation risk monitoring, and out-of-range alerting
- **Rebalancing** — Data-driven suggestions for repositioning liquidity to maximize fee capture and minimize IL
- **Lending & Staking** — Position tracking for Kamino, Marinade, Jito, and other yield protocols
- **P&L Tracking** — Historical and real-time profit/loss across all DeFi activities
- **Portfolio Analytics** — Unified dashboard view of protocol exposure, yield composition, and risk allocation

Use this skill whenever you need to analyze, monitor, or manage DeFi positions on Solana. It provides the analytical backbone — agent capabilities handle the actual transaction execution.

## Task Routing Guide

Use the table below to determine which skill file to load for a given user task. Load only what is needed for the current request.

| Task | Load This File |
|------|---------------|
| Track or inspect CLMM positions | `clmm-positions.md` |
| Calculate impermanent loss for a position | `risk-metrics.md` |
| Alert on out-of-range CLMM positions | `clmm-positions.md` |
| Get rebalancing suggestions | `rebalancing.md` |
| View lending or borrowing positions | `lending-positions.md` |
| Check staking positions and yields | `staking-positions.md` |
| Calculate profit/loss across protocols | `pnl-tracking.md` |
| Full portfolio analytics and allocation | `portfolio-analytics.md` |
| Protocol-specific mechanics or quirks | `protocols.md` |
| Fetch on-chain position data | `on-chain-data.md` |
| Trade journal / log a trade | `templates/trade-journal.md` |
| Tax report / cost basis | `pnl-tracking.md` |
| Token price / market data | `on-chain-data.md` |
| Portfolio optimization / allocation | `portfolio-analytics.md` |
| Avoid common mistakes before acting | `pitfalls.md` |

### Quick Decision Tree

- **"What do I have?"** → `on-chain-data.md` → `clmm-positions.md`
- **"Am I losing money?"** → `risk-metrics.md` → `pnl-tracking.md`
- **"Should I move my liquidity?"** → `clmm-positions.md` → `rebalancing.md`
- **"Am I at risk of liquidation?"** → `lending-positions.md` → `risk-metrics.md`
- **"How is my portfolio allocated?"** → `portfolio-analytics.md`
- **"How do I avoid mistakes?"** → `pitfalls.md`

## Operating Procedure

Always follow this sequence when handling a DeFi position management request. This order matters — analysis before action prevents costly mistakes.

### 1. Position Analysis First

Before suggesting any action, gather the current state of the user's positions:

- Load `on-chain-data.md` if you need to fetch fresh position data from chain
- Load `clmm-positions.md` for concentrated liquidity position details (tick ranges, fee growth, liquidity depth)
- Load `lending-positions.md` for borrow positions, health factors, and collateral ratios
- Load `staking-positions.md` for staked SOL, mSOL, JitoSOL, and bSOL positions

Present a clear summary of all positions with their current state before proceeding.

### 2. Risk Assessment Second

With positions in hand, evaluate risk across all positions:

- Load `risk-metrics.md` to calculate impermanent loss, liquidation prices, and health factors
- Check whether any CLMM positions are out of their price range
- Identify positions with concentrated risk (single protocol, correlated assets)
- Assess protocol-level risk factors (smart contract maturity, TVL trends)

Summarize risks in order of severity. Flag anything that needs immediate attention.

### 3. Action Suggestions Third

Only after understanding positions and risk should you recommend actions:

- Load `rebalancing.md` if positions need repositioning to optimize returns
- Load `pnl-tracking.md` for historical context before suggesting changes
- Load `portfolio-analytics.md` for allocation-aware recommendations
- **Always load `pitfalls.md` before suggesting any action** to avoid known traps

Frame suggestions as options with clear trade-offs, not directives.

### 4. Confirm Before Execute

Never execute transactions without explicit user confirmation. For every proposed action, present:

- Current position state with exact numbers
- Proposed change with clear rationale
- Expected outcome (new range, new health factor, expected yield)
- Risks and worst-case scenarios
- Estimated transaction cost

Wait for user approval before proceeding to execution via agent capabilities.

## Escalation Criteria

**Immediately warn the user** when any of the following conditions are detected during position analysis:

| Condition | Severity | Required Action |
|-----------|----------|----------------|
| CLMM position out of range > 24 hours | ⚠️ High | Suggest rebalancing or repositioning immediately |
| CLMM position out of range > 72 hours | 🔴 Critical | Strongly recommend action — fees being missed |
| Impermanent loss > 5% on any position | ⚠️ High | Present IL calculation and exit scenarios |
| Impermanent loss > 10% on any position | 🔴 Critical | Recommend immediate review and potential exit |
| Lending health factor < 1.5 | 🔴 Critical | Immediate liquidation risk alert |
| Lending health factor < 1.2 | 🔴 Critical | Urgent: recommend partial repayment or collateral top-up NOW |
| Single protocol > 60% of portfolio | ⚠️ Medium | Suggest diversification strategy |
| Single asset pair > 40% of portfolio | ⚠️ Medium | Flag concentration risk |
| Staking unlock date < 48 hours | ℹ️ Info | Remind user of upcoming unstake availability |
| Unusual fee revenue drop (>50% vs 7-day avg) | ⚠️ Medium | Investigate cause, check if position moved out of range |
| Token with suspicious price action (>$20% move in 1hr) | ⚠️ High | Check if positions are affected, assess IL spike |

### Escalation Messaging

For critical alerts, structure your message as:

1. **🚨 ALERT** — State the problem clearly
2. **Current state** — Show the numbers
3. **Risk** — What happens if no action is taken
4. **Recommended action** — What to do now
5. **Alternatives** — Other options with trade-offs

## Related Skills & Commands

This skill integrates with other Solana ecosystem capabilities:

- **solana-agent** — Core Solana wallet operations, transaction building, and RPC access. Required for executing any position changes.
- **jupiter-swap** — Token swaps via Jupiter aggregator. Used during rebalancing to swap tokens before repositioning liquidity.
- **token-lookup** — Token metadata, pricing, and verification. Used to validate token pairs and fetch current prices.

**Division of responsibility:** This skill handles analysis, monitoring, and recommendations. Agent capabilities handle transaction construction, signing, and submission. Never conflate the two — always present analysis first, then offer to execute only after confirmation.

## Progressive Disclosure Map

Load skill files progressively based on what the user needs. Do not load everything at once — load files incrementally as the analysis deepens.

### Scenario: "How are my DeFi positions doing?"
```
1. on-chain-data.md     — fetch current positions from chain
2. clmm-positions.md    — analyze CLMM state and tick ranges
3. risk-metrics.md      — calculate IL and risk factors
4. pnl-tracking.md      — show P&L summary with historical context
```

### Scenario: "Should I rebalance my Orca position?"
```
1. clmm-positions.md    — current position state and fee accrual
2. risk-metrics.md      — IL calculation and fee-vs-IL analysis
3. rebalancing.md       — rebalance candidates and optimal strategy
4. pitfalls.md          — common rebalancing mistakes to avoid
```

### Scenario: "What's my lending risk?"
```
1. lending-positions.md — all lending/borrow positions with health factors
2. risk-metrics.md      — liquidation prices, health factor trends
3. portfolio-analytics.md — lending exposure as % of total portfolio
```

### Scenario: "Show me everything across all protocols"
```
1. on-chain-data.md     — full position fetch across all protocols
2. clmm-positions.md    — CLMM summary (Orca, Raydium, Meteora)
3. lending-positions.md — lending summary (Kamino)
4. staking-positions.md — staking summary (Marinade, Jito)
5. pnl-tracking.md      — consolidated P&L across all positions
6. portfolio-analytics.md — full allocation and risk view
```

### Scenario: "I want to exit a position"
```
1. clmm-positions.md or lending-positions.md — position details
2. risk-metrics.md      — current IL, exit cost, and tax implications
3. pnl-tracking.md      — historical P&L for context
4. pitfalls.md          — exit mistakes to avoid (slippage, timing, etc.)
```

### Scenario: "I'm new to DeFi, what should I do?"
```
1. protocols.md         — overview of supported protocols and their mechanics
2. portfolio-analytics.md — current portfolio state (if positions exist)
3. pitfalls.md          — essential mistakes to avoid
4. risk-metrics.md      — understand risk before deploying capital
```

### Scenario: "Why is my yield dropping?"
```
1. clmm-positions.md    — check if position is out of range
2. risk-metrics.md      — check for IL eating into returns
3. pnl-tracking.md      — historical yield comparison
4. protocols.md         — check if protocol mechanics changed
5. rebalancing.md       — suggest repositioning if appropriate
```

## File Reference

All skill files are located in the `position-manager/` directory:

| File | Purpose |
|------|---------|
| `SKILL.md` | This file — routing hub, operating procedures, and escalation rules |
| `clmm-positions.md` | Concentrated liquidity position tracking, tick analysis, and range monitoring |
| `risk-metrics.md` | Impermanent loss calculation, liquidation risk, health factors, and volatility analysis |
| `rebalancing.md` | Rebalancing strategies, optimal range calculation, and execution guidance |
| `lending-positions.md` | Lending and borrowing position management, health factor monitoring |
| `staking-positions.md` | Staking position tracking across Marinade, Jito, Sanctum, and others |
| `pnl-tracking.md` | Profit/loss calculation, historical tracking, and yield attribution |
| `portfolio-analytics.md` | Portfolio-wide analytics, allocation views, and diversification analysis |
| `protocols.md` | Protocol-specific details, mechanics, quirks, and known issues |
| `on-chain-data.md` | On-chain data fetching, parsing, and caching strategies |
| `pitfalls.md` | Common mistakes, antipatterns, and how to avoid them |
| `templates/trade-journal.md` | Trade journal template for logging DeFi actions and reasoning |
