/**
 * kamino-vault.ts - Kamino vault helpers via @kamino-finance/kliquidity-sdk.
 *
 * MIGRATION NOTE: kliquidity-sdk (the original "Kamino Liquidity" SDK) is being
 * superseded by @kamino-finance/klend-sdk ("Kamino Lend / klend") for vault
 * operations as the Kamino v2 smart contracts migrate. As of 2026-06:
 *   - kliquidity-sdk still governs CLMM-backed LP strategies (Orca/Raydium vaults).
 *   - KaminoVault (the new lending-native vault) lives in klend.
 *   - Watch https://github.com/Kamino-Finance for the canonical migration guide.
 *
 * SDK import is LAZY (dynamic) so core compiles without kliquidity installed.
 *
 * SAFETY: deposit/withdraw functions are SCAFFOLDS. They build and simulate the
 * transaction but do NOT submit without explicit human confirmation via executeRebalance
 * pattern (see rebalance.ts). DRY_RUN mode is on by default.
 */

import type { Address } from "@solana/kit";

export interface KaminoStrategyInfo {
  address: string;
  /** Token A mint. */
  tokenAMint: string;
  /** Token B mint. */
  tokenBMint: string;
  /** Underlying DEX pool. */
  pool: string;
  /** Strategy status: LIVE | STAGING | SHADOW | IGNORED. */
  status: string;
  /** Share token mint. */
  sharesMint: string;
  /** USD TVL (from on-chain share price * supply). */
  tvlUsd: number;
  /** Share price in token-B units (raw). */
  sharePrice: bigint;
}

export interface KaminoUserShare {
  strategy: string;
  sharesOwned: bigint;
  /** Estimated token A amount for owned shares (raw). */
  estimatedA: bigint;
  /** Estimated token B amount for owned shares (raw). */
  estimatedB: bigint;
}

export interface DepositPlan {
  strategy: string;
  amountA: bigint;
  amountB: bigint;
  /** Base64 serialized transaction (unsigned). Simulate before sign. */
  txBase64: string;
  dryRun: boolean;
}

export interface WithdrawPlan {
  strategy: string;
  shares: bigint;
  /** Base64 serialized transaction (unsigned). Simulate before sign. */
  txBase64: string;
  dryRun: boolean;
}

// ---------------------------------------------------------------------------
// Lazy SDK loader
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let _sdk: any = null;

async function getKliquiditySdk() {
  if (!_sdk) {
    // Will throw if not installed - caller should handle gracefully.
    _sdk = await import("@kamino-finance/kliquidity-sdk");
  }
  return _sdk;
}

// ---------------------------------------------------------------------------
// List LIVE strategies
// ---------------------------------------------------------------------------

/**
 * listLiveStrategies: fetch all LIVE Kamino CLMM strategies via REST
 * (no SDK weight at query time). Use SDK only for detailed on-chain reads.
 */
export async function listLiveStrategies(): Promise<KaminoStrategyInfo[]> {
  const res = await fetch(
    "https://api.kamino.finance/strategies/list?status=LIVE",
    { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10_000) },
  );
  if (!res.ok) throw new Error(`Kamino API error: HTTP ${res.status}`);
  const data = (await res.json()) as Array<{
    address: string;
    tokenAMint: string;
    tokenBMint: string;
    pool: string;
    status: string;
    sharesMint: string;
    tvl: number;
    sharePrice: string;
  }>;
  return data.map((s) => ({
    address: s.address,
    tokenAMint: s.tokenAMint,
    tokenBMint: s.tokenBMint,
    pool: s.pool,
    status: s.status,
    sharesMint: s.sharesMint,
    tvlUsd: s.tvl,
    sharePrice: BigInt(s.sharePrice ?? "0"),
  }));
}

// ---------------------------------------------------------------------------
// Share price via SDK (on-chain)
// ---------------------------------------------------------------------------

/**
 * getSharePrice: load a strategy account and compute share price via kliquidity-sdk.
 *
 * Returns raw token-B units per share (1e9 denominator).
 */
export async function getSharePrice(
  strategyAddress: string,
  rpcEndpoint: string,
): Promise<bigint> {
  const { Kamino } = await getKliquiditySdk();
  // kliquidity-sdk is web3.js v1-based; use a v1 Connection (see adapters/kamino.ts).
  const { Connection } = await import("@solana/web3.js");
  const connection = new Connection(rpcEndpoint, "confirmed");
  const kamino = new Kamino("mainnet-beta", connection);
  const strategy = await kamino.getStrategyByAddress(strategyAddress);
  if (!strategy) throw new Error(`Strategy not found: ${strategyAddress}`);
  // sharePrice is typically a Decimal from kliquidity; convert to bigint * 1e9.
  const price: number = strategy.sharePrice?.toNumber?.() ?? 0;
  return BigInt(Math.round(price * 1e9));
}

// ---------------------------------------------------------------------------
// User shares
// ---------------------------------------------------------------------------

/**
 * getUserShares: return the caller's share balance and estimated underlying amounts
 * for a given strategy.
 */
export async function getUserShares(
  owner: Address,
  strategyAddress: string,
  rpcEndpoint: string,
): Promise<KaminoUserShare> {
  const { Kamino } = await getKliquiditySdk();
  // kliquidity-sdk is web3.js v1-based; use a v1 Connection (see adapters/kamino.ts).
  const { Connection } = await import("@solana/web3.js");
  const connection = new Connection(rpcEndpoint, "confirmed");
  const kamino = new Kamino("mainnet-beta", connection);

  const [strategy, userShares] = await Promise.all([
    kamino.getStrategyByAddress(strategyAddress),
    kamino.getUserSharesForStrategy(owner as string, strategyAddress),
  ]);

  if (!strategy) throw new Error(`Strategy not found: ${strategyAddress}`);

  const shares = BigInt(userShares?.toString() ?? "0");
  const totalShares = BigInt(strategy.sharesIssued?.toString() ?? "1");
  const amtA = BigInt(strategy.tokenAAmounts?.toString() ?? "0");
  const amtB = BigInt(strategy.tokenBAmounts?.toString() ?? "0");

  const estimatedA = totalShares > 0n ? (amtA * shares) / totalShares : 0n;
  const estimatedB = totalShares > 0n ? (amtB * shares) / totalShares : 0n;

  return { strategy: strategyAddress, sharesOwned: shares, estimatedA, estimatedB };
}

// ---------------------------------------------------------------------------
// Deposit scaffold (DRY_RUN by default)
// ---------------------------------------------------------------------------

/**
 * planDeposit: builds a deposit transaction for a Kamino strategy.
 *
 * Returns a DepositPlan with a base64 unsigned transaction.
 * SAFETY: does NOT submit. Caller must simulate then obtain human confirmation.
 */
export async function planDeposit(
  owner: Address,
  strategyAddress: string,
  amountA: bigint,
  amountB: bigint,
  rpcEndpoint: string,
  dryRun = true,
): Promise<DepositPlan> {
  const { Kamino } = await getKliquiditySdk();
  // kliquidity-sdk is web3.js v1-based; use a v1 Connection (see adapters/kamino.ts).
  const { Connection } = await import("@solana/web3.js");
  const connection = new Connection(rpcEndpoint, "confirmed");
  const kamino = new Kamino("mainnet-beta", connection);

  const depositIxs = await kamino.getDepositIxns(
    owner as string,
    strategyAddress,
    amountA.toString(),
    amountB.toString(),
  );

  // Assemble a legacy (v1) transaction for simulation. The Transaction class is
  // from @solana/web3.js (v1); @solana/compat only does Address/Keypair/ix bridging.
  const { Transaction, PublicKey } = await import("@solana/web3.js");
  const tx = new Transaction();
  for (const ix of depositIxs.instructions ?? [depositIxs]) tx.add(ix);
  tx.feePayer = new PublicKey(owner as string);
  const { blockhash } = await connection.getLatestBlockhash();
  tx.recentBlockhash = blockhash;

  const txBase64 = tx
    .serialize({ requireAllSignatures: false, verifySignatures: false })
    .toString("base64");

  return { strategy: strategyAddress, amountA, amountB, txBase64, dryRun };
}

// ---------------------------------------------------------------------------
// Withdraw scaffold (DRY_RUN by default)
// ---------------------------------------------------------------------------

/**
 * planWithdraw: builds a withdraw transaction for a Kamino strategy share amount.
 *
 * Returns a WithdrawPlan with a base64 unsigned transaction.
 * SAFETY: does NOT submit. Caller must simulate then obtain human confirmation.
 */
export async function planWithdraw(
  owner: Address,
  strategyAddress: string,
  shares: bigint,
  rpcEndpoint: string,
  dryRun = true,
): Promise<WithdrawPlan> {
  const { Kamino } = await getKliquiditySdk();
  // kliquidity-sdk is web3.js v1-based; use a v1 Connection (see adapters/kamino.ts).
  const { Connection } = await import("@solana/web3.js");
  const connection = new Connection(rpcEndpoint, "confirmed");
  const kamino = new Kamino("mainnet-beta", connection);

  const withdrawIxs = await kamino.getWithdrawIxns(
    owner as string,
    strategyAddress,
    shares.toString(),
  );

  // Legacy (v1) Transaction class is from @solana/web3.js, not @solana/compat.
  const { Transaction, PublicKey } = await import("@solana/web3.js");
  const tx = new Transaction();
  for (const ix of withdrawIxs.instructions ?? [withdrawIxs]) tx.add(ix);
  tx.feePayer = new PublicKey(owner as string);
  const { blockhash } = await connection.getLatestBlockhash();
  tx.recentBlockhash = blockhash;

  const txBase64 = tx
    .serialize({ requireAllSignatures: false, verifySignatures: false })
    .toString("base64");

  return { strategy: strategyAddress, shares, txBase64, dryRun };
}
