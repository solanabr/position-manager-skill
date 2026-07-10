/**
 * decoders.test.ts
 *
 * Zero-dependency tests for decoders.ts. Run with: node --test
 *
 * These exercise the VERIFIED RAW-OFFSET fallback path (no SDK installed in CI),
 * proving the watcher decodes the correct tick / active bin per venue. The SDK
 * decoder path is preferred at runtime but cannot be exercised offline; the raw
 * fallback is what guards against the original "offset 261 for everything" bug.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  decodeCurrentTick,
  readI32LE,
  ORCA_TICK_CURRENT_OFFSET,
  RAYDIUM_TICK_CURRENT_OFFSET,
  METEORA_ACTIVE_ID_OFFSET,
} from "./decoders.ts";

// Build a synthetic account blob with a known i32 LE written at `offset`.
function blobWithTickAt(offset: number, tick: number, size = 512): Uint8Array {
  const buf = new Uint8Array(size);
  new DataView(buf.buffer).setInt32(offset, tick, true);
  return buf;
}

// ---------------------------------------------------------------------------
// readI32LE
// ---------------------------------------------------------------------------

test("readI32LE reads a little-endian i32 at offset", () => {
  const blob = blobWithTickAt(81, -44321);
  assert.equal(readI32LE(blob, 81), -44321);
});

test("readI32LE returns null when data is too short", () => {
  assert.equal(readI32LE(new Uint8Array(82), 81), null); // needs offset+4 = 85
});

test("readI32LE respects byteOffset of a subarray view", () => {
  const backing = new Uint8Array(600);
  new DataView(backing.buffer).setInt32(120, 12345, true);
  const view = backing.subarray(40); // byteOffset 40 -> tick now at local 80
  assert.equal(readI32LE(view, 80), 12345);
});

// ---------------------------------------------------------------------------
// Orca: tick at offset 81 (NOT 261)
// ---------------------------------------------------------------------------

test("orca decodes tickCurrentIndex at offset 81", async () => {
  const tick = 87654;
  const blob = blobWithTickAt(ORCA_TICK_CURRENT_OFFSET, tick);
  assert.equal(ORCA_TICK_CURRENT_OFFSET, 81);
  assert.equal(await decodeCurrentTick("orca", blob), tick);
});

test("orca does NOT read the old wrong offset 261", async () => {
  // Write a decoy value at 261; the real tick (at 81) must win.
  const blob = blobWithTickAt(81, 100);
  new DataView(blob.buffer).setInt32(261, 999999, true);
  assert.equal(await decodeCurrentTick("orca", blob), 100);
});

test("orca handles negative ticks (price below 1.0)", async () => {
  const blob = blobWithTickAt(ORCA_TICK_CURRENT_OFFSET, -123456);
  assert.equal(await decodeCurrentTick("orca", blob), -123456);
});

// ---------------------------------------------------------------------------
// Raydium: tick at offset 269 (NOT 253)
// ---------------------------------------------------------------------------

test("raydium decodes tickCurrent at offset 269", async () => {
  const tick = 55555;
  const blob = blobWithTickAt(RAYDIUM_TICK_CURRENT_OFFSET, tick);
  assert.equal(RAYDIUM_TICK_CURRENT_OFFSET, 269);
  assert.equal(await decodeCurrentTick("raydium", blob), tick);
});

// ---------------------------------------------------------------------------
// Meteora: activeId at offset 76
// ---------------------------------------------------------------------------

test("meteora decodes activeId at offset 76", async () => {
  const activeId = -2048;
  const blob = blobWithTickAt(METEORA_ACTIVE_ID_OFFSET, activeId);
  assert.equal(METEORA_ACTIVE_ID_OFFSET, 76);
  assert.equal(await decodeCurrentTick("meteora", blob), activeId);
});

// ---------------------------------------------------------------------------
// Kamino: no single-account marker
// ---------------------------------------------------------------------------

test("kamino returns null (managed vault, not a single pool tick)", async () => {
  assert.equal(await decodeCurrentTick("kamino", new Uint8Array(512)), null);
});

// ---------------------------------------------------------------------------
// Short / malformed data is safe
// ---------------------------------------------------------------------------

test("decode returns null for a too-short blob instead of throwing", async () => {
  const tiny = new Uint8Array(8);
  assert.equal(await decodeCurrentTick("orca", tiny), null);
  assert.equal(await decodeCurrentTick("raydium", tiny), null);
  assert.equal(await decodeCurrentTick("meteora", tiny), null);
});
