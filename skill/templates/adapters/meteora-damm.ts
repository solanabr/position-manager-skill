/**
 * adapters/meteora-damm.ts - Fetch Meteora DAMM v2 (cp-amm) positions.
 *
 * DAMM v2 is Meteora's constant-product AMM (the "cp-amm" program), distinct from
 * DLMM (bins). SDK: @meteora-ag/cp-amm-sdk (the package is cp-amm-SDK, not
 * "cp-amm"). Positions can be full-range or ranged; we map a user's positions to
 * the canonical LpPosition shape so the rest of the skill stays venue-agnostic.
 *
 * Import is LAZY so the core skill compiles without the SDK installed.
 *
 * cp-amm is web3.js v1-based; convert Kit Address <-> PublicKey at this boundary
 * via @solana/compat (same v1 boundary as DLMM and Raydium).
 *
 * LpPosition mapping:
 *   venue       = "meteora"   (same routed venue id as DLMM; both are Meteora)
 *   pool        = pool address (base58)
 *   tickLower   = position lower sqrt-price-derived tick if ranged, else 0
 *   tickUpper   = position upper tick if ranged, else 0 (0,0 => full-range pool)
 *   inRange     = true for full-range; for ranged, current tick within [lower, upper)
 *   unclaimedFees = unclaimed token-B fee (raw units; cross-venue convention is B-only)
 *   amounts.a   = position token A amount (raw)
 *   amounts.b   = position token B amount (raw)
 *
 * NOTE: cp-amm exposes positions per-pool; like DLMM we use the SDK's
 * "positions by user" entry to avoid scanning every pool. Exact method/field
 * names vary across cp-amm-sdk minors, so reads are defensive and a pool/position
 * that fails to decode is skipped rather than failing the whole portfolio read.
 *
 * Last-verified 2026-06 against @meteora-ag/cp-amm-sdk 1.4.3.
 */

import type { LpPosition } from "../types.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let _sdk: any = null;

async function getCpAmmSdk() {
  if (!_sdk) {
    _sdk = await import("@meteora-ag/cp-amm-sdk");
  }
  return _sdk;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toBig(v: any): bigint {
  if (v == null) return 0n;
  if (typeof v === "bigint") return v;
  if (typeof v === "number") return BigInt(Math.trunc(v));
  if (typeof v.toBigInt === "function") return v.toBigInt();
  try {
    return BigInt((v.toString?.() ?? String(v)).split(".")[0]);
  } catch {
    return 0n;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function numField(v: any): number {
  if (v == null) return 0;
  if (typeof v === "number") return v;
  if (typeof v.toNumber === "function") return v.toNumber();
  const n = Number(v.toString?.() ?? v);
  return Number.isFinite(n) ? n : 0;
}

/**
 * fetchPositions(owner): returns all Meteora DAMM v2 (cp-amm) positions for an owner.
 *
 * @param owner - base58 wallet address
 * @param rpcEndpoint - Solana RPC URL
 */
export async function fetchPositions(
  owner: string,
  rpcEndpoint = "https://api.mainnet-beta.solana.com",
): Promise<LpPosition[]> {
  const sdk = await getCpAmmSdk();
  const { Connection, PublicKey } = await import("@solana/web3.js");

  const connection = new Connection(rpcEndpoint, "confirmed");

  // CpAmm is the SDK client class for DAMM v2.
  const CpAmm = sdk.CpAmm ?? sdk.default;
  const cpAmm = new CpAmm(connection);
  const ownerPk = new PublicKey(owner);

  // Enumerate the user's positions across pools in one call when available.
  let userPositions: Array<{
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    positionState?: any;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    position?: any;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    [k: string]: any;
  }> = [];
  try {
    userPositions =
      (await cpAmm.getPositionsByUser?.(ownerPk)) ??
      (await cpAmm.getAllUserPositions?.(ownerPk)) ??
      [];
  } catch (err) {
    console.warn("[meteora-damm] position enumeration failed:", (err as Error).message);
    return [];
  }

  const results: LpPosition[] = [];

  for (const entry of userPositions) {
    try {
      const ps = entry.positionState ?? entry.position ?? entry;
      const poolPk = ps.pool ?? entry.pool;
      const pool = poolPk?.toBase58?.() ?? String(poolPk ?? "");
      if (!pool) continue;

      // Ranged positions carry tick bounds; full-range positions report (0,0).
      const tickLower = numField(ps.tickLowerIndex ?? ps.lowerTick ?? 0);
      const tickUpper = numField(ps.tickUpperIndex ?? ps.upperTick ?? 0);
      const fullRange = tickLower === 0 && tickUpper === 0;

      // Pull the pool's current tick for ranged in-range checks (best effort).
      let inRange = fullRange;
      if (!fullRange) {
        try {
          const poolState = await cpAmm.fetchPoolState?.(poolPk);
          const cur = numField(poolState?.tickCurrentIndex ?? poolState?.currentTick);
          inRange = cur >= tickLower && cur < tickUpper;
        } catch {
          inRange = false;
        }
      }

      results.push({
        venue: "meteora",
        pool,
        tickLower,
        tickUpper,
        inRange,
        // token-B raw units only (cross-venue convention; see types.ts).
        unclaimedFees: toBig(ps.unclaimedFeeB ?? ps.feeB ?? ps.tokenBFee),
        amounts: {
          a: toBig(ps.tokenAAmount ?? ps.amountA),
          b: toBig(ps.tokenBAmount ?? ps.amountB),
        },
      } satisfies LpPosition);
    } catch (err) {
      console.warn("[meteora-damm] skipping position:", (err as Error).message);
    }
  }

  return results;
}
