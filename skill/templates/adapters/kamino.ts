/**
 * adapters/kamino.ts - Fetch Kamino vault positions via @kamino-finance/kliquidity-sdk.
 *
 * Kamino strategies auto-compound user liquidity into an underlying CLMM pool
 * (Orca / Raydium). This adapter represents a Kamino share holding as an LpPosition
 * with the strategy's current tick range (from the strategy's position on-chain).
 *
 * Import is LAZY so the core skill compiles without kliquidity installed.
 *
 * MIGRATION NOTE: @kamino-finance/kliquidity-sdk governs CLMM-backed LP strategies.
 * The new @kamino-finance/klend-sdk KaminoVault targets lending-native vaults.
 * As of 2026-06 use kliquidity for CLMM vaults; watch upstream for migration.
 *
 * LpPosition mapping:
 *   venue         = "kamino"
 *   pool          = strategy address (proxy for pool; strategy wraps the underlying pool)
 *   tickLower     = strategy.currentPosition.tickLowerIndex (underlying CLMM tick)
 *   tickUpper     = strategy.currentPosition.tickUpperIndex
 *   inRange       = strategy.currentPosition.status == IN_RANGE
 *   unclaimedFees = 0n (Kamino auto-compounds; fees are NOT separately claimable by user)
 *   amounts.a     = user estimated tokenA = (sharesOwned / totalShares) * strategyAmountA
 *   amounts.b     = user estimated tokenB
 */

import type { LpPosition } from "../types.js";

// ---------------------------------------------------------------------------
// Lazy SDK loader
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let _sdk: any = null;

async function getKliquiditySdk() {
  if (!_sdk) {
    _sdk = await import("@kamino-finance/kliquidity-sdk");
  }
  return _sdk;
}

// ---------------------------------------------------------------------------
// Public export
// ---------------------------------------------------------------------------

/**
 * fetchPositions(owner): returns Kamino vault share positions for an owner,
 * normalized to LpPosition with the strategy's active CLMM tick range.
 *
 * @param owner - base58 wallet address
 * @param rpcEndpoint - Solana RPC URL
 */
export async function fetchPositions(
  owner: string,
  rpcEndpoint = "https://api.mainnet-beta.solana.com",
): Promise<LpPosition[]> {
  const { Kamino } = await getKliquiditySdk();
  const { Connection } = await import("@solana/web3.js");

  const connection = new Connection(rpcEndpoint, "confirmed");

  // kliquidity Kamino class provides strategy + user share queries.
  const kamino = new Kamino("mainnet-beta", connection);

  // Fetch all LIVE strategies.
  const strategies = await kamino.getStrategies({ status: "LIVE" });

  const results: LpPosition[] = [];

  const BATCH = 8;
  for (let i = 0; i < strategies.length; i += BATCH) {
    const batch = strategies.slice(i, i + BATCH);
    const settled = await Promise.allSettled(
      batch.map((s: { address: { toBase58(): string } }) =>
        fetchUserPositionForStrategy(kamino, owner, s.address.toBase58()),
      ),
    );
    for (const r of settled) {
      if (r.status === "fulfilled" && r.value) results.push(r.value);
    }
  }

  return results;
}

// ---------------------------------------------------------------------------
// Per-strategy share -> LpPosition
// ---------------------------------------------------------------------------

async function fetchUserPositionForStrategy(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  kamino: any,
  owner: string,
  strategyAddress: string,
): Promise<LpPosition | null> {
  const [strategy, userShares] = await Promise.all([
    kamino.getStrategyByAddress(strategyAddress),
    kamino.getUserSharesForStrategy(owner, strategyAddress).catch(() => null),
  ]);

  if (!strategy) return null;

  const shares = BigInt(userShares?.toString() ?? "0");
  if (shares === 0n) return null;

  // strategy.currentPosition holds the active CLMM range.
  const cp = strategy.currentPosition;
  if (!cp) return null;

  const tickLower: number = cp.tickLowerIndex ?? 0;
  const tickUpper: number = cp.tickUpperIndex ?? 0;

  // "IN_RANGE" status from kliquidity strategy account.
  const inRange: boolean =
    typeof cp.status === "string"
      ? cp.status.toUpperCase().includes("IN_RANGE")
      : false;

  const totalShares = BigInt(strategy.sharesIssued?.toString() ?? "1");
  const stratAmtA = BigInt(strategy.tokenAAmounts?.toString() ?? "0");
  const stratAmtB = BigInt(strategy.tokenBAmounts?.toString() ?? "0");

  const estimatedA = totalShares > 0n ? (stratAmtA * shares) / totalShares : 0n;
  const estimatedB = totalShares > 0n ? (stratAmtB * shares) / totalShares : 0n;

  return {
    venue: "kamino",
    pool: strategyAddress,
    tickLower,
    tickUpper,
    inRange,
    // Kamino auto-compounds; fees are not separately claimable by user.
    unclaimedFees: 0n,
    amounts: { a: estimatedA, b: estimatedB },
  } satisfies LpPosition;
}
