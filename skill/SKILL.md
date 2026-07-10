---
name: position-manager
description: Monitor, backtest, rebalance, and tax-track Solana concentrated-liquidity LP across Orca Whirlpools, Raydium CLMM, Meteora DLMM/DAMM v2, and Kamino vaults; realtime out-of-range gRPC/websocket alerts, IL-vs-HODL + fee-APR backtest, cross-DEX yield routing, simulate-first human-confirm rebalance, and a FIFO/HIFO/SPECID tax-lot ledger.
user-invocable: true
---

# Position Manager (CLMM Command Center)

Full concentrated-liquidity LP lifecycle across Orca Whirlpools / Raydium CLMM / Meteora DLMM + DAMM v2 / Kamino vaults: realtime out-of-range alerting, IL-vs-HODL + fee-APR backtesting, cross-DEX yield routing, simulate-first rebalancing, and a tax-lot ledger.

**Prior art (honest):** single-venue liquidity skills/SDKs and hosted rebalancing bots already exist. This builds out the official `solanabr/position-manager-skill` seed (a level-up of that pattern). The edge is the combination: realtime gRPC/websocket alerts (not polling), backtesting with break-even width, cross-DEX routing, and a confirm-gated rebalance - in one router that delegates Anchor work to `../solana-dev`. This is scaffolding + knowledge, never a hosted/auto-running bot.

## Source precedence (apply in order)

1. **On-chain account state** (whirlpool/pool/position accounts) is ground truth.
2. **SDK quote / simulation** is next - use for pricing and rebalance sizing.
3. **Cached values** are last resort and must be labeled stale.
4. **Never** auto-execute a fund-moving or signing transaction without an explicit typed human confirmation.
5. **Always** `rpc.simulateTransaction` before submit (you pay the CU limit either way).
6. **Enforce caps**: slippage, max-notional, max-position, daily-loss, kill-switch; default `DRY_RUN=true`, `REQUIRE_CONFIRM=true`. No bypass flag.
7. **Delegate** all Anchor / program / IDL / tx-signing / priority-fee plumbing to `../solana-dev` via `references/delegation.md`. Delegate swaps to the jupiter skill where relevant.

## Task Routing Guide

Open exactly ONE leaf per task.

| User asks about... | Leaf |
| --- | --- |
| list / track / show positions, unclaimed fees, in-range | `references/positions.md` |
| realtime / out-of-range / websocket / gRPC alerts | `references/streaming.md` |
| IL vs HODL / fee APR / backtest / range width | `references/backtesting.md` |
| best yield / compare APR / where to LP | `references/yield-routing.md` |
| Kamino vault / auto-compound | `references/kamino-vaults.md` |
| rebalance / recenter / close+reopen / execute | `references/rebalancing.md` |
| taxes / cost basis / FIFO / HIFO / lots | `references/tax-lots.md` |
| Anchor / program / IDL / sign tx / priority fee | `references/delegation.md` |
| package / version / which SDK | `references/sdk-versions.md` |
| safety / caps / confirm gate / kill-switch | `references/safety-rails.md` |

## Progressive disclosure

- `templates/types.ts` - shared `LpPosition` contract (import everywhere).
- `templates/adapters/{orca,raydium,meteora,meteora-damm,kamino}.ts` - `fetchPositions(owner)` per venue (lazy SDK imports). `meteora-damm.ts` reads Meteora DAMM v2 (cp-amm).
- `templates/watcher.ts` - `startWatcher(opts)`, reconnecting stream.
- `templates/decoders.ts` - venue-aware `decodeCurrentTick(venue, data)` (SDK decoder first, verified raw offset fallback).
- `templates/il-backtest.ts` - `backtestRange(params)`.
- `templates/yield-compare.ts` - `compareYields(pair)`.
- `templates/rebalance.ts` - `planRebalance` / `executeRebalance` (confirm-gated).
- `templates/kamino-vault.ts` - Kamino vault helpers.
- `templates/tax-lots.ts` - `buildTaxLots(events, method)`.

## Agents

| Agent | Use when |
| --- | --- |
| `agents/lp-risk-analyst.md` | evaluating IL / range / exposure risk before a rebalance or deposit (opus) |
| `agents/stream-watcher.md` | wiring or debugging realtime gRPC/websocket out-of-range streams (sonnet) |

## Commands

| Command | Does |
| --- | --- |
| `/clmm-watch` | start realtime out-of-range watcher for an owner |
| `/clmm-backtest` | run IL-vs-HODL + fee-APR for a pair/range |
| `/clmm-compare` | compare cross-DEX fee APR / TVL for a pair |
| `/clmm-rebalance` | plan, simulate, then confirm-gate a rebalance |
| `/clmm-tax` | build a tax-lot ledger from events |
