---
globs:
  - "**/rebalance*.ts"
  - "**/*tx*.ts"
---

# Execution Safety Standard

These rules apply to every file matching the globs above. Violations are blocking; no bypass flag is permitted.

## Mandatory requirements

### 1. Simulate before submit
Every transaction MUST be passed through `rpc.simulateTransaction` before `rpc.sendTransaction`. If simulation fails or returns `err !== null`, abort and surface the error to the caller. Never submit a transaction that has not been simulated successfully in the same execution path.

```ts
// Required pattern
const sim = await rpc.simulateTransaction(tx, { commitment: "confirmed" }).send();
if (sim.value.err) throw new Error(`Simulation failed: ${JSON.stringify(sim.value.err)}`);
```

### 2. Typed human confirmation gate
Any function that moves funds or modifies on-chain state MUST require an explicit typed confirmation that EXACTLY matches a phrase derived from the plan, checked before any submit. The phrase is derived from the plan so it cannot be pre-typed blindly. No auto-confirm path, no environment-variable bypass, no `--yes` flag may skip this gate.

```ts
// Required signature shape (matches templates/rebalance.ts)
async function executeRebalance(
  plan: RebalancePlan,
  confirm: string,          // must EXACTLY equal plan.confirmPhrase
  opts: ExecuteOpts,        // { rpc, builder, caps, dryRun? }
): Promise<ExecuteResult>

// Required gate invocation (first, before caps/simulate/submit)
if (confirm !== plan.confirmPhrase) {
  throw new Error(`confirmation mismatch; type exactly:\n${plan.confirmPhrase}`);
}
```

### 3. Slippage and exposure caps are required arguments
Execution functions MUST require explicit slippage and exposure limits; they may NOT default to unlimited. Callers that omit these parameters cause a compile-time error.

```ts
// templates/rebalance.ts RebalanceCaps (all required; validated > 0 before simulation)
interface RebalanceCaps {
  maxSlippageBps: number;   // required; recommended <= 100 (1%)
  maxNotional: bigint;      // required; hard cap on notional moved (token-B raw units)
  maxPosition: bigint;      // required; cap on resulting position (token-B raw units)
}
// Daily-loss cap + kill-switch are additionally enforced via config (safety-rails.md guard).
```

### 4. Kill-switch check
Before executing, verify a kill-switch flag. A simple file-based or env-based kill-switch is acceptable; what matters is that it is checked synchronously before any signing occurs.

```ts
if (process.env.KILL_SWITCH === "1") {
  throw new Error("Kill-switch active; execution halted");
}
```

### 5. DRY_RUN default
`DRY_RUN` MUST default to `true`. Set `DRY_RUN=false` explicitly to enable live execution. In DRY_RUN mode, log the full transaction plan and simulation result but do not call `sendTransaction`.

```ts
const DRY_RUN = process.env.DRY_RUN !== "false"; // default true
```

## Forbidden patterns
- `rpc.sendTransaction(tx)` without a prior `rpc.simulateTransaction(tx)` call in the same path
- Any `confirm` bypass such as `confirm = async () => true` as a default parameter
- Slippage or notional cap parameters typed as optional (`?`) or defaulting to unlimited values
- `--no-verify`, `--skip-preflight` used to suppress simulation errors in production paths
- Any flag, env var, or code path that allows fund-moving execution without the typed human confirm gate

## Context
This skill is scaffolding and a knowledge aid. It is NOT a hosted or auto-running bot. The confirm gate enforces that a human reviews every fund-moving action before it executes on-chain.
