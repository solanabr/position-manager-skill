---
description: Impermanent-loss + break-even fee APR report for a wallet's CLMM positions
argument-hint: <wallet-address> [entry-price-notes]
---
Load the `position-manager` skill.

For wallet `$ARGUMENTS`:
1. Fetch positions (`skill/protocols.md`).
2. Using `skill/impermanent-loss.md` and `reference/clmm-math.mjs`, compute for each
   position: IL vs HODL at the current price (name the baseline), IL at each range edge,
   and the break-even fee APR. Use the user's entry price if given, else the implied entry.
3. Compare break-even APR to the pool's realized fee APR; flag positions where fees cannot
   cover IL.

Show the numbers and state every assumption. Read-only.
