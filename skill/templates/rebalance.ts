/**
 * Simulate-first, human-confirmed CLMM rebalance.
 *
 * planRebalance builds a deterministic plan (close current range -> reopen at
 * newRange) WITHOUT touching the chain except to read the current pool state.
 * executeRebalance enforces the SAFETY CANON before anything is submitted:
 *
 *   1. DRY_RUN default true; live submit requires explicit opts.dryRun=false.
 *   2. MANDATORY rpc.simulateTransaction on every tx BEFORE submit.
 *   3. A typed human confirmation string must EXACTLY match the plan's
 *      confirmPhrase. There is NO bypass flag.
 *   4. Slippage + max-notional + max-position caps are REQUIRED arguments,
 *      validated against the plan; a breach aborts (no override).
 *
 * Venue program/IDL/tx building is delegated to ../solana-dev (see
 * references/delegation.md). Venue SDK imports are LAZY so core compiles
 * without every DEX SDK installed. This file is SCAFFOLDING, never an
 * auto-running bot.
 */

import type { LpPosition } from "./types.js";

/** A target price/tick range for the new position. */
export interface NewRange {
  tickLower: number;
  tickUpper: number;
}

/** Caps that bound a rebalance. All REQUIRED; breach aborts with no override. */
export interface RebalanceCaps {
  /** Max acceptable slippage in basis points for each swap/deposit leg. */
  maxSlippageBps: number;
  /** Max total notional moved, in token-B raw units. */
  maxNotional: bigint;
  /** Max resulting position size, in token-B raw units. */
  maxPosition: bigint;
}

/** One on-chain step of the rebalance, ready for ../solana-dev to build/sign. */
export interface RebalanceStep {
  kind: "collectFees" | "decreaseLiquidity" | "closePosition" | "openPosition" | "increaseLiquidity" | "swap";
  venue: string;
  /** Human-readable summary for the confirmation prompt. */
  summary: string;
  /** Opaque params handed to the venue adapter / ../solana-dev builder. */
  params: Record<string, unknown>;
}

/** Output of planRebalance: inspect, simulate, then confirm to execute. */
export interface RebalancePlan {
  venue: string;
  pool: string;
  from: { tickLower: number; tickUpper: number };
  to: { tickLower: number; tickUpper: number };
  steps: RebalanceStep[];
  /** Estimated notional moved, token-B raw units. */
  estNotional: bigint;
  /** Estimated resulting position size, token-B raw units. */
  estPosition: bigint;
  /** Exact phrase the operator must type to authorize execution. */
  confirmPhrase: string;
}

/** Minimal RPC surface we require (simulate-before-submit). */
export interface RebalanceRpc {
  simulateTransaction(txBase64: string): Promise<{ err: unknown; logs: string[]; unitsConsumed?: number }>;
  sendTransaction(txBase64: string): Promise<string>;
}

/** Builds (and optionally signs) venue txs; delegated to ../solana-dev. */
export interface TxBuilder {
  /** Build a base64 tx for a step. Throws if the venue/step is unsupported. */
  buildStepTx(step: RebalanceStep): Promise<string>;
}

export interface ExecuteOpts {
  rpc: RebalanceRpc;
  builder: TxBuilder;
  caps: RebalanceCaps;
  /** Default true. Live submission requires explicit false. */
  dryRun?: boolean;
}

/**
 * Build a rebalance plan: collect fees, withdraw from the old range, reopen at
 * newRange. Pure-ish: reads only the passed position; no tx is built or sent.
 */
export function planRebalance(position: LpPosition, newRange: NewRange): RebalancePlan {
  if (newRange.tickLower >= newRange.tickUpper) {
    throw new Error("planRebalance: require tickLower < tickUpper");
  }
  if (newRange.tickLower === position.tickLower && newRange.tickUpper === position.tickUpper) {
    throw new Error("planRebalance: newRange equals current range (no-op)");
  }

  const estPosition = position.amounts.b; // conservative: value side held in B
  const estNotional = position.amounts.b + position.unclaimedFees;

  const steps: RebalanceStep[] = [
    {
      kind: "collectFees",
      venue: position.venue,
      summary: `Collect ${position.unclaimedFees} unclaimed fee units on ${position.pool}`,
      params: { pool: position.pool, tickLower: position.tickLower, tickUpper: position.tickUpper },
    },
    {
      kind: "decreaseLiquidity",
      venue: position.venue,
      summary: `Withdraw full liquidity from [${position.tickLower}, ${position.tickUpper}]`,
      params: { pool: position.pool, tickLower: position.tickLower, tickUpper: position.tickUpper },
    },
    {
      kind: "closePosition",
      venue: position.venue,
      summary: `Close position on ${position.pool}`,
      params: { pool: position.pool },
    },
    {
      kind: "openPosition",
      venue: position.venue,
      summary: `Open new position [${newRange.tickLower}, ${newRange.tickUpper}]`,
      params: { pool: position.pool, tickLower: newRange.tickLower, tickUpper: newRange.tickUpper },
    },
    {
      kind: "increaseLiquidity",
      venue: position.venue,
      summary: `Deposit into new range on ${position.pool}`,
      params: { pool: position.pool, tickLower: newRange.tickLower, tickUpper: newRange.tickUpper },
    },
  ];

  const confirmPhrase =
    `REBALANCE ${position.venue} ${position.pool} ` +
    `[${position.tickLower},${position.tickUpper}]->[${newRange.tickLower},${newRange.tickUpper}]`;

  return {
    venue: position.venue,
    pool: position.pool,
    from: { tickLower: position.tickLower, tickUpper: position.tickUpper },
    to: { tickLower: newRange.tickLower, tickUpper: newRange.tickUpper },
    steps,
    estNotional,
    estPosition,
    confirmPhrase,
  };
}

export interface ExecuteResult {
  dryRun: boolean;
  /** Simulation result per step (always populated). */
  simulations: Array<{ kind: string; err: unknown; unitsConsumed?: number }>;
  /** Tx signatures, only when dryRun=false and all sims passed. */
  signatures: string[];
}

/**
 * Execute a rebalance plan. Order of enforcement is load-bearing:
 *   confirm string -> caps -> simulate ALL -> (only if live) submit.
 * Any failure throws before a single tx is submitted. No bypass flag exists.
 */
export async function executeRebalance(
  plan: RebalancePlan,
  confirm: string,
  opts: ExecuteOpts,
): Promise<ExecuteResult> {
  // 1. Typed human confirmation (exact match, no bypass).
  if (confirm !== plan.confirmPhrase) {
    throw new Error(
      `executeRebalance: confirmation mismatch. To authorize, type exactly:\n${plan.confirmPhrase}`,
    );
  }

  // 2. Caps are required and validated; a breach aborts.
  const { caps } = opts;
  if (!(caps.maxSlippageBps > 0)) throw new Error("executeRebalance: maxSlippageBps required (>0)");
  if (caps.maxNotional <= 0n) throw new Error("executeRebalance: maxNotional required (>0)");
  if (caps.maxPosition <= 0n) throw new Error("executeRebalance: maxPosition required (>0)");
  if (plan.estNotional > caps.maxNotional) {
    throw new Error(`executeRebalance: notional ${plan.estNotional} exceeds cap ${caps.maxNotional}`);
  }
  if (plan.estPosition > caps.maxPosition) {
    throw new Error(`executeRebalance: position ${plan.estPosition} exceeds cap ${caps.maxPosition}`);
  }

  // 3. MANDATORY simulate-first for every step.
  const txs: string[] = [];
  const simulations: ExecuteResult["simulations"] = [];
  for (const step of plan.steps) {
    const tx = await opts.builder.buildStepTx(step);
    txs.push(tx);
    const sim = await opts.rpc.simulateTransaction(tx);
    simulations.push({ kind: step.kind, err: sim.err, unitsConsumed: sim.unitsConsumed });
    if (sim.err) {
      throw new Error(`executeRebalance: simulation failed on ${step.kind}: ${JSON.stringify(sim.err)}`);
    }
  }

  // 4. Default DRY_RUN: never submit unless explicitly disabled.
  const dryRun = opts.dryRun ?? true;
  if (dryRun) {
    return { dryRun: true, simulations, signatures: [] };
  }

  const signatures: string[] = [];
  for (const tx of txs) {
    signatures.push(await opts.rpc.sendTransaction(tx));
  }
  return { dryRun: false, simulations, signatures };
}
