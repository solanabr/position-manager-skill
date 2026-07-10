# Rebalancing: simulate-first, human-confirmed

Maps to `templates/rebalance.ts` -> `planRebalance(position, newRange)` and
`executeRebalance(plan, confirm)`. This NEVER auto-fires a fund-moving tx.
Program/IDL/tx-signing plumbing is delegated to `../solana-dev/` (see
`delegation.md`); this leaf orchestrates the safety pipeline.

## Lifecycle (per venue)

A rebalance is collect -> close-old -> reopen-at-new-range. `planRebalance` emits the
steps in this exact order (asserted in `rebalance.test.ts`):
1. `collectFees` (and rewards) FIRST - run before withdrawing/closing or fees are stranded.
2. `decreaseLiquidity` to 0 on the existing position.
3. `closePosition` (Orca/Raydium burn the position NFT; Meteora closes the
   position account; Kamino is vault-level - see `kamino-vaults.md`).
4. `openPosition` at `newRange.tickLower/tickUpper`.
5. `increaseLiquidity` with the collected amounts (minus any swap to rebalance
   the A:B ratio for the new range).

Build all instructions for ONE atomic transaction where size permits; if it
exceeds 1.4M CU or the tx size limit, split into a signed sequence and treat the
sequence as the unit of confirmation. Each venue's exact ix builders come from
its SDK via the adapter (lazy import) - do not hand-roll account metas here.

## planRebalance

```ts
// templates/rebalance.ts (canonical exports)
import type { LpPosition } from "./types";

export interface NewRange { tickLower: number; tickUpper: number; }

export interface RebalanceStep {
  kind: "collectFees" | "decreaseLiquidity" | "closePosition"
      | "openPosition" | "increaseLiquidity" | "swap";
  venue: string;
  summary: string;                 // shown in the confirm summary
  params: Record<string, unknown>; // handed to the venue adapter / ../solana-dev builder
}

export interface RebalancePlan {
  venue: string; pool: string;
  from: { tickLower: number; tickUpper: number };
  to: { tickLower: number; tickUpper: number };
  steps: RebalanceStep[];
  estNotional: bigint;             // token-B raw units
  estPosition: bigint;             // token-B raw units
  confirmPhrase: string;           // exact phrase the operator must type back
}

// Synchronous: reads only the passed position; builds no tx and touches no chain.
export function planRebalance(position: LpPosition, newRange: NewRange): RebalancePlan;
```

`planRebalance` derives the ordered step set (collect -> decrease -> close ->
open -> increase) and the `confirmPhrase`. It does NOT build, simulate, sign, or
send. Per-step tx building is delegated to `../solana-dev` via the `TxBuilder`
passed to `executeRebalance`.

## Mandatory simulate (always, before any submit)

```ts
const sim = await rpc.simulateTransaction(txBase64, {
  encoding: "base64",
  replaceRecentBlockhash: true,
  sigVerify: false,
}).send();
if (sim.value.err) throw new Error(`sim failed: ${JSON.stringify(sim.value.err)}`);
const cuUsed = Number(sim.value.unitsConsumed ?? 200_000n);
```
You pay the CU limit you set, so set `CU_limit = ceil(cuUsed * 1.2)` (cap 1.4M).

## Priority fee

```
priority_fee_lamports = ceil(cuPriceMicroLamports * cuLimit / 1e6)
```
Set both `SetComputeUnitLimit(cuLimit)` and `SetComputeUnitPrice(cuPrice)`.
Base fee is 5000 lamports/signature on top. If using Jito, put the tip in the
LAST tx (>=1000 lamports) - see `../solana-dev/` for bundle wiring.

## Caps (REQUIRED args of executeRebalance, no bypass)

`RebalanceCaps` is a required field of `ExecuteOpts`; every cap must be > 0 or
execution throws before any simulation.

- `maxSlippageBps` -> bound for any rebalancing swap leg; reject if exceeded.
- `maxNotional` (token-B raw units) -> abort if `plan.estNotional` exceeds it.
- `maxPosition` (token-B raw units) -> abort if `plan.estPosition` exceeds it.
- daily-loss cap + kill-switch are read from config (see `safety-rails.md`).
Defaults: `DRY_RUN=true`, `REQUIRE_CONFIRM=true`.

## executeRebalance - confirm gate

```ts
export interface RebalanceCaps {
  maxSlippageBps: number;          // required, > 0
  maxNotional: bigint;             // required, > 0 (token-B raw units)
  maxPosition: bigint;             // required, > 0 (token-B raw units)
}

export interface RebalanceRpc {
  simulateTransaction(txBase64: string): Promise<{ err: unknown; logs: string[]; unitsConsumed?: number }>;
  sendTransaction(txBase64: string): Promise<string>;
}

export interface TxBuilder { buildStepTx(step: RebalanceStep): Promise<string>; }

export interface ExecuteOpts {
  rpc: RebalanceRpc;
  builder: TxBuilder;              // delegated to ../solana-dev
  caps: RebalanceCaps;
  dryRun?: boolean;               // default true; live submit requires explicit false
}

export interface ExecuteResult {
  dryRun: boolean;
  simulations: Array<{ kind: string; err: unknown; unitsConsumed?: number }>;
  signatures: string[];           // populated only when dryRun=false and all sims passed
}

// Enforcement order is load-bearing: confirm -> caps -> simulate ALL -> (live) submit.
export async function executeRebalance(
  plan: RebalancePlan,
  confirm: string,                // must EXACTLY equal plan.confirmPhrase
  opts: ExecuteOpts,
): Promise<ExecuteResult>;
```

Rules that MUST hold: `confirm` must equal `plan.confirmPhrase` (derived from the
plan, no generic "yes"); caps are required and validated before simulation; every
step is simulated and a simulation error aborts before any submit; submission only
happens when `opts.dryRun === false`. There is no env var or argument that skips
the confirm or the simulation; DRY_RUN defaults on.

See `safety-rails.md` (canonical caps/kill-switch), `delegation.md` (signing),
`backtesting.md` (justify the new range), `tax-lots.md` (close emits a disposal
+ fee-claim event to log).
