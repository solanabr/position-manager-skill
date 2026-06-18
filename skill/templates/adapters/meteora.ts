/**
 * adapters/meteora.ts - Fetch Meteora DLMM positions via @meteora-ag/dlmm.
 *
 * Import is LAZY so the core skill compiles without the SDK installed.
 *
 * Meteora DLMM uses bin IDs (not tick indices). We map:
 *   binIdLower / binIdUpper -> "tick" space via bin_step:
 *     tick = binId * binStep   (approximation; sufficient for range-check uniformity)
 *
 * LpPosition mapping:
 *   venue       = "meteora"
 *   pool        = lb pair address (base58)
 *   tickLower   = lowerBinId * binStep
 *   tickUpper   = upperBinId * binStep
 *   inRange     = activeBinId in [lowerBinId, upperBinId]
 *   unclaimedFees = feeY (token B) raw units
 *   amounts.a   = amountX (token A)
 *   amounts.b   = amountY (token B)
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

/**
 * fetchPositions(owner): returns all Meteora DLMM positions for an owner.
 *
 * NOTE: Meteora does not expose a single "get all positions for owner" RPC in
 * the public SDK. The standard pattern is:
 *   1. Enumerate known lb-pair addresses (via REST or stored list).
 *   2. Call dlmm.getPositionsByUserAndLbPair(owner) per pair.
 *
 * This adapter fetches the pair list from the Meteora REST API to avoid
 * requiring the caller to provide pair addresses.
 *
 * @param owner - base58 wallet address
 * @param rpcEndpoint - Solana RPC URL
 * @param pairListUrl - override Meteora pair list endpoint
 */
export async function fetchPositions(
  owner: string,
  rpcEndpoint = "https://api.mainnet-beta.solana.com",
  pairListUrl = "https://dlmm-api.meteora.ag/pair/all",
): Promise<LpPosition[]> {
  const { default: DLMM } = await getDlmmSdk();
  const { Connection, PublicKey } = await import("@solana/web3.js");

  const connection = new Connection(rpcEndpoint, "confirmed");

  // Fetch all pair addresses from REST - avoids on-chain enumeration.
  const pairAddresses = await fetchPairAddresses(pairListUrl);

  const results: LpPosition[] = [];

  // Process pairs in batches of 10 to limit concurrent RPC calls.
  const BATCH = 10;
  for (let i = 0; i < pairAddresses.length; i += BATCH) {
    const batch = pairAddresses.slice(i, i + BATCH);
    const settled = await Promise.allSettled(
      batch.map((addr) => fetchPositionsForPair(DLMM, connection, owner, addr)),
    );
    for (const r of settled) {
      if (r.status === "fulfilled") results.push(...r.value);
    }
  }

  return results;
}

// ---------------------------------------------------------------------------
// Per-pair fetch
// ---------------------------------------------------------------------------

async function fetchPositionsForPair(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  DLMM: any,
  connection: import("@solana/web3.js").Connection,
  owner: string,
  pairAddress: string,
): Promise<LpPosition[]> {
  const { PublicKey } = await import("@solana/web3.js");

  let dlmm: {
    binStep: number;
    lbPair: { publicKey: { toBase58(): string }; account: { activeId: number } };
    getPositionsByUserAndLbPair(
      owner: import("@solana/web3.js").PublicKey,
    ): Promise<{ userPositions: Array<{
      positionData: {
        lowerBinId: number;
        upperBinId: number;
        totalXAmount: string;
        totalYAmount: string;
        feeX: string;
        feeY: string;
      };
    }> }>;
  };

  try {
    dlmm = await DLMM.create(connection, new PublicKey(pairAddress));
  } catch {
    // Pair may no longer exist or be migrated; skip silently.
    return [];
  }

  const { userPositions } = await dlmm.getPositionsByUserAndLbPair(
    new PublicKey(owner),
  );

  if (!userPositions.length) return [];

  const binStep = dlmm.binStep;
  const activeBinId = dlmm.lbPair.account.activeId;
  const pool = dlmm.lbPair.publicKey.toBase58();

  return userPositions.map((up) => {
    const d = up.positionData;
    const lowerBinId = d.lowerBinId;
    const upperBinId = d.upperBinId;
    const inRange = activeBinId >= lowerBinId && activeBinId <= upperBinId;

    return {
      venue: "meteora",
      pool,
      // Map bin IDs to tick-space approximation using bin_step.
      tickLower: lowerBinId * binStep,
      tickUpper: upperBinId * binStep,
      inRange,
      unclaimedFees: BigInt(d.feeY || "0"),
      amounts: {
        a: BigInt(d.totalXAmount || "0"),
        b: BigInt(d.totalYAmount || "0"),
      },
    } satisfies LpPosition;
  });
}

// ---------------------------------------------------------------------------
// REST pair list
// ---------------------------------------------------------------------------

async function fetchPairAddresses(url: string): Promise<string[]> {
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Meteora pair list HTTP ${res.status}`);
  const pairs = (await res.json()) as Array<{ address: string }>;
  return pairs.map((p) => p.address);
}
