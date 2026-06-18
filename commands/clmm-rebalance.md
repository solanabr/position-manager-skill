---
description: Simulate-first CLMM rebalance with mandatory typed human confirmation; never auto-fires
---

# /clmm-rebalance

Closes an out-of-range CLMM position and reopens it at a new tick range.
**Every execution path requires a simulation check AND a typed human confirmation.
No bypass flag exists. This is non-negotiable.**

## Steps

1. **Set environment**:

   ```bash
   export SOLANA_RPC_URL="https://your-rpc-endpoint"
   export OWNER_ADDRESS="YourWallet111..."
   export KEYPAIR_PATH="$HOME/.config/solana/id.json"

   # Safety caps (edit to your risk tolerance)
   export MAX_NOTIONAL_USD=50000
   export MAX_POSITION_USD=100000
   export MAX_SLIPPAGE_BPS=100        # 1%
   export DRY_RUN=true                # set false only when ready to execute
   export REQUIRE_CONFIRM=true        # never set false
   ```

2. **Plan the rebalance** (no transaction yet):

   ```bash
   npx ts-node -e "
   import { planRebalance } from './skill/templates/rebalance';
   import { fetchPositions } from './skill/templates/adapters/orca';  // or raydium/meteora

   const [pos] = await fetchPositions(process.env.OWNER_ADDRESS!);
   // planRebalance(position, newRange) -> RebalancePlan (synchronous; reads no chain)
   const plan = planRebalance(pos, { tickLower: 44500, tickUpper: 45500 });
   console.log(JSON.stringify(plan, (_k, v) => (typeof v === 'bigint' ? v.toString() : v), 2));
   "
   ```

   Review the plan output (note the `confirmPhrase` you must type to authorize):
   ```json
   {
     "venue": "orca",
     "pool": "<whirlpool-address>",
     "from": { "tickLower": 44000, "tickUpper": 45000 },
     "to":   { "tickLower": 44500, "tickUpper": 45500 },
     "steps": [ { "kind": "collectFees" }, { "kind": "decreaseLiquidity" }, { "kind": "closePosition" }, { "kind": "openPosition" }, { "kind": "increaseLiquidity" } ],
     "estNotional": "9840000000",
     "estPosition": "9800000000",
     "confirmPhrase": "REBALANCE orca <whirlpool-address> [44000,45000]->[44500,45500]"
   }
   ```

3. **Simulate** (automatic when executeRebalance is called; shown separately here):

   The execute function calls `rpc.simulateTransaction` before any signing.
   If simulation fails, execution aborts with the simulation error. You must
   fix the plan and retry; the error is never silently ignored.

4. **Review risk** (recommended before large rebalances):

   ```
   /agent lp-risk-analyst Evaluate SOL/USDC new range [44500, 45500] - $10k deposit
   ```

5. **Execute** (only after reviewing the plan):

   ```bash
   npx ts-node -e "
   import { planRebalance, executeRebalance } from './skill/templates/rebalance';
   import { fetchPositions } from './skill/templates/adapters/orca';

   const [pos] = await fetchPositions(process.env.OWNER_ADDRESS!);
   const plan = planRebalance(pos, { tickLower: 44500, tickUpper: 45500 });

   // executeRebalance(plan, confirm, opts):
   //   1. requires confirm === plan.confirmPhrase (exact typed match; no bypass flag)
   //   2. validates caps (slippage / notional / position) before any tx
   //   3. MANDATORY rpc.simulateTransaction on every step before submit
   //   4. only submits when opts.dryRun === false; default is DRY_RUN (no submit)
   const confirm = process.argv[2] ?? '';   // pass the exact confirmPhrase as an arg
   const result = await executeRebalance(plan, confirm, {
     rpc,        // your RebalanceRpc (simulateTransaction + sendTransaction)
     builder,    // your TxBuilder (delegated to ../solana-dev)
     caps: { maxSlippageBps: 100, maxNotional: 50_000_000_000n, maxPosition: 100_000_000_000n },
     dryRun: process.env.DRY_RUN !== 'false',  // default true; false only when ready
   });
   console.log(result);
   " -- \"\$CONFIRM_PHRASE\"
   ```

6. **Typed confirmation** (no interactive prompt to spoof; the gate is the exact phrase):

   `executeRebalance` throws unless the `confirm` argument EXACTLY equals
   `plan.confirmPhrase`, e.g.:

   ```
   REBALANCE orca <whirlpool-address> [44000,45000]->[44500,45500]
   ```

   The phrase is derived from the plan, so it cannot be pre-typed blindly before
   you have read the plan. Any mismatch aborts before any transaction is sent.

7. **DRY_RUN mode** (default `true`): simulates and prints the plan but never
   submits. Set `DRY_RUN=false` only when you are ready for a live execution.

## Safety Invariants

Enforcement order in `executeRebalance` is load-bearing: confirm phrase -> caps -> simulate ALL -> (live only) submit.

- The typed confirm must EXACTLY equal `plan.confirmPhrase`; there is no bypass flag
- Caps (`maxSlippageBps`, `maxNotional`, `maxPosition`) are required; a breach aborts before any simulation
- Every step is run through `rpc.simulateTransaction`; a simulation error aborts before any submit
- Submission happens only when `opts.dryRun === false`; default is DRY_RUN (simulate-only, no submit)
- Jito bundle tip belongs in the LAST tx; see `skill/references/safety-rails.md` and delegate bundle wiring to `../solana-dev`

## Notes

- Delegate Anchor/program/IDL details to `skill/references/delegation.md`
- For position tracking after rebalance: `/clmm-watch`
- For tax-lot recording after rebalance: `/clmm-tax`
