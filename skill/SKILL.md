# Position Manager Skill — CLMM Liquidity Position Management

> **Extends**: [solana-dev-skill](https://github.com/solana-foundation/solana-dev-skill) — Core Solana development
> **Dependencies**: `@raydium-io/raydium-sdk-v2`, `@orca-so/whirlpools-sdk`, `@meteora-ag/dlmm`, Node.js 18+

## What This Skill Is For

Manage concentrated liquidity positions across Solana's major DEXes — **Raydium CLMM**, **Orca Whirlpools**, and **Meteora DLMM**. Covers the full lifecycle: pool discovery → position opening → monitoring (IL, range, yield) → rebalancing → closing.

### Key Capabilities

| Capability | File |
|---|---|
| Quick start — dependencies, RPC setup, env vars | [`quickstart.md`](quickstart.md) |
| Discover pools and fetch pool data across DEXes | [`pool-discovery.md`](pool-discovery.md) |
| Open, monitor, adjust, and close positions | [`position-lifecycle.md`](position-lifecycle.md) |
| Detect out-of-range, calculate rebalance suggestions | [`rebalance-logic.md`](rebalance-logic.md) |
| Track and calculate impermanent loss | [`impermanent-loss.md`](impermanent-loss.md) |
| Evaluate risk: concentration, FDV, pair age, liquidity depth | [`risk-assessment.md`](risk-assessment.md) |
| Compare yields: fee tiers, native rewards, incentive stacking | [`yield-analysis.md`](yield-analysis.md) |
| SDK links, docs, references | [`resources.md`](resources.md) |

### Progressive Loading

This skill uses a **progressive disclosure** pattern — `SKILL.md` is the lightweight entry point. Specialized `.md` files load only when needed, saving tokens and context.

---

## Task Routing Guide

| User asks about… | Load this skill file |
|---|---|
| "Set up a position manager" / "install deps" | `quickstart.md` |
| "Find pools for TOKEN" / "show me available pools" | `pool-discovery.md` |
| "Open a CLMM position" / "add liquidity" | `position-lifecycle.md` |
| "My position is out of range" / "rebalance" | `rebalance-logic.md` |
| "What's the impermanent loss?" / "how much IL" | `impermanent-loss.md` |
| "Is this pool risky?" / "risk check" | `risk-assessment.md` |
| "What yield can I get?" / "compare rewards" | `yield-analysis.md` |
| "Where are the SDK docs?" / "references" | `resources.md` |

---

## Default Stack (June 2026)

| Layer | Choice |
|-------|--------|
| DEX SDKs | `@raydium-io/raydium-sdk-v2`, `@orca-so/whirlpools-sdk`, `@meteora-ag/dlmm` |
| Swap | Jupiter v6 Aggregator API |
| Runtime | Node.js 18+ / Bun 1.0+ |
| RPC | Helius / QuickNode / public (dedicated recommended) |
| Token | `@solana/spl-token` (Token-2022 support) |
| Wallet | Solana CLI keypair / burner wallet for automation |
| Math | `decimal.js`, `bn.js` |

---

## Operating Procedure

### 1. Classify the Task

| Task | Primary file | Secondary |
|------|-------------|-----------|
| Pool research / discovery | `pool-discovery.md` | `risk-assessment.md`, `yield-analysis.md` |
| Opening a position | `position-lifecycle.md` | `pool-discovery.md` |
| Monitoring / IL check | `impermanent-loss.md` | `position-lifecycle.md` |
| Rebalancing | `rebalance-logic.md` | `position-lifecycle.md` |
| Closing / exiting | `position-lifecycle.md` | — |

### 2. Safety Checks (Always)

- [ ] Verify the token contract address on DexScreener / CoinGecko — copycats are rampant (especially Pump.fun tokens)
- [ ] Check pair age — pools <7 days old carry significant risk
- [ ] Check top-10 wallet concentration — >50% supply in top 10 = extreme whale risk
- [ ] Check liquidity depth vs 24h volume — low depth + high volume = high slippage risk
- [ ] Calculate FDV vs Market Cap gap — wide gap = unlock overhang
- [ ] Use a small test position first on mainnet before committing significant capital
- [ ] Test on devnet when possible

### 3. Deliverables

Provide:
- Exact SDK method calls with parameters
- Pool/position state before and after each operation
- Transaction signatures for verification
- Yield projections with clear assumptions
- Risk flags as a checklist

### 4. Error Handling

| Error Pattern | Action |
|--------------|--------|
| RPC rate limited | Retry with backoff, switch to backup RPC |
| Transaction too large | Split into multiple instructions |
| Slippage exceeded | Adjust slippage tolerance (max 100 bps) |
| Token-2022 not supported | Fall back to legacy token handling |
| Position already closed | Verify on-chain state, don't double-close |
