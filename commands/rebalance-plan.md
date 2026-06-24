---
description: EV-gated rebalance suggestions for out-of-range CLMM positions
argument-hint: <wallet-address> [k] [horizon-days]
---
Load the `position-manager` skill.

For wallet `$ARGUMENTS`:
1. Find out-of-range / near-edge positions (`skill/rebalancing.md`).
2. For each, propose a re-centered range using volatility (`ewmaVol` + `suggestRange`,
   default `k=1`) over the given horizon.
3. Gate every suggestion with `rebalanceEV`: recommend **rebalance** only if expected added
   fees beat the round-trip cost; otherwise **hold**; recommend **exit** if IL + cost
   dominate expected fees.
4. Output per position: verdict, proposed range, expected added fees, round-trip cost,
   net EV, and the unsigned transaction(s) for the user to review.

Never sign or broadcast. The user reviews and executes.
