/**
 * adapters/orca.ts - Fetch Orca Whirlpool positions via @orca-so/whirlpools v8.
 *
 * @orca-so/whirlpools v8 targets @solana/kit (web3.js v2). Kit-native: the rpc
 * is `createSolanaRpc(...)`, not a web3.js v1 Connection.
 * Import is LAZY so the core skill compiles without the SDK installed.
 *
 * IMPORTANT: fetchPositionsForOwner returns PositionData[] that carry only the
 * whirlpool ADDRESS plus the position's own tickLowerIndex / tickUpperIndex /
 * liquidity / feeOwedA / feeOwedB - NOT the pool's tickCurrentIndex. To know
 * whether a position is in range we MUST fetch the whirlpool account separately
 * and read pool.data.tickCurrentIndex. (Skipping this makes inRange always true.)
 *
 * PACKAGE BOUNDARIES in v8 (verified 2026-06): the high-level @orca-so/whirlpools
 * exposes fetchPositionsForOwner; the per-pool account read (fetchWhirlpool) lives
 * in @orca-so/whirlpools-CLIENT; and the position math (decreaseLiquidityQuote)
 * lives in @orca-so/whirlpools-CORE (wasm). Both are shipped transitively by v8.
 *
 * LpPosition mapping:
 *   venue       = "orca"
 *   pool        = whirlpool address (base58)
 *   tickLower   = position.tickLowerIndex
 *   tickUpper   = position.tickUpperIndex
 *   inRange     = whirlpool.tickCurrentIndex in [tickLower, tickUpper)
 *   unclaimedFees = feeOwedB (token-B raw units; cross-venue convention is B-only,
 *                   see types.ts - do NOT sum A+B, they are different tokens)
 *   amounts.a   = token A amount at current price (core decreaseLiquidityQuote)
 *   amounts.b   = token B amount at current price
 *
 * Last-verified 2026-06 against @orca-so/whirlpools 8.0.1
 * (whirlpools-client 7.0.0, whirlpools-core 3.1.0).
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

interface OrcaPositionData {
  whirlpool: string;
  tickLowerIndex: number;
  tickUpperIndex: number;
  liquidity: bigint;
  feeOwedA: bigint;
  feeOwedB: bigint;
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
  const { createSolanaRpc, address } = await import("@solana/kit");

  // v8 high-level entry: fetchPositionsForOwner(rpc, owner). It takes the rpc
  // directly - there is NO setWhirlpoolsConfig in v8 (config is implicit in the
  // canonical mainnet deployment baked into the client).
  const { fetchPositionsForOwner } = sdk;

  // fetchWhirlpool (the per-pool account read) lives in the CLIENT subpackage in
  // v8, NOT on the high-level @orca-so/whirlpools package.
  const { fetchWhirlpool } = await import("@orca-so/whirlpools-client");

  const rpc = createSolanaRpc(rpcEndpoint);

  // PositionData[] - whirlpool address + the position's OWN bounds/fees only.
  const raw: Array<{ data?: OrcaPositionData }> = await fetchPositionsForOwner(
    rpc,
    owner as Parameters<typeof fetchPositionsForOwner>[1],
  );

  const positions = raw.filter((p): p is { data: OrcaPositionData } => !!p?.data);

  // Fetch each DISTINCT whirlpool once; cache its tickCurrentIndex AND sqrtPrice
  // by address so positions that share a pool do not refetch it. sqrtPrice is the
  // input the liquidity quote needs (not the tick).
  const poolState = new Map<string, { tick: number; sqrtPrice: bigint }>();
  const distinctPools = [...new Set(positions.map((p) => p.data.whirlpool))];
  await Promise.all(
    distinctPools.map(async (poolAddr) => {
      try {
        const pool = await fetchWhirlpool(rpc, address(poolAddr));
        poolState.set(poolAddr, {
          tick: pool.data.tickCurrentIndex as number,
          sqrtPrice: BigInt(pool.data.sqrtPrice as bigint | string),
        });
      } catch {
        // Leave unset; inRange falls back to false (conservative, not "always true").
      }
    }),
  );

  // Position math comes from @orca-so/whirlpools-CORE in v8 (wasm bindings), not
  // the high-level package. Signature is POSITIONAL:
  //   decreaseLiquidityQuote(liquidityDelta, slippageBps, currentSqrtPrice,
  //                          tickLowerIndex, tickUpperIndex)
  let decreaseLiquidityQuote:
    | ((
        liquidityDelta: bigint,
        slippageBps: number,
        currentSqrtPrice: bigint,
        tickLower: number,
        tickUpper: number,
      ) => { tokenEstA?: bigint; tokenEstB?: bigint })
    | undefined;
  try {
    ({ decreaseLiquidityQuote } = await import("@orca-so/whirlpools-core"));
  } catch {
    // core absent; amounts stay 0n (still safe).
  }

  return positions.map((p) => {
    const d = p.data;
    const ps = poolState.get(d.whirlpool);
    const tickCurrent = ps?.tick;
    const inRange =
      tickCurrent != null &&
      tickCurrent >= d.tickLowerIndex &&
      tickCurrent < d.tickUpperIndex;

    let amtA = 0n;
    let amtB = 0n;
    if (decreaseLiquidityQuote && ps && d.liquidity > 0n) {
      try {
        const q = decreaseLiquidityQuote(
          d.liquidity,
          0,
          ps.sqrtPrice,
          d.tickLowerIndex,
          d.tickUpperIndex,
        );
        amtA = q.tokenEstA ?? 0n;
        amtB = q.tokenEstB ?? 0n;
      } catch {
        // Quote shape varies across core minors; leave amounts 0n on mismatch.
      }
    }

    return {
      venue: "orca",
      pool: d.whirlpool,
      tickLower: d.tickLowerIndex,
      tickUpper: d.tickUpperIndex,
      inRange,
      // token-B raw units only (cross-venue convention; see types.ts).
      unclaimedFees: d.feeOwedB,
      amounts: { a: amtA, b: amtB },
    } satisfies LpPosition;
  });
}
