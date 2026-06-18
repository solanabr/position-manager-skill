/**
 * adapters/raydium.ts - Fetch Raydium CLMM positions via @raydium-io/raydium-sdk-v2.
 *
 * SDK version: 0.2.53-alpha (pin exact; alpha releases have breaking changes).
 * Import is LAZY so the core skill compiles without the SDK installed.
 *
 * LpPosition mapping:
 *   venue       = "raydium"
 *   pool        = CLMM pool id (base58)
 *   tickLower   = position.tickLower.tick
 *   tickUpper   = position.tickUpper.tick
 *   inRange     = pool.state.tickCurrent in [tickLower, tickUpper)
 *   unclaimedFees = tokenFeeAmountB (raw, to match cross-venue convention)
 *   amounts.a   = position.amountA (BN -> bigint)
 *   amounts.b   = position.amountB (BN -> bigint)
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
  const { Connection } = await import("@solana/web3.js");

  // Raydium SDK v2 still wraps web3.js v1 Connection internally.
  // Use @solana/compat at the call boundary if mixing with Kit elsewhere.
  const connection = new Connection(rpcEndpoint, "confirmed");

  const raydium = await Raydium.load({
    connection,
    owner,
    disableFeatureCheck: true,
    blockhashCommitment: "confirmed",
  });

  // getOwnerPositionInfo returns all CLMM positions with pool state embedded.
  const { positionList } = await raydium.clmm.getOwnerPositionInfo({
    programId: CLMM_PROGRAM_ID,
  });

  return positionList.map((pos: {
    poolId: { toBase58(): string };
    tickLower: { tick: number };
    tickUpper: { tick: number };
    poolInfo: { currentPrice: unknown; state: { tickCurrent: number } };
    amountA: { toBigInt?(): bigint; toString(): string };
    amountB: { toBigInt?(): bigint; toString(): string };
    tokenFeeAmountA: { toBigInt?(): bigint; toString(): string };
    tokenFeeAmountB: { toBigInt?(): bigint; toString(): string };
  }) => {
    const tickCurrent = pos.poolInfo.state.tickCurrent;
    const tickLower = pos.tickLower.tick;
    const tickUpper = pos.tickUpper.tick;
    const inRange = tickCurrent >= tickLower && tickCurrent < tickUpper;

    // BN objects: prefer toBigInt() if available (SDK v2 recent builds), else parse string.
    const toBig = (v: { toBigInt?(): bigint; toString(): string }): bigint =>
      typeof v.toBigInt === "function" ? v.toBigInt() : BigInt(v.toString());

    return {
      venue: "raydium",
      pool: pos.poolId.toBase58(),
      tickLower,
      tickUpper,
      inRange,
      unclaimedFees: toBig(pos.tokenFeeAmountB),
      amounts: {
        a: toBig(pos.amountA),
        b: toBig(pos.amountB),
      },
    } satisfies LpPosition;
  });
}
