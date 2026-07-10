/**
 * tax-lots.test.ts
 *
 * Zero-dependency tests for tax-lots.ts. Run with: node --test
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildTaxLots } from "./tax-lots.ts";
import type { LpEvent, TaxMethod } from "./tax-lots.ts";

const APPROX = 1e-9;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function acquire(t: number, qty: number, priceUsd: number, wallet = "W1", asset = "SOL"): LpEvent {
  return { t, type: "acquire", wallet, asset, qty, priceUsd };
}

function dispose(t: number, qty: number, priceUsd: number, wallet = "W1", asset = "SOL", lotId?: string): LpEvent {
  return { t, type: "dispose", wallet, asset, qty, priceUsd, lotId };
}

function lpAdd(t: number, qty: number, priceUsd: number, wallet = "W1", asset = "SOL"): LpEvent {
  return { t, type: "lpAdd", wallet, asset, qty, priceUsd };
}

function lpRemove(t: number, qty: number, priceUsd: number, wallet = "W1", asset = "SOL"): LpEvent {
  return { t, type: "lpRemove", wallet, asset, qty, priceUsd };
}

function feeClaim(t: number, qty: number, priceUsd: number, wallet = "W1", asset = "SOL"): LpEvent {
  return { t, type: "feeClaim", wallet, asset, qty, priceUsd };
}

// ---------------------------------------------------------------------------
// Basic acquire / dispose
// ---------------------------------------------------------------------------

test("buildTaxLots: single acquire produces one open lot", () => {
  const ledger = buildTaxLots([acquire(1000, 10, 50)]);
  assert.equal(ledger.openLots.length, 1);
  const lot = ledger.openLots[0];
  assert.ok(Math.abs(lot.qtyOpen - 10) < APPROX);
  assert.ok(Math.abs(lot.qtyAcquired - 10) < APPROX);
  assert.ok(Math.abs(lot.costBasisUsd - 50) < APPROX);
  assert.equal(lot.ambiguous, false);
  assert.equal(ledger.disposals.length, 0);
  assert.ok(Math.abs(ledger.totalRealizedUsd) < APPROX);
});

test("buildTaxLots: dispose fully closes matching lot and realizes gain", () => {
  const events: LpEvent[] = [
    acquire(1000, 10, 50),  // basis $50/unit
    dispose(2000, 10, 80),  // proceeds $80/unit -> gain $30/unit * 10 = $300
  ];
  const ledger = buildTaxLots(events);
  assert.equal(ledger.openLots.length, 0);
  assert.equal(ledger.disposals.length, 1);
  const row = ledger.disposals[0];
  assert.ok(Math.abs(row.gainUsd - 300) < APPROX, `gain=${row.gainUsd}`);
  assert.ok(Math.abs(row.proceedsUsd - 800) < APPROX);
  assert.ok(Math.abs(row.costBasisUsd - 500) < APPROX);
  assert.ok(Math.abs(ledger.totalRealizedUsd - 300) < APPROX);
});

test("buildTaxLots: dispose realizes a loss when price fell", () => {
  const events: LpEvent[] = [
    acquire(1000, 5, 100),
    dispose(2000, 5, 60), // loss = (60-100)*5 = -200
  ];
  const ledger = buildTaxLots(events);
  assert.ok(Math.abs(ledger.totalRealizedUsd - (-200)) < APPROX);
});

// ---------------------------------------------------------------------------
// FIFO vs HIFO pick different lots
// ---------------------------------------------------------------------------

test("buildTaxLots FIFO: uses the earliest lot first", () => {
  // Two lots: lot1 at t=1000 ($50 basis), lot2 at t=2000 ($80 basis)
  // FIFO should consume lot1 first (lower basis -> smaller gain on the way up)
  const events: LpEvent[] = [
    acquire(1000, 5, 50),  // lot1 (earliest, cheapest basis)
    acquire(2000, 5, 80),  // lot2
    dispose(3000, 5, 100), // sell 5 units at $100
  ];
  const fifo = buildTaxLots(events, "FIFO");
  // FIFO uses lot1 ($50 basis): gain = (100-50)*5 = 250
  assert.equal(fifo.disposals.length, 1);
  assert.ok(Math.abs(fifo.disposals[0].gainUsd - 250) < APPROX, `FIFO gain=${fifo.disposals[0].gainUsd}`);
  // lot2 should still be open
  assert.equal(fifo.openLots.length, 1);
  assert.ok(Math.abs(fifo.openLots[0].costBasisUsd - 80) < APPROX);
});

test("buildTaxLots HIFO: uses the highest-basis lot first", () => {
  // Same lots: lot1 ($50), lot2 ($80). HIFO picks lot2 first.
  const events: LpEvent[] = [
    acquire(1000, 5, 50),  // lot1
    acquire(2000, 5, 80),  // lot2 (higher basis)
    dispose(3000, 5, 100), // sell 5 units at $100
  ];
  const hifo = buildTaxLots(events, "HIFO");
  // HIFO uses lot2 ($80 basis): gain = (100-80)*5 = 100
  assert.equal(hifo.disposals.length, 1);
  assert.ok(Math.abs(hifo.disposals[0].gainUsd - 100) < APPROX, `HIFO gain=${hifo.disposals[0].gainUsd}`);
  // lot1 should still be open
  assert.equal(hifo.openLots.length, 1);
  assert.ok(Math.abs(hifo.openLots[0].costBasisUsd - 50) < APPROX);
});

test("buildTaxLots FIFO vs HIFO differ in realized gain for same events", () => {
  const events: LpEvent[] = [
    acquire(1000, 10, 40),
    acquire(2000, 10, 90),
    dispose(3000, 10, 100),
  ];
  const fifo = buildTaxLots(events, "FIFO");
  const hifo = buildTaxLots(events, "HIFO");
  // FIFO uses cheap lot ($40): gain = (100-40)*10 = 600
  // HIFO uses expensive lot ($90): gain = (100-90)*10 = 100
  assert.ok(fifo.totalRealizedUsd > hifo.totalRealizedUsd,
    `FIFO gain ${fifo.totalRealizedUsd} should exceed HIFO gain ${hifo.totalRealizedUsd}`);
  assert.ok(Math.abs(fifo.totalRealizedUsd - 600) < APPROX);
  assert.ok(Math.abs(hifo.totalRealizedUsd - 100) < APPROX);
});

// ---------------------------------------------------------------------------
// SPECID
// ---------------------------------------------------------------------------

test("buildTaxLots SPECID: consumes the explicitly-identified lot", () => {
  const events: LpEvent[] = [
    acquire(1000, 5, 50),
    acquire(2000, 5, 80),
  ];
  // First, build to get lot IDs
  const ledger0 = buildTaxLots(events, "SPECID");
  const lot1Id = ledger0.openLots.find((l) => Math.abs(l.costBasisUsd - 80) < APPROX)?.lotId;
  assert.ok(lot1Id, "should find the $80-basis lot");

  // Now dispose specifying that lot
  const events2: LpEvent[] = [
    ...events,
    dispose(3000, 5, 100, "W1", "SOL", lot1Id),
  ];
  const ledger = buildTaxLots(events2, "SPECID");
  assert.equal(ledger.disposals.length, 1);
  assert.equal(ledger.disposals[0].lotId, lot1Id);
  // gain = (100-80)*5 = 100
  assert.ok(Math.abs(ledger.disposals[0].gainUsd - 100) < APPROX);
});

test("buildTaxLots SPECID: throws when no lotId provided on dispose", () => {
  const events: LpEvent[] = [
    acquire(1000, 5, 50),
    { t: 2000, type: "dispose", wallet: "W1", asset: "SOL", qty: 5, priceUsd: 100 },
  ];
  assert.throws(() => buildTaxLots(events, "SPECID"), /SPECID requires event\.lotId/);
});

// ---------------------------------------------------------------------------
// Partial dispose across multiple lots (FIFO)
// ---------------------------------------------------------------------------

test("buildTaxLots FIFO: partial dispose spans two lots in order", () => {
  const events: LpEvent[] = [
    acquire(1000, 5, 20),  // lot1: 5 units @ $20
    acquire(2000, 5, 40),  // lot2: 5 units @ $40
    dispose(3000, 8, 60),  // sell 8: consume all of lot1 + 3 from lot2
  ];
  const ledger = buildTaxLots(events, "FIFO");
  // Two disposal rows
  assert.equal(ledger.disposals.length, 2, `disposals.length=${ledger.disposals.length}`);
  const [d1, d2] = ledger.disposals;
  // d1: 5 units from lot1 -> gain = (60-20)*5 = 200
  assert.ok(Math.abs(d1.gainUsd - 200) < APPROX, `d1.gainUsd=${d1.gainUsd}`);
  // d2: 3 units from lot2 -> gain = (60-40)*3 = 60
  assert.ok(Math.abs(d2.gainUsd - 60) < APPROX, `d2.gainUsd=${d2.gainUsd}`);
  assert.ok(Math.abs(ledger.totalRealizedUsd - 260) < APPROX);
  // 2 units remain in lot2
  assert.equal(ledger.openLots.length, 1);
  assert.ok(Math.abs(ledger.openLots[0].qtyOpen - 2) < APPROX);
});

// ---------------------------------------------------------------------------
// Gain/loss math correctness
// ---------------------------------------------------------------------------

test("buildTaxLots: proceedsUsd = qty * priceUsd", () => {
  const events: LpEvent[] = [
    acquire(1000, 7, 30),
    dispose(2000, 7, 50),
  ];
  const ledger = buildTaxLots(events);
  const row = ledger.disposals[0];
  assert.ok(Math.abs(row.proceedsUsd - 7 * 50) < APPROX);
  assert.ok(Math.abs(row.costBasisUsd - 7 * 30) < APPROX);
  assert.ok(Math.abs(row.gainUsd - (7 * 50 - 7 * 30)) < APPROX);
});

test("buildTaxLots: totalRealizedUsd is sum of all disposal gainUsd", () => {
  const events: LpEvent[] = [
    acquire(1000, 5, 10),
    acquire(2000, 5, 20),
    dispose(3000, 3, 30),
    dispose(4000, 4, 40),
  ];
  const ledger = buildTaxLots(events, "FIFO");
  const sumFromRows = ledger.disposals.reduce((s, d) => s + d.gainUsd, 0);
  assert.ok(Math.abs(ledger.totalRealizedUsd - sumFromRows) < APPROX);
});

// ---------------------------------------------------------------------------
// Long vs short term
// ---------------------------------------------------------------------------

test("buildTaxLots: term is long when held > 365 days", () => {
  const ONE_YEAR = 365 * 24 * 3600;
  const events: LpEvent[] = [
    acquire(1000, 5, 50),
    dispose(1000 + ONE_YEAR + 1, 5, 80),
  ];
  const ledger = buildTaxLots(events);
  assert.equal(ledger.disposals[0].term, "long");
});

test("buildTaxLots: term is short when held <= 365 days", () => {
  const events: LpEvent[] = [
    acquire(1000, 5, 50),
    dispose(2000, 5, 80), // 1000 seconds later
  ];
  const ledger = buildTaxLots(events);
  assert.equal(ledger.disposals[0].term, "short");
});

// ---------------------------------------------------------------------------
// lpAdd / lpRemove flagging (ambiguous)
// ---------------------------------------------------------------------------

test("buildTaxLots: lpAdd creates an ambiguous open lot", () => {
  const ledger = buildTaxLots([lpAdd(1000, 5, 100)]);
  assert.equal(ledger.openLots.length, 1);
  const lot = ledger.openLots[0];
  assert.equal(lot.ambiguous, true);
  assert.ok(lot.ambiguityReason && lot.ambiguityReason.length > 0);
});

test("buildTaxLots: lpRemove creates a flagged disposal row", () => {
  const events: LpEvent[] = [
    acquire(1000, 5, 100),
    lpRemove(2000, 5, 120),
  ];
  const ledger = buildTaxLots(events);
  assert.equal(ledger.disposals.length, 1);
  const row = ledger.disposals[0];
  assert.equal(row.ambiguous, true);
  assert.ok(row.ambiguityReason && row.ambiguityReason.length > 0);
});

test("buildTaxLots: ambiguous lots surface in flagged list", () => {
  const events: LpEvent[] = [
    lpAdd(1000, 5, 100),   // open ambiguous lot
    acquire(2000, 3, 80),  // clean lot
  ];
  const ledger = buildTaxLots(events);
  // The lpAdd lot should be in flagged
  assert.ok(ledger.flagged.length >= 1, `flagged.length=${ledger.flagged.length}`);
  const flaggedIds = ledger.flagged.map((f) => f.lotId);
  const ambiguousLotId = ledger.openLots.find((l) => l.ambiguous)?.lotId;
  assert.ok(ambiguousLotId && flaggedIds.includes(ambiguousLotId));
});

// ---------------------------------------------------------------------------
// feeClaim
// ---------------------------------------------------------------------------

test("buildTaxLots: feeClaim creates a non-ambiguous lot with FMV basis", () => {
  const ledger = buildTaxLots([feeClaim(1000, 2, 150)]);
  assert.equal(ledger.openLots.length, 1);
  const lot = ledger.openLots[0];
  assert.equal(lot.ambiguous, false);
  assert.ok(Math.abs(lot.costBasisUsd - 150) < APPROX);
  assert.ok(Math.abs(lot.qtyOpen - 2) < APPROX);
});

// ---------------------------------------------------------------------------
// Per-wallet isolation
// ---------------------------------------------------------------------------

test("buildTaxLots: lots are isolated per wallet", () => {
  const events: LpEvent[] = [
    acquire(1000, 10, 50, "Alice", "SOL"),
    acquire(1000, 10, 80, "Bob", "SOL"),
    dispose(2000, 5, 100, "Alice", "SOL"),
  ];
  const ledger = buildTaxLots(events);
  // Only Alice's lot should be partially disposed
  const aliceLot = ledger.openLots.find((l) => l.wallet === "Alice");
  const bobLot = ledger.openLots.find((l) => l.wallet === "Bob");
  assert.ok(aliceLot && Math.abs(aliceLot.qtyOpen - 5) < APPROX, `Alice qtyOpen=${aliceLot?.qtyOpen}`);
  assert.ok(bobLot && Math.abs(bobLot.qtyOpen - 10) < APPROX, `Bob qtyOpen=${bobLot?.qtyOpen}`);
  // Realized gain uses Alice's basis ($50), not Bob's ($80)
  assert.ok(Math.abs(ledger.totalRealizedUsd - (100 - 50) * 5) < APPROX);
});

// ---------------------------------------------------------------------------
// Missing acquisition lot (dispose exceeds holdings)
// ---------------------------------------------------------------------------

test("buildTaxLots: dispose with no prior acquisition emits MISSING flagged row", () => {
  const events: LpEvent[] = [
    dispose(2000, 5, 100), // no prior acquire
  ];
  const ledger = buildTaxLots(events);
  assert.equal(ledger.disposals.length, 1);
  const row = ledger.disposals[0];
  assert.equal(row.lotId, "MISSING");
  assert.equal(row.ambiguous, true);
  // Gain = proceeds with zero basis
  assert.ok(Math.abs(row.gainUsd - 5 * 100) < APPROX);
});

// ---------------------------------------------------------------------------
// Method field in ledger
// ---------------------------------------------------------------------------

test("buildTaxLots: method is recorded on the ledger", () => {
  for (const m of ["FIFO", "HIFO", "SPECID"] as TaxMethod[]) {
    const ledger = buildTaxLots([acquire(1000, 1, 10)], m);
    assert.equal(ledger.method, m);
  }
});

// ---------------------------------------------------------------------------
// Event ordering: events are sorted by t regardless of input order
// ---------------------------------------------------------------------------

test("buildTaxLots: events are processed in time order regardless of input order", () => {
  // Provide dispose BEFORE acquire in input; function should sort
  const events: LpEvent[] = [
    dispose(2000, 5, 80, "W1", "SOL"),
    acquire(1000, 5, 50, "W1", "SOL"),
  ];
  const ledger = buildTaxLots(events, "FIFO");
  // After sorting: acquire t=1000, dispose t=2000 -> clean disposal
  assert.equal(ledger.disposals.length, 1);
  assert.equal(ledger.disposals[0].lotId !== "MISSING", true);
  assert.ok(Math.abs(ledger.disposals[0].gainUsd - (80 - 50) * 5) < APPROX);
});
