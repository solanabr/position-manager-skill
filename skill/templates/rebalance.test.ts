/**
 * rebalance.test.ts
 *
 * Zero-dependency tests for the SAFETY CANON in rebalance.ts. Run with: node --test
 *
 * The rebalance gate is the single biggest trust differentiator of this skill, so
 * its invariants are pinned here. Each test uses fake RebalanceRpc / TxBuilder
 * SPIES so we can assert not just outcomes but the ORDER of side effects:
 *
 *   confirm phrase -> caps -> simulate ALL -> (live only) submit
 *
 * Invariants proven:
 *   1. throws on confirm !== plan.confirmPhrase BEFORE any build/sim/submit
 *   2. throws when any cap <= 0, or when estNotional/estPosition exceed caps,
 *      BEFORE any simulation
 *   3. simulates EVERY step and aborts on the first sim error with NO send
 *   4. dryRun default true -> signatures:[] and never sends, even when all pass
 *   5. dryRun:false -> submits in order only AFTER all sims pass
 *   6. planRebalance throws on tickLower>=tickUpper and on a no-op range, and
 *      emits the collect->decrease->close->open->increase step order
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  planRebalance,
  executeRebalance,
  type RebalancePlan,
  type RebalanceStep,
  type RebalanceRpc,
  type TxBuilder,
  type RebalanceCaps,
} from "./rebalance.ts";
import type { LpPosition } from "./types.ts";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function position(overrides: Partial<LpPosition> = {}): LpPosition {
  return {
    venue: "orca",
    pool: "PooL11111111111111111111111111111111111111",
    tickLower: 44000,
    tickUpper: 45000,
    inRange: false,
    unclaimedFees: 1_000n,
    amounts: { a: 0n, b: 9_000n },
    ...overrides,
  };
}

function caps(overrides: Partial<RebalanceCaps> = {}): RebalanceCaps {
  return {
    maxSlippageBps: 100,
    maxNotional: 1_000_000n,
    maxPosition: 1_000_000n,
    ...overrides,
  };
}

// Spies recording the exact sequence of side effects across builder + rpc.
function makeSpies(opts: { failSimAt?: number } = {}) {
  const calls: string[] = [];
  let simIndex = 0;

  const builder: TxBuilder = {
    async buildStepTx(step: RebalanceStep) {
      calls.push(`build:${step.kind}`);
      return `tx-${step.kind}`;
    },
  };

  const rpc: RebalanceRpc = {
    async simulateTransaction(txBase64: string) {
      const i = simIndex++;
      calls.push(`sim:${txBase64}`);
      const err = opts.failSimAt === i ? { InstructionError: [0, "Custom"] } : null;
      return { err, logs: [], unitsConsumed: 100_000 };
    },
    async sendTransaction(txBase64: string) {
      calls.push(`send:${txBase64}`);
      return `sig-${txBase64}`;
    },
  };

  return { calls, builder, rpc };
}

function validPlan(): RebalancePlan {
  return planRebalance(position(), { tickLower: 44500, tickUpper: 45500 });
}

// ---------------------------------------------------------------------------
// planRebalance
// ---------------------------------------------------------------------------

test("planRebalance throws when tickLower >= tickUpper", () => {
  assert.throws(
    () => planRebalance(position(), { tickLower: 45500, tickUpper: 44500 }),
    /tickLower < tickUpper/,
  );
});

test("planRebalance throws on a no-op range (new === current)", () => {
  assert.throws(
    () => planRebalance(position(), { tickLower: 44000, tickUpper: 45000 }),
    /no-op/,
  );
});

test("planRebalance emits collect->decrease->close->open->increase order", () => {
  const plan = validPlan();
  assert.deepEqual(
    plan.steps.map((s) => s.kind),
    ["collectFees", "decreaseLiquidity", "closePosition", "openPosition", "increaseLiquidity"],
  );
});

test("planRebalance derives a confirmPhrase that encodes from/to ranges", () => {
  const plan = validPlan();
  assert.match(plan.confirmPhrase, /^REBALANCE orca /);
  assert.match(plan.confirmPhrase, /\[44000,45000\]->\[44500,45500\]/);
});

// ---------------------------------------------------------------------------
// 1. confirm gate (before any build/sim/submit)
// ---------------------------------------------------------------------------

test("executeRebalance throws on confirm mismatch BEFORE any build/sim/send", async () => {
  const plan = validPlan();
  const { calls, builder, rpc } = makeSpies();
  await assert.rejects(
    executeRebalance(plan, "yes", { rpc, builder, caps: caps() }),
    /confirmation mismatch/,
  );
  assert.deepEqual(calls, [], "no side effects before the confirm gate passes");
});

test("executeRebalance accepts the exact confirmPhrase", async () => {
  const plan = validPlan();
  const { builder, rpc } = makeSpies();
  const result = await executeRebalance(plan, plan.confirmPhrase, { rpc, builder, caps: caps() });
  assert.equal(result.dryRun, true);
});

// ---------------------------------------------------------------------------
// 2. caps validation (before any simulation)
// ---------------------------------------------------------------------------

test("executeRebalance throws when maxSlippageBps <= 0 before simulating", async () => {
  const plan = validPlan();
  const { calls, builder, rpc } = makeSpies();
  await assert.rejects(
    executeRebalance(plan, plan.confirmPhrase, { rpc, builder, caps: caps({ maxSlippageBps: 0 }) }),
    /maxSlippageBps required/,
  );
  assert.deepEqual(calls, [], "caps checked before any build/sim");
});

test("executeRebalance throws when maxNotional <= 0", async () => {
  const plan = validPlan();
  const { builder, rpc } = makeSpies();
  await assert.rejects(
    executeRebalance(plan, plan.confirmPhrase, { rpc, builder, caps: caps({ maxNotional: 0n }) }),
    /maxNotional required/,
  );
});

test("executeRebalance throws when maxPosition <= 0", async () => {
  const plan = validPlan();
  const { builder, rpc } = makeSpies();
  await assert.rejects(
    executeRebalance(plan, plan.confirmPhrase, { rpc, builder, caps: caps({ maxPosition: 0n }) }),
    /maxPosition required/,
  );
});

test("executeRebalance aborts when estNotional exceeds the cap (no sim)", async () => {
  const plan = validPlan(); // estNotional = b(9000) + fees(1000) = 10000
  const { calls, builder, rpc } = makeSpies();
  await assert.rejects(
    executeRebalance(plan, plan.confirmPhrase, { rpc, builder, caps: caps({ maxNotional: 9_999n }) }),
    /exceeds cap/,
  );
  assert.deepEqual(calls, [], "notional cap breach aborts before simulation");
});

test("executeRebalance aborts when estPosition exceeds the cap (no sim)", async () => {
  const plan = validPlan(); // estPosition = b(9000)
  const { calls, builder, rpc } = makeSpies();
  await assert.rejects(
    executeRebalance(plan, plan.confirmPhrase, { rpc, builder, caps: caps({ maxPosition: 8_999n }) }),
    /exceeds cap/,
  );
  assert.deepEqual(calls, []);
});

// ---------------------------------------------------------------------------
// 3. simulate EVERY step; abort on first sim error with NO send
// ---------------------------------------------------------------------------

test("executeRebalance simulates every step before any send (dry run)", async () => {
  const plan = validPlan();
  const { calls, builder, rpc } = makeSpies();
  await executeRebalance(plan, plan.confirmPhrase, { rpc, builder, caps: caps() });
  // 5 steps: each build immediately followed by its sim, in plan order; no sends.
  assert.deepEqual(calls, [
    "build:collectFees", "sim:tx-collectFees",
    "build:decreaseLiquidity", "sim:tx-decreaseLiquidity",
    "build:closePosition", "sim:tx-closePosition",
    "build:openPosition", "sim:tx-openPosition",
    "build:increaseLiquidity", "sim:tx-increaseLiquidity",
  ]);
  assert.ok(!calls.some((c) => c.startsWith("send:")), "no send in dry run");
});

test("executeRebalance aborts on the FIRST sim error and never sends", async () => {
  const plan = validPlan();
  const { calls, builder, rpc } = makeSpies({ failSimAt: 2 }); // 3rd step sim fails
  await assert.rejects(
    executeRebalance(plan, plan.confirmPhrase, { rpc, builder, caps: caps(), dryRun: false }),
    /simulation failed on closePosition/,
  );
  // Simulated up to and including the failing step; never reached step 4 or any send.
  assert.deepEqual(calls, [
    "build:collectFees", "sim:tx-collectFees",
    "build:decreaseLiquidity", "sim:tx-decreaseLiquidity",
    "build:closePosition", "sim:tx-closePosition",
  ]);
  assert.ok(!calls.some((c) => c.startsWith("send:")), "no send after a sim failure");
});

// ---------------------------------------------------------------------------
// 4. dryRun default true -> never sends
// ---------------------------------------------------------------------------

test("dryRun defaults to true: signatures empty and nothing sent", async () => {
  const plan = validPlan();
  const { calls, builder, rpc } = makeSpies();
  const result = await executeRebalance(plan, plan.confirmPhrase, { rpc, builder, caps: caps() });
  assert.equal(result.dryRun, true);
  assert.deepEqual(result.signatures, []);
  assert.equal(result.simulations.length, 5, "all steps simulated");
  assert.ok(result.simulations.every((s) => s.err === null));
  assert.ok(!calls.some((c) => c.startsWith("send:")));
});

test("explicit dryRun:true also never sends even with valid confirm+caps", async () => {
  const plan = validPlan();
  const { calls, builder, rpc } = makeSpies();
  const result = await executeRebalance(plan, plan.confirmPhrase, {
    rpc, builder, caps: caps(), dryRun: true,
  });
  assert.deepEqual(result.signatures, []);
  assert.ok(!calls.some((c) => c.startsWith("send:")));
});

// ---------------------------------------------------------------------------
// 5. dryRun:false submits in order ONLY after all sims pass
// ---------------------------------------------------------------------------

test("dryRun:false submits all steps in order after all sims pass", async () => {
  const plan = validPlan();
  const { calls, builder, rpc } = makeSpies();
  const result = await executeRebalance(plan, plan.confirmPhrase, {
    rpc, builder, caps: caps(), dryRun: false,
  });
  assert.equal(result.dryRun, false);
  assert.deepEqual(result.signatures, [
    "sig-tx-collectFees",
    "sig-tx-decreaseLiquidity",
    "sig-tx-closePosition",
    "sig-tx-openPosition",
    "sig-tx-increaseLiquidity",
  ]);
  // ALL sims happen before ANY send (no interleaving of sim/send).
  const firstSend = calls.findIndex((c) => c.startsWith("send:"));
  const lastSim = calls.map((c) => c.startsWith("sim:")).lastIndexOf(true);
  assert.ok(firstSend > lastSim, "every simulation precedes the first submit");
  // Sends are in plan order.
  assert.deepEqual(
    calls.filter((c) => c.startsWith("send:")),
    [
      "send:tx-collectFees",
      "send:tx-decreaseLiquidity",
      "send:tx-closePosition",
      "send:tx-openPosition",
      "send:tx-increaseLiquidity",
    ],
  );
});
