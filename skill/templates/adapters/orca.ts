/**
 * adapters/orca.ts - Fetch Orca Whirlpool positions via @orca-so/whirlpools v8.
 *
 * @orca-so/whirlpools v8 targets @solana/kit (web3.js v2).
 * Import is LAZY so the core skill compiles without the SDK installed.
 *
 * LpPosition mapping:
 *   venue       = "orca"
 *   pool        = whirlpool address (base58)
 *   tickLower   = position.tickLowerIndex
 *   tickUpper   = position.tickUpperIndex
 *   inRange     = whirlpool.tickCurrentIndex in [tickLower, tickUpper)
 *   unclaimedFees = feeOwedA (token-B normalization omitted: fees stored per-token;
 *                   we return feeOwedB as the canonical unclaimedFees bigint)
 *   amounts.a   = position token A amount (from getTokenAmountsFromLiquidity)
 *   amounts.b   = position token B amount
 */

import type { LpPosition } from "../types.js";

// ---------------------------------------------------------------------------
// Lazy SDK loader
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let _sdk: any = null;

async function getWhirlpoolsSdk() {
  if (!_sdk) {
    _sdk = await import("@orca-so/whirlpools");
  }
  return _sdk;
}

// ---------------------------------------------------------------------------
// Public export
// ---------------------------------------------------------------------------

/**
 * fetchPositions(owner): returns all Orca Whirlpool positions for an owner.
 *
 * @param owner - base58 wallet address
 * @param rpcEndpoint - Solana RPC URL (default: mainnet-beta)
 */
export async function fetchPositions(
  owner: string,
  rpcEndpoint = "https://api.mainnet-beta.solana.com",
): Promise<LpPosition[]> {
  const sdk = await getWhirlpoolsSdk();
  const { createSolanaRpc } = await import("@solana/kit");

  // v8 API: setWhirlpoolsConfig sets the global cluster/config.
  // WhirlpoolContext requires a connection + wallet (read-only here).
  const {
    setWhirlpoolsConfig,
    fetchPositionsForOwner,
  } = sdk;

  // Use the mainnet whirlpools config account (canonical Orca deployment).
  await setWhirlpoolsConfig("solanaMainnet");

  const rpc = createSolanaRpc(rpcEndpoint);

  // fetchPositionsForOwner returns PositionData[] with embedded whirlpool info.
  const positions: Array<{
    address: string;
    data: {
      whirlpool: string;
      tickLowerIndex: number;
      tickUpperIndex: number;
      liquidity: bigint;
      feeOwedA: bigint;
      feeOwedB: bigint;
      // v8 attaches current tick via bundled whirlpool read
      whirlpoolData?: { tickCurrentIndex: number };
      // Derived token amounts (populated by fetchPositionsForOwner in v8)
      tokenAmountA?: bigint;
      tokenAmountB?: bigint;
    };
  }> = await fetchPositionsForOwner(rpc, owner as Parameters<typeof fetchPositionsForOwner>[1]);

  return positions.map((p) => {
    const d = p.data;
    const tickCurrent = d.whirlpoolData?.tickCurrentIndex ?? d.tickLowerIndex;
    const inRange = tickCurrent >= d.tickLowerIndex && tickCurrent < d.tickUpperIndex;

    return {
      venue: "orca",
      pool: d.whirlpool,
      tickLower: d.tickLowerIndex,
      tickUpper: d.tickUpperIndex,
      inRange,
      unclaimedFees: d.feeOwedB,
      amounts: {
        a: d.tokenAmountA ?? 0n,
        b: d.tokenAmountB ?? 0n,
      },
    } satisfies LpPosition;
  });
}
