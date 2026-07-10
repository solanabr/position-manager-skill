/**
 * adapters/kamino.ts - Fetch Kamino vault positions via @kamino-finance/kliquidity-sdk.
 *
 * Kamino strategies auto-compound user liquidity into an underlying CLMM pool
 * (Orca / Raydium). This adapter represents a Kamino share holding as an LpPosition
 * with the strategy's current tick range (from the strategy's position on-chain).
 *
 * Import is LAZY so the core skill compiles without kliquidity installed.
 *
 * TRANSPORT: kliquidity-sdk v13 is @solana/kit-NATIVE. Construct it with
 *   const rpc = createSolanaRpc(rpcEndpoint);  new Kamino("mainnet-beta", rpc)
 * NOT with a web3.js v1 Connection. (v12 and earlier took a Connection; v13 took
 * the Kit rpc. The previously-documented "Kamino = web3.js v1 boundary" note was
 * stale for v13.)
 *
 * SURFACE: list LIVE strategies with getAllStrategiesWithFilters({
 *   strategyCreationStatus: "LIVE" }); read a user's shares with
 * getUserSharesBalanceForStrategy(owner, strategy). (getStrategies / getUserShares
 * / getUserSharesForStrategy were never methods on the kliquidity Kamino class.)
 *
 * LpPosition mapping:
 *   venue         = "kamino"
 *   pool          = strategy address (proxy for pool; strategy wraps the underlying pool)
 *   tickLower     = strategy.currentPosition tick lower (underlying CLMM tick)
 *   tickUpper     = strategy.currentPosition tick upper
 *   inRange       = strategy current price within the strategy's range
 *   unclaimedFees = 0n (Kamino auto-compounds; fees are NOT separately claimable)
 *   amounts.a     = user estimated tokenA = (sharesOwned / totalShares) * strategyAmountA
 *   amounts.b     = user estimated tokenB
 *
 * Last-verified 2026-06 against @kamino-finance/kliquidity-sdk 13.0.0.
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
  // v13 is Kit-native: pass a Kit rpc, not a web3.js Connection.
  const { createSolanaRpc, address } = await import("@solana/kit");
  const rpc = createSolanaRpc(rpcEndpoint);

  const kamino = new Kamino("mainnet-beta", rpc);
  const ownerAddr = address(owner);

  // Real kliquidity surface for listing LIVE strategies.
  const strategies = await kamino.getAllStrategiesWithFilters({
    strategyCreationStatus: "LIVE",
  });

  const results: LpPosition[] = [];

  const BATCH = 8;
  for (let i = 0; i < strategies.length; i += BATCH) {
    const batch = strategies.slice(i, i + BATCH);
    const settled = await Promise.allSettled(
      batch.map((s: { address: { toString(): string } }) =>
        fetchUserPositionForStrategy(kamino, ownerAddr, s.address.toString()),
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
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ownerAddr: any,
  strategyAddress: string,
): Promise<LpPosition | null> {
  const [strategy, sharesBal] = await Promise.all([
    kamino.getStrategyByAddress(strategyAddress),
    // Real kliquidity method: returns the user's kToken/share balance for a strategy.
    kamino.getUserSharesBalanceForStrategy(ownerAddr, strategyAddress).catch(() => null),
  ]);

  if (!strategy) return null;

  const shares = toBigInt(sharesBal);
  if (shares === 0n) return null;

  // strategy.position / currentPosition holds the active CLMM range (tick bounds).
  const cp = strategy.currentPosition ?? strategy.position ?? null;
  const tickLower: number = numField(cp?.tickLowerIndex ?? strategy.tickLowerIndex);
  const tickUpper: number = numField(cp?.tickUpperIndex ?? strategy.tickUpperIndex);

  // In range when the strategy's current price tick sits inside the range.
  const tickCurrent: number | null =
    typeof strategy.tickCurrentIndex === "number"
      ? strategy.tickCurrentIndex
      : typeof cp?.tickCurrentIndex === "number"
        ? cp.tickCurrentIndex
        : null;
  const inRange =
    tickCurrent != null && tickLower < tickUpper
      ? tickCurrent >= tickLower && tickCurrent < tickUpper
      : false;

  const totalShares = toBigInt(strategy.sharesIssued) || 1n;
  const stratAmtA = toBigInt(strategy.tokenAAmounts);
  const stratAmtB = toBigInt(strategy.tokenBAmounts);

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

// ---------------------------------------------------------------------------
// Helpers (kliquidity returns Decimal / BN / bigint / number across fields)
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toBigInt(v: any): bigint {
  if (v == null) return 0n;
  if (typeof v === "bigint") return v;
  if (typeof v === "number") return BigInt(Math.trunc(v));
  // Decimal.floor()/toFixed(0) or BN.toString() both yield an integer string.
  const s =
    typeof v.floor === "function"
      ? v.floor().toString()
      : typeof v.toFixed === "function"
        ? v.toFixed(0)
        : v.toString();
  try {
    return BigInt(s.split(".")[0]);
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
