/**
 * adapters/meteora.ts - Fetch Meteora DLMM positions via @meteora-ag/dlmm.
 *
 * Import is LAZY so the core skill compiles without the SDK installed.
 *
 * SINGLE CALL: DLMM.getAllLbPairPositionsByUser(connection, owner) returns ALL
 * of a user's positions across EVERY lb-pair in one request. Do NOT enumerate
 * the entire pair list and DLMM.create() per pair - that is thousands of
 * RPC-heavy account loads and will rate-limit / time out.
 *
 * Meteora uses bin IDs, not tick indices. We store the RAW bin IDs in
 * tickLower / tickUpper (documented in types.ts: for bin venues these are bin
 * ids, not CLMM ticks - do not compare them against Orca/Raydium ticks). inRange
 * is computed from bin IDs with an INCLUSIVE upper bound (activeId <= upperBinId).
 *
 * LpPosition mapping:
 *   venue       = "meteora"
 *   pool        = lb pair address (base58)
 *   tickLower   = lowerBinId   (raw bin id)
 *   tickUpper   = upperBinId   (raw bin id)
 *   inRange     = activeId in [lowerBinId, upperBinId]  (inclusive)
 *   unclaimedFees = feeY (token-B raw units; cross-venue convention is B-only)
 *   amounts.a   = totalXAmount (token A)
 *   amounts.b   = totalYAmount (token B)
 *
 * Last-verified 2026-06 against @meteora-ag/dlmm 1.9.x.
 */

import type { LpPosition } from "../types.js";

// ---------------------------------------------------------------------------
// Lazy SDK loader
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let _sdk: any = null;

async function getDlmmSdk() {
  if (!_sdk) {
    _sdk = await import("@meteora-ag/dlmm");
  }
  return _sdk;
}

// ---------------------------------------------------------------------------
// Public export
// ---------------------------------------------------------------------------

interface PositionData {
  lowerBinId: number;
  upperBinId: number;
  totalXAmount: string;
  totalYAmount: string;
  feeX: string;
  feeY: string;
}

interface UserPairPositions {
  lbPair: { activeId: number };
  lbPairPositionsData: Array<{ positionData: PositionData }>;
}

/**
 * fetchPositions(owner): returns all Meteora DLMM positions for an owner in ONE
 * cross-pair SDK call.
 *
 * @param owner - base58 wallet address
 * @param rpcEndpoint - Solana RPC URL
 */
export async function fetchPositions(
  owner: string,
  rpcEndpoint = "https://api.mainnet-beta.solana.com",
): Promise<LpPosition[]> {
  const { default: DLMM } = await getDlmmSdk();
  const { Connection, PublicKey } = await import("@solana/web3.js");

  const connection = new Connection(rpcEndpoint, "confirmed");

  // ONE call: Map<lbPairAddress, { lbPair, lbPairPositionsData }> for all pairs.
  let userPositions: Map<string, UserPairPositions>;
  try {
    userPositions = await DLMM.getAllLbPairPositionsByUser(
      connection,
      new PublicKey(owner),
    );
  } catch (err) {
    console.warn("[meteora] getAllLbPairPositionsByUser failed:", (err as Error).message);
    return [];
  }

  const results: LpPosition[] = [];

  for (const [pairAddress, pair] of userPositions.entries()) {
    // Known SDK bug: some pairs throw on "feeAmountXPerTokenStored" decoding.
    // Skip the affected pair rather than failing the whole portfolio read.
    try {
      // activeId lives directly on lbPair (NO .account wrapper).
      const activeBinId = pair.lbPair.activeId;
      for (const up of pair.lbPairPositionsData) {
        const d = up.positionData;
        const inRange = activeBinId >= d.lowerBinId && activeBinId <= d.upperBinId;
        results.push({
          venue: "meteora",
          pool: pairAddress,
          // Raw bin ids (NOT a fake binId*binStep tick - see types.ts).
          tickLower: d.lowerBinId,
          tickUpper: d.upperBinId,
          inRange,
          // token-B raw units only (cross-venue convention; see types.ts).
          unclaimedFees: BigInt(d.feeY || "0"),
          amounts: {
            a: BigInt(d.totalXAmount || "0"),
            b: BigInt(d.totalYAmount || "0"),
          },
        } satisfies LpPosition);
      }
    } catch (err) {
      console.warn(
        `[meteora] skipping pair ${pairAddress}: ${(err as Error).message}`,
      );
    }
  }

  return results;
}
