---
name: position-manager
description: >-
  Use when managing concentrated-liquidity (CLMM/DLMM) positions on Solana —
  Orca Whirlpools, Raydium CLMM, and Meteora DLMM. Helps fetch open positions,
  estimate impermanent loss vs HODL, detect out-of-range (fee-idle) positions,
  and propose concrete rebalances. Load this when a user mentions LP positions,
  liquidity ranges, ticks/bins, impermanent loss, out-of-range, or rebalancing
  on Solana DEXs.
license: MIT
---

# Position Manager (Solana CLMM/DLMM)

A focused skill for managing **concentrated-liquidity** positions on Solana.
It extends the core `solana-dev-skill` (RPC, wallets, transactions) with
domain knowledge and workflows specific to LP position management.

## When to use this skill
Reach for it when the user wants to:
- See their open CLMM/DLMM positions across Orca / Raydium / Meteora.
- Understand or quantify **impermanent loss** for a concentrated range.
- Know whether a position is **out of range** (earning no fees) and how far.
- Get a **rebalance plan** (re-center, widen/narrow) sized to volatility and cost.

Do **not** auto-execute swaps or liquidity moves. This skill **analyzes and
recommends**; the user signs and executes deliberately. See `rebalancing.md`.

## Progressive loading — routing table
Load only the file you need for the task at hand (keep context lean):

| Load this file | When the task is about |
|---|---|
| `concepts.md` | CLMM/DLMM fundamentals: ticks, bins, ranges, fee mechanics |
| `protocols.md` | Reading positions on a specific DEX (Orca / Raydium / Meteora) — SDKs, account layouts, RPC calls |
| `impermanent-loss.md` | Quantifying IL for a concentrated range vs HODL / vs full-range |
| `rebalancing.md` | Detecting out-of-range positions and proposing rebalances |
| `resources.md` | SDK packages, RPC endpoints, docs, program IDs |

## Standard workflow
1. **Identify** the wallet + protocol(s). → `protocols.md`
2. **Fetch** open positions (pool, range/ticks or bins, liquidity, unclaimed fees).
3. **Classify** each position: in-range vs out-of-range, distance to edges. → `rebalancing.md`
4. **Quantify**: estimate IL vs HODL and fee APR. → `impermanent-loss.md`
5. **Recommend**: if out-of-range or IL-dominant, propose a rebalance with explicit
   range, expected fee capture, and round-trip cost (swap + rent + fees). → `rebalancing.md`
6. **Hand off**: present the plan; never sign or broadcast on the user's behalf.

## Safety & accuracy rules
- All numbers must be **derived from on-chain state**, not guessed. Cite the source
  (pool account, tick/bin data, oracle/price source) for every figure.
- State assumptions explicitly (price source, fee tier, time window for APR).
- Read-only by default. Any transaction is built for the user to review and sign.
- Current to the 2026 SDK stack — verify package versions in `resources.md`.
