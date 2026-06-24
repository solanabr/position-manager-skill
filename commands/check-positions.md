---
description: Scan a wallet's Solana CLMM/DLMM positions (Orca, Raydium, Meteora) and flag out-of-range ones
argument-hint: <wallet-address>
---
Load the `position-manager` skill (`skill/SKILL.md`).

For wallet `$ARGUMENTS`:
1. Read `skill/protocols.md`. Fetch open positions across Orca Whirlpools, Raydium CLMM,
   and Meteora DLMM (read-only) and normalize into the `Position` shape.
2. For each position compute the current price, whether it is `inRange`, and the distance
   to the nearest range edge.
3. Output a table sorted worst-first (out-of-range, then nearest-edge): protocol, pool,
   range, current price, value, in/out. Cite the on-chain source of every number.

Read-only. Do not build or send transactions.
