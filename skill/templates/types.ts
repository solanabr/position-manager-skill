/**
 * Shared CLMM/LP types for the command center.
 *
 * LpPosition is the canonical cross-venue position shape. Every adapter
 * (orca / raydium / meteora / kamino) returns LpPosition[]; watcher.ts,
 * il-backtest.ts and rebalance.ts all consume it. Keep this stable: it is
 * the EXPORTED-SYMBOL CONTRACT for the skill.
 *
 * Amounts and fees are bigint (raw base units, no decimal scaling) so we
 * never lose precision across SDK boundaries. Tick bounds are CLMM tick
 * indices (Orca / Raydium); for bin-based venues (Meteora DLMM) adapters
 * map bin id -> equivalent tick index so inRange logic is uniform.
 */

/** A normalized concentrated-liquidity position across any supported venue. */
export interface LpPosition {
  /** Venue id: "orca" | "raydium" | "meteora" | "kamino". */
  venue: string;
  /** Pool / whirlpool / lb-pair / vault address (base58). */
  pool: string;
  /** Lower tick index of the position range. */
  tickLower: number;
  /** Upper tick index of the position range. */
  tickUpper: number;
  /** True when pool's current tick is within [tickLower, tickUpper). */
  inRange: boolean;
  /** Total unclaimed fees expressed in token-B raw units (adapter normalizes). */
  unclaimedFees: bigint;
  /** Position token amounts in raw base units. a = token A, b = token B. */
  amounts: { a: bigint; b: bigint };
}

/** Supported venue identifiers. Adapters set LpPosition.venue to one of these. */
export type Venue = "orca" | "raydium" | "meteora" | "kamino";

/** Signature every adapter implements: import { LpPosition } from "../types". */
export type FetchPositions = (owner: string) => Promise<LpPosition[]>;
