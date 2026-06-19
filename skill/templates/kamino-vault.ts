/**
 * kamino-vault.ts - Kamino vault helpers via @kamino-finance/kliquidity-sdk.
 *
 * TRANSPORT: kliquidity-sdk v13 is @solana/kit-NATIVE. Construct the client with
 * a Kit rpc (`createSolanaRpc(...)`), NOT a web3.js v1 Connection. (v12 and
 * earlier took a Connection; v13 took the Kit rpc.)
 *
 * MIGRATION NOTE: the lending-native KaminoVault class lives in the separate
 * @kamino-finance/klend-sdk; getUserShares / withdrawShares semantics differ
 * there. kliquidity-sdk remains the entry for CLMM liquidity strategies as of
 * 2026-06. Keep imports behind the lazy loader so the swap is one line.
 *
 * SDK import is LAZY (dynamic) so core compiles without kliquidity installed.
 *
 * SAFETY: deposit/withdraw functions are SCAFFOLDS. They build the instructions
 * and serialize an UNSIGNED tx for simulation, but do NOT submit without explicit
 * human confirmation via the executeRebalance pattern (see rebalance.ts).
 * DRY_RUN mode is on by default.
 *
 * Last-verified 2026-06 against @kamino-finance/kliquidity-sdk 13.0.0.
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

// Construct a Kit-native Kamino client. v13 takes a Kit rpc, not a Connection.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function makeKamino(rpcEndpoint: string): Promise<any> {
  const { Kamino } = await getKliquiditySdk();
  const { createSolanaRpc } = await import("@solana/kit");
  const rpc = createSolanaRpc(rpcEndpoint);
  return new Kamino("mainnet-beta", rpc);
}

// ---------------------------------------------------------------------------
// List LIVE strategies
// ---------------------------------------------------------------------------

/**
 * listLiveStrategies: fetch all LIVE Kamino CLMM strategies via REST
 * (no SDK weight at query time). Use SDK only for detailed on-chain reads.
 *
 * For the on-chain equivalent use the SDK:
 *   kamino.getAllStrategiesWithFilters({ strategyCreationStatus: "LIVE" })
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
 * getSharePrice: compute strategy share price via kliquidity-sdk.
 * Returns raw token-B units per share (1e9 denominator).
 */
export async function getSharePrice(
  strategyAddress: string,
  rpcEndpoint: string,
): Promise<bigint> {
  const kamino = await makeKamino(rpcEndpoint);
  // getStrategySharePrice returns USD value per share (Decimal) in v13.
  const price = await kamino.getStrategySharePrice(strategyAddress);
  const num: number = price?.toNumber?.() ?? Number(price ?? 0);
  return BigInt(Math.round(num * 1e9));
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
  const kamino = await makeKamino(rpcEndpoint);

  const [strategy, sharesBal] = await Promise.all([
    kamino.getStrategyByAddress(strategyAddress),
    // Real kliquidity method (NOT getUserSharesForStrategy).
    kamino.getUserSharesBalanceForStrategy(owner, strategyAddress),
  ]);

  if (!strategy) throw new Error(`Strategy not found: ${strategyAddress}`);

  const shares = toBigInt(sharesBal);
  const totalShares = toBigInt(strategy.sharesIssued) || 1n;
  const amtA = toBigInt(strategy.tokenAAmounts);
  const amtB = toBigInt(strategy.tokenBAmounts);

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
  const kamino = await makeKamino(rpcEndpoint);
  // v13 deposit(strategy, amountA, amountB, owner) -> instruction(s).
  const ixResult = await kamino.deposit(
    strategyAddress,
    amountA.toString(),
    amountB.toString(),
    owner,
  );

  const txBase64 = await serializeUnsigned(kamino, owner, ixResult, rpcEndpoint);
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
  const kamino = await makeKamino(rpcEndpoint);
  // v13 withdrawShares(strategy, sharesAmount, owner) -> instruction(s).
  const ixResult = await kamino.withdrawShares(
    strategyAddress,
    shares.toString(),
    owner,
  );

  const txBase64 = await serializeUnsigned(kamino, owner, ixResult, rpcEndpoint);
  return { strategy: strategyAddress, shares, txBase64, dryRun };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * serializeUnsigned: assemble the SDK-returned instruction(s) into an UNSIGNED
 * Kit transaction message and serialize to base64 for simulation.
 *
 * Tx assembly / priority fees / signing are delegated to ../solana-dev; this is
 * only enough to produce a simulate-able payload. Exact ix-result shape varies
 * across v13 minors (some return { instructions }, some a bare instruction list),
 * so we normalize defensively.
 */
async function serializeUnsigned(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  _kamino: any,
  owner: Address,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ixResult: any,
  rpcEndpoint: string,
): Promise<string> {
  const kit = await import("@solana/kit");
  const {
    pipe,
    createSolanaRpc,
    createTransactionMessage,
    setTransactionMessageFeePayer,
    setTransactionMessageLifetimeUsingBlockhash,
    appendTransactionMessageInstructions,
    compileTransaction,
    getBase64EncodedWireTransaction,
  } = kit;

  const instructions = Array.isArray(ixResult)
    ? ixResult
    : (ixResult?.instructions ?? ixResult?.ixns ?? [ixResult]);

  const rpc = createSolanaRpc(rpcEndpoint);
  const { value: latest } = await rpc.getLatestBlockhash().send();

  // pipe() threads the accumulating message type through each builder so the
  // fee-payer / lifetime / instruction tags survive to compileTransaction (a
  // `let msg = ...; msg = ...` reassignment widens the type and fails strict tsc).
  const compiled = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(owner, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(latest, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
    (m) => compileTransaction(m),
  );
  return getBase64EncodedWireTransaction(compiled);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toBigInt(v: any): bigint {
  if (v == null) return 0n;
  if (typeof v === "bigint") return v;
  if (typeof v === "number") return BigInt(Math.trunc(v));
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
