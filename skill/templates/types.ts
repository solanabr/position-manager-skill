/**
 * Shared CLMM/LP types for the command center.
 *
 * LpPosition is the canonical cross-venue position shape. Every adapter
 * (orca / raydium / meteora / kamino) returns LpPosition[]; watcher.ts,
 * il-backtest.ts and rebalance.ts all consume it. Keep this stable: it is
 * the EXPORTED-SYMBOL CONTRACT for the skill.
 *
 * Amounts and fees are bigint (raw base units, no decimal scaling) so we
 * never lose precision across SDK boundaries.
 *
 * tickLower / tickUpper meaning is PER VENUE:
 *   - Orca / Raydium : CLMM tick indices (half-open range [tickLower, tickUpper)).
 *   - Meteora DLMM   : RAW bin ids (inclusive range [tickLower, tickUpper]).
 *   - Kamino         : the underlying strategy's CLMM tick range.
 * These are NOT comparable ACROSS venues (a Meteora bin id is not an Orca tick);
 * use the per-position `inRange` flag for range checks, and only compare ticks
 * within the same venue. Watcher/decoders pick the right half-open vs inclusive
 * rule from `venue`.
 *
 * unclaimedFees is normalized to TOKEN-B raw units ONLY. We do NOT sum
 * feeA + feeB: they are different tokens and summing raw units is dimensionally
 * wrong. If you need the token-A side, read it from the venue position directly.
 */

/** A normalized concentrated-liquidity position across any supported venue. */
export interface LpPosition {
  /** Venue id: "orca" | "raydium" | "meteora" | "kamino". */
  venue: string;
  /** Pool / whirlpool / lb-pair / vault address (base58). */
  pool: string;
  /** Lower bound: CLMM tick (orca/raydium/kamino) or raw bin id (meteora). */
  tickLower: number;
  /** Upper bound: CLMM tick (orca/raydium/kamino) or raw bin id (meteora). */
  tickUpper: number;
  /**
   * True when the pool's current tick / active bin is in the position's range.
   * Half-open [tickLower, tickUpper) for CLMM; inclusive for Meteora bins.
   */
  inRange: boolean;
  /** Unclaimed fees in token-B raw units ONLY (never a sum of A+B). */
  unclaimedFees: bigint;
  /** Position token amounts in raw base units. a = token A, b = token B. */
  amounts: { a: bigint; b: bigint };
}

/** Supported venue identifiers. Adapters set LpPosition.venue to one of these. */
export type Venue = "orca" | "raydium" | "meteora" | "kamino";

/** Signature every adapter implements: import { LpPosition } from "../types". */
export type FetchPositions = (owner: string) => Promise<LpPosition[]>;
