/**
 * adapters/raydium.ts - Fetch Raydium CLMM positions via @raydium-io/raydium-sdk-v2.
 *
 * SDK version: 0.2.53-alpha (pin EXACT; alpha builds change method/return shapes).
 * Shape verified 2026-06 against 0.2.53-alpha.
 * Import is LAZY so the core skill compiles without the SDK installed.
 *
 * SHAPE: getOwnerPositionInfo({ programId }) returns a bare ARRAY of position
 * accounts. Each carries numeric tickLower / tickUpper plus the poolId, but NOT
 * the live pool tickCurrent. The current tick must be fetched from pool state via
 * getRpcClmmPoolInfo({ poolId }) (as positions.md does), otherwise inRange is
 * meaningless. Pool reads are deduped by poolId so positions sharing a pool only
 * fetch once.
 *
 * LpPosition mapping:
 *   venue       = "raydium"
 *   pool        = CLMM pool id (base58)
 *   tickLower   = position.tickLower (number)
 *   tickUpper   = position.tickUpper (number)
 *   inRange     = poolInfo.tickCurrent in [tickLower, tickUpper)
 *   unclaimedFees = tokenFeesOwedB (token-B raw units; cross-venue convention)
 *   amounts.a   = position amountA (BN -> bigint)
 *   amounts.b   = position amountB (BN -> bigint)
 *
 * Raydium SDK v2 is web3.js v1-based; convert Kit Address <-> PublicKey at this
 * boundary with @solana/compat. (Only Raydium and Meteora remain v1; Orca v8 and
 * Kamino kliquidity v13 are Kit-native.)
 */

import type { LpPosition } from "../types.js";

// ---------------------------------------------------------------------------
// Lazy SDK loader
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let _sdk: any = null;

async function getRaydiumSdk() {
  if (!_sdk) {
    _sdk = await import("@raydium-io/raydium-sdk-v2");
  }
  return _sdk;
}

// BN | bigint | number | string -> bigint, defensively.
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

interface RaydiumPosition {
  poolId: { toBase58(): string };
  tickLower: number;
  tickUpper: number;
  amountA?: unknown;
  amountB?: unknown;
  tokenFeesOwedA?: unknown;
  tokenFeesOwedB?: unknown;
}

// ---------------------------------------------------------------------------
// Public export
// ---------------------------------------------------------------------------

/**
 * fetchPositions(owner): returns all Raydium CLMM positions for an owner.
 *
 * @param owner - base58 wallet address
 * @param rpcEndpoint - Solana RPC URL (default: mainnet-beta)
 */
export async function fetchPositions(
  owner: string,
  rpcEndpoint = "https://api.mainnet-beta.solana.com",
): Promise<LpPosition[]> {
  const { Raydium, CLMM_PROGRAM_ID } = await getRaydiumSdk();
  const { Connection, PublicKey } = await import("@solana/web3.js");

  const connection = new Connection(rpcEndpoint, "confirmed");

  const raydium = await Raydium.load({
    connection,
    owner: new PublicKey(owner),
    disableFeatureCheck: true,
    blockhashCommitment: "confirmed",
  });

  // Bare array of CLMM positions for the owner (no embedded live pool tick).
  const positions: RaydiumPosition[] = await raydium.clmm.getOwnerPositionInfo({
    programId: CLMM_PROGRAM_ID,
  });

  if (!positions.length) return [];

  // Fetch each DISTINCT pool's live tickCurrent once.
  const tickByPool = new Map<string, number>();
  const distinctPools = [...new Set(positions.map((p) => p.poolId.toBase58()))];
  await Promise.all(
    distinctPools.map(async (poolId) => {
      try {
        const info = await raydium.clmm.getRpcClmmPoolInfo({ poolId });
        tickByPool.set(poolId, Number(info.tickCurrent));
      } catch {
        // Leave unset; inRange falls back to false (not "always in range").
      }
    }),
  );

  return positions.map((pos) => {
    const poolId = pos.poolId.toBase58();
    const tickCurrent = tickByPool.get(poolId);
    const tickLower = pos.tickLower;
    const tickUpper = pos.tickUpper;
    const inRange =
      tickCurrent != null && tickCurrent >= tickLower && tickCurrent < tickUpper;

    return {
      venue: "raydium",
      pool: poolId,
      tickLower,
      tickUpper,
      inRange,
      // token-B raw units only (cross-venue convention; see types.ts).
      unclaimedFees: toBig(pos.tokenFeesOwedB),
      amounts: {
        a: toBig(pos.amountA),
        b: toBig(pos.amountB),
      },
    } satisfies LpPosition;
  });
}
