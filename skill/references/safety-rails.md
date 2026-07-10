# Safety Rails (LP Execution)

This is SCAFFOLDING + knowledge, never a hosted or auto-running bot. Every fund-moving or
signing path in this skill (rebalance close+reopen, Kamino deposit/withdraw) MUST pass the
gate below. There is NO bypass flag, and no flag may defeat the confirm gate.

## Non-negotiable canon

1. NEVER auto-execute a fund-moving or signing transaction without an explicit TYPED human
   confirmation.
2. ALWAYS `rpc.simulateTransaction` BEFORE submit. Reject on simulation error or on a
   result that violates caps.
3. Mandatory caps as REQUIRED arguments (no defaults that disable them): slippage,
   max-notional, max-position, daily-loss; plus a kill-switch.
4. Configs default `DRY_RUN=true` and `REQUIRE_CONFIRM=true`.
5. No code path may set a "force"/"yolo"/"skipConfirm" flag that bypasses 1-3.

## The confirm gate (used by rebalance.ts executeRebalance)

```ts
export interface SafetyCaps {
  maxSlippageBps: number;     // required, e.g. 50 = 0.5%
  maxNotionalUsd: number;     // required, per-tx cap
  maxPositionUsd: number;     // required, post-trade position ceiling
  maxDailyLossUsd: number;    // required, cumulative realized-loss kill threshold
}

export interface ConfirmContext {
  dryRun: boolean;            // from env DRY_RUN, default true
  requireConfirm: boolean;    // from env REQUIRE_CONFIRM, default true
  killSwitch: boolean;        // env-controlled hard stop
  typedPhrase: string | null; // exact phrase the human typed back
  expectedPhrase: string;     // e.g. "CONFIRM REBALANCE SOL-USDC"
  simulate: (txB64: string) => Promise<{ err: unknown; logs: string[]; unitsConsumed?: number }>;
}

export async function guard(plan: { txB64: string; notionalUsd: number; postPositionUsd: number;
  estSlippageBps: number }, caps: SafetyCaps, ctx: ConfirmContext): Promise<"ok"> {
  if (ctx.killSwitch) throw new Error("kill-switch engaged; refusing");
  if (plan.estSlippageBps > caps.maxSlippageBps) throw new Error("slippage over cap");
  if (plan.notionalUsd > caps.maxNotionalUsd) throw new Error("notional over cap");
  if (plan.postPositionUsd > caps.maxPositionUsd) throw new Error("position over cap");
  if (dailyRealizedLossUsd() > caps.maxDailyLossUsd) throw new Error("daily-loss cap hit");

  const sim = await ctx.simulate(plan.txB64);   // ALWAYS simulate first
  if (sim.err) throw new Error("simulation failed: " + JSON.stringify(sim.err));

  if (ctx.dryRun) throw new Error("DRY_RUN=true: simulated only, not submitting");
  if (ctx.requireConfirm && ctx.typedPhrase !== ctx.expectedPhrase) {
    throw new Error(`typed confirmation required: type exactly "${ctx.expectedPhrase}"`);
  }
  return "ok"; // only now may the caller hand off to ../solana-dev to sign + submit
}
```

`guard` THROWS unless every condition passes; it never returns a "proceed anyway" path.
`executeRebalance(plan, confirm)` calls `guard` and only on `"ok"` delegates signing/submit
to `../solana-dev`. `planRebalance` (planning only) never signs anything.

## Caps are arguments, not config you can null out

Caller MUST pass `SafetyCaps`. There is no overload that omits them. A missing cap is a
programmer error and should fail loudly at the type level (all four fields required).

## Backtest honesty rail

Backtest and yield-routing outputs are DIRECTIONAL estimates, not predictions. Surface this
verbatim wherever results are shown: studies have found a MAJORITY of concentrated-liquidity
LPs are unprofitable after impermanent loss (commonly cited as >51% of LPs losing money
relative to HODL once IL and gas are counted). Past fee APR does not persist; tight ranges
amplify IL. A green backtest is not a recommendation to deploy capital.

## Operational notes

- Kill-switch is env-driven and checked FIRST in `guard`; flipping it halts all execution
  paths immediately.
- Daily-loss tracking persists realized P&L across runs (a single in-memory counter resets
  on restart and would defeat the cap).
- Simulation costs the CU_limit you set - keep limits realistic so sims reflect real cost.
- This skill never runs unattended. Alerts (`streaming.md`) are informational and never
  trigger an automatic transaction.
