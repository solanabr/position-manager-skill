/**
 * decoders.ts - Venue-aware "current tick / active bin" decoders for watcher.ts.
 *
 * The realtime watcher subscribes to a venue's POOL STATE account and must read
 * the live price marker from raw account bytes. That marker lives in a DIFFERENT
 * account and at a DIFFERENT offset per venue, so a single hardcoded offset for
 * all venues is wrong. We therefore:
 *
 *   1. PREFER the venue SDK's own account decoder (lazy import). This is the
 *      forward-compatible path: if a struct gains a field, the SDK decoder moves
 *      with it. streaming.md documents this as the canonical approach.
 *   2. FALL BACK to a verified raw byte offset per venue ONLY when the SDK is not
 *      installed. Each offset is derived from the published on-chain layout and
 *      annotated below; these are unit-tested against fixtures in decoders.test.ts.
 *
 * Returns the comparable integer the watcher uses for range checks:
 *   - orca / raydium -> tickCurrentIndex / tickCurrent (i32)
 *   - meteora        -> activeId (i32, the active bin)
 *   - kamino         -> not decodable from a single account (managed vault); the
 *                       watcher should poll the strategy via the adapter instead.
 *
 * Last-verified 2026-06 against:
 *   @orca-so/whirlpools-client v7.0.0 (getWhirlpoolDecoder, shipped transitively
 *                                      by @orca-so/whirlpools v8.0.1)
 *   @raydium-io/raydium-sdk-v2 0.2.53-alpha (PoolInfoLayout.tickCurrent)
 *   @meteora-ag/dlmm v1.9.x      (LbPair.activeId)
 *
 * NOTE: in @orca-so/whirlpools v8 the generated account codecs live in the
 * @orca-so/whirlpools-CLIENT subpackage (the high-level @orca-so/whirlpools
 * package does NOT re-export getWhirlpoolDecoder). We import the client directly.
 */

export type Venue = "orca" | "raydium" | "meteora" | "kamino";

// Cache lazily-imported SDK decoders so we import each venue SDK at most once.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const _decoderCache: Record<string, any> = {};

/**
 * decodeCurrentTick(venue, data): decode the live tick / active bin from a pool
 * account's raw data. Returns null when the venue has no single-account marker
 * (kamino) or the data is too short to decode safely.
 */
export async function decodeCurrentTick(
  venue: Venue,
  data: Uint8Array,
): Promise<number | null> {
  switch (venue) {
    case "orca":
      return decodeOrcaTick(data);
    case "raydium":
      return decodeRaydiumTick(data);
    case "meteora":
      return decodeMeteoraActiveId(data);
    case "kamino":
      // Kamino vaults are managed strategies; "in range" is derived from the
      // strategy account via the adapter, not a single pool tick. Poll instead.
      return null;
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Orca Whirlpool
// ---------------------------------------------------------------------------

/**
 * Orca Whirlpool.tickCurrentIndex.
 *
 * Layout (orca_whirlpools_client Whirlpool struct), cumulative byte offsets:
 *   8   anchor discriminator
 *   +32 whirlpoolsConfig (Pubkey)        -> 40
 *   +1  whirlpoolBump ([u8;1])           -> 41
 *   +2  tickSpacing (u16)                -> 43
 *   +2  feeTierIndexSeed ([u8;2])        -> 45
 *   +2  feeRate (u16)                    -> 47
 *   +2  protocolFeeRate (u16)            -> 49
 *   +16 liquidity (u128)                 -> 65
 *   +16 sqrtPrice (u128)                 -> 81
 *   ==> tickCurrentIndex (i32 LE) at offset 81
 */
export const ORCA_TICK_CURRENT_OFFSET = 81;

async function decodeOrcaTick(data: Uint8Array): Promise<number | null> {
  // 1. Prefer the SDK decoder (forward-compatible with layout changes).
  try {
    if (_decoderCache.orca === undefined) {
      // The generated codec lives in the CLIENT subpackage in v8, not the
      // high-level @orca-so/whirlpools package.
      const client = await import("@orca-so/whirlpools-client");
      _decoderCache.orca =
        typeof client.getWhirlpoolDecoder === "function"
          ? client.getWhirlpoolDecoder()
          : null;
    }
    if (_decoderCache.orca) {
      const decoded = _decoderCache.orca.decode(data) as { tickCurrentIndex: number };
      if (typeof decoded?.tickCurrentIndex === "number") return decoded.tickCurrentIndex;
    }
  } catch {
    // SDK absent or decode failed; fall through to raw offset.
  }
  // 2. Verified raw fallback.
  return readI32LE(data, ORCA_TICK_CURRENT_OFFSET);
}

// ---------------------------------------------------------------------------
// Raydium CLMM PoolState
// ---------------------------------------------------------------------------

/**
 * Raydium CLMM PoolState.tickCurrent.
 *
 * Layout (raydium-sdk-v2 PoolInfoLayout), cumulative byte offsets:
 *   8   anchor discriminator
 *   +1  bump ([u8;1])                    -> 9
 *   +32 ammConfig (Pubkey)               -> 41
 *   +32 owner / creator (Pubkey)         -> 73
 *   +32 tokenMint0 (Pubkey)              -> 105
 *   +32 tokenMint1 (Pubkey)              -> 137
 *   +32 tokenVault0 (Pubkey)             -> 169
 *   +32 tokenVault1 (Pubkey)             -> 201
 *   +32 observationKey (Pubkey)          -> 233
 *   +1  mintDecimals0 (u8)               -> 234
 *   +1  mintDecimals1 (u8)               -> 235
 *   +2  tickSpacing (u16)                -> 237
 *   +16 liquidity (u128)                 -> 253
 *   +16 sqrtPriceX64 (u128)              -> 269
 *   ==> tickCurrent (i32 LE) at offset 269
 *
 * (The legacy "253" comment in the old watcher was wrong: 253 is the START of
 *  liquidity, not tickCurrent.)
 */
export const RAYDIUM_TICK_CURRENT_OFFSET = 269;

async function decodeRaydiumTick(data: Uint8Array): Promise<number | null> {
  // 1. Prefer the SDK PoolInfoLayout decoder when present.
  try {
    if (_decoderCache.raydium === undefined) {
      const sdk = await import("@raydium-io/raydium-sdk-v2");
      // PoolInfoLayout.decode(Buffer) -> { tickCurrent, ... }
      _decoderCache.raydium = sdk.PoolInfoLayout ?? null;
    }
    if (_decoderCache.raydium) {
      const buf = data instanceof Buffer ? data : Buffer.from(data);
      const decoded = _decoderCache.raydium.decode(buf) as { tickCurrent: number };
      if (typeof decoded?.tickCurrent === "number") return decoded.tickCurrent;
    }
  } catch {
    // fall through
  }
  // 2. Verified raw fallback.
  return readI32LE(data, RAYDIUM_TICK_CURRENT_OFFSET);
}

// ---------------------------------------------------------------------------
// Meteora DLMM LbPair
// ---------------------------------------------------------------------------

/**
 * Meteora DLMM LbPair.activeId (the active bin).
 *
 * Layout (lb_clmm LbPair struct), cumulative byte offsets:
 *   8   anchor discriminator
 *   +32 parameters (StaticParameters, packed struct)  -> 40
 *   +32 vParameters (VariableParameters, packed)      -> 72
 *   +1  bumpSeed ([u8;1])                              -> 73
 *   +2  binStepSeed ([u8;2])                           -> 75
 *   +1  pairType (u8)                                  -> 76
 *   ==> activeId (i32 LE) at offset 76
 *
 * NOTE: the exact StaticParameters/VariableParameters byte sizes are program-
 * version dependent. The SDK decoder is STRONGLY preferred for Meteora; the raw
 * offset is a best-effort fallback only. Bin span is INCLUSIVE (see watcher.ts).
 */
export const METEORA_ACTIVE_ID_OFFSET = 76;

async function decodeMeteoraActiveId(data: Uint8Array): Promise<number | null> {
  // 1. Prefer the SDK's LbPair account decoder via its anchor program/coder.
  try {
    if (_decoderCache.meteora === undefined) {
      const mod = await import("@meteora-ag/dlmm");
      // The SDK exposes its borsh struct via a named export in recent builds.
      // We probe for a decode entry; if absent, mark null and use raw offset.
      const anyMod = mod as Record<string, unknown>;
      _decoderCache.meteora =
        (anyMod.LbPairAccount as { decode?: (b: Buffer) => { activeId: number } }) ??
        (anyMod.LbPair as { decode?: (b: Buffer) => { activeId: number } }) ??
        null;
    }
    if (_decoderCache.meteora?.decode) {
      const buf = data instanceof Buffer ? data : Buffer.from(data);
      const decoded = _decoderCache.meteora.decode(buf) as { activeId: number };
      if (typeof decoded?.activeId === "number") return decoded.activeId;
    }
  } catch {
    // fall through
  }
  // 2. Best-effort raw fallback.
  return readI32LE(data, METEORA_ACTIVE_ID_OFFSET);
}

// ---------------------------------------------------------------------------
// Raw read helper
// ---------------------------------------------------------------------------

/** Read a little-endian i32 at offset; returns null if data is too short. */
export function readI32LE(data: Uint8Array, offset: number): number | null {
  if (data.length < offset + 4) return null;
  return new DataView(data.buffer, data.byteOffset, data.byteLength).getInt32(offset, true);
}
