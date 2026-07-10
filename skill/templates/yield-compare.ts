/**
 * yield-compare.ts - Cross-DEX fee-APR / TVL / volume comparison for a token pair.
 *
 * compareYields(pair): fetches on-chain or REST stats per venue (lazy SDK / HTTP),
 * normalizes to YieldRow, and returns rows ranked by netFeeApr descending.
 *
 * Data sources (all lazy / optional):
 *   Orca    - Whirlpool REST API  https://api.mainnet.orca.so/v1/whirlpool/list
 *   Raydium - REST API            https://api.raydium.io/v2/ammV3/ammPools
 *   Meteora - REST API            https://dlmm-api.meteora.ag/pair/all
 *   Kamino  - REST API            https://api.kamino.finance/strategies/list (LIVE strategies)
 *
 * No SDK calls at query time - REST only for speed and to avoid SDK weight in CI.
 * SDK adapters are used by adapters/*.ts for position reads, not here.
 */

export interface YieldPair {
  /** Token A mint address (base58). */
  mintA: string;
  /** Token B mint address (base58). */
  mintB: string;
  /** Max results per venue (default 5). */
  topN?: number;
}

export interface YieldRow {
  venue: "orca" | "raydium" | "meteora" | "kamino";
  /** Pool / pair / vault address. */
  pool: string;
  /** Fee tier in bps (e.g. 4 = 0.04%, 5 = 0.05%). */
  feeBps: number;
  /** 24-hour fee APR as a percentage (e.g. 12.5 = 12.5%). */
  feeApr24h: number;
  /** 7-day fee APR as a percentage. null if unavailable. */
  feeApr7d: number | null;
  /** Total value locked in USD. */
  tvlUsd: number;
  /** 24-hour volume in USD. */
  volume24hUsd: number;
  /** Rank (1 = best net fee APR). */
  rank: number;
}

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------

export async function compareYields(pair: YieldPair): Promise<YieldRow[]> {
  const topN = pair.topN ?? 5;
  const [orcaRows, raydiumRows, meteoraRows, kaminoRows] = await Promise.allSettled([
    fetchOrcaYields(pair, topN),
    fetchRaydiumYields(pair, topN),
    fetchMeteoraYields(pair, topN),
    fetchKaminoYields(pair, topN),
  ]);

  const rows: YieldRow[] = [
    ...settled(orcaRows),
    ...settled(raydiumRows),
    ...settled(meteoraRows),
    ...settled(kaminoRows),
  ];

  rows.sort((a, b) => b.feeApr24h - a.feeApr24h);
  rows.forEach((r, i) => (r.rank = i + 1));
  return rows;
}

function settled<T>(result: PromiseSettledResult<T[]>): T[] {
  if (result.status === "fulfilled") return result.value;
  console.warn("[yield-compare] venue fetch failed:", (result.reason as Error).message);
  return [];
}

// ---------------------------------------------------------------------------
// Orca
// ---------------------------------------------------------------------------

interface OrcaPool {
  address: string;
  tokenA: { mint: string };
  tokenB: { mint: string };
  feeRate: number; // bps * 100 (e.g. 3000 = 30bps... Orca returns in 1e-6 units)
  tvl: number;
  volume?: { day: number; week: number };
  feeApr?: { day: number; week: number };
}

async function fetchOrcaYields(pair: YieldPair, topN: number): Promise<YieldRow[]> {
  const res = await fetchJson<{ whirlpools: OrcaPool[] }>(
    "https://api.mainnet.orca.so/v1/whirlpool/list",
  );
  return res.whirlpools
    .filter((p) => matchesPair(p.tokenA.mint, p.tokenB.mint, pair))
    .slice(0, topN)
    .map((p): YieldRow => ({
      venue: "orca",
      pool: p.address,
      // Orca feeRate is in 1/1_000_000 units; convert to bps (*100/10000 = /100)
      feeBps: Math.round(p.feeRate / 100),
      feeApr24h: (p.feeApr?.day ?? 0) * 100,
      feeApr7d: p.feeApr?.week != null ? p.feeApr.week * 100 : null,
      tvlUsd: p.tvl,
      volume24hUsd: p.volume?.day ?? 0,
      rank: 0,
    }));
}

// ---------------------------------------------------------------------------
// Raydium
// ---------------------------------------------------------------------------

interface RaydiumPool {
  id: string;
  mintA: { address: string };
  mintB: { address: string };
  config: { tradeFeeRate: number }; // bps * 10000
  tvl: number;
  day: { volume: number; feeApr: number };
  week: { volume: number; feeApr: number };
}

async function fetchRaydiumYields(pair: YieldPair, topN: number): Promise<YieldRow[]> {
  const res = await fetchJson<{ data: { data: RaydiumPool[] } }>(
    "https://api.raydium.io/v2/ammV3/ammPools",
  );
  return (res.data?.data ?? [])
    .filter((p) => matchesPair(p.mintA.address, p.mintB.address, pair))
    .slice(0, topN)
    .map((p): YieldRow => ({
      venue: "raydium",
      pool: p.id,
      feeBps: Math.round(p.config.tradeFeeRate / 100),
      feeApr24h: (p.day.feeApr ?? 0) * 100,
      feeApr7d: p.week.feeApr != null ? p.week.feeApr * 100 : null,
      tvlUsd: p.tvl,
      volume24hUsd: p.day.volume,
      rank: 0,
    }));
}

// ---------------------------------------------------------------------------
// Meteora DLMM
// ---------------------------------------------------------------------------

interface MeteoraPool {
  address: string;
  mint_x: string;
  mint_y: string;
  bin_step: number; // analogous to fee tier
  base_fee_percentage: string; // e.g. "0.05"
  liquidity: string; // USD TVL as string
  volume: { min_30: number; hour_1: number; hour_12: number; hour_24: number };
  fees: { min_30: number; hour_1: number; hour_12: number; hour_24: number };
  fee_apr: number; // 24h annualised
}

async function fetchMeteoraYields(pair: YieldPair, topN: number): Promise<YieldRow[]> {
  const res = await fetchJson<MeteoraPool[]>(
    "https://dlmm-api.meteora.ag/pair/all",
  );
  return res
    .filter((p) => matchesPair(p.mint_x, p.mint_y, pair))
    .slice(0, topN)
    .map((p): YieldRow => ({
      venue: "meteora",
      pool: p.address,
      feeBps: Math.round(parseFloat(p.base_fee_percentage) * 100),
      feeApr24h: p.fee_apr ?? 0,
      feeApr7d: null,
      tvlUsd: parseFloat(p.liquidity),
      volume24hUsd: p.volume.hour_24,
      rank: 0,
    }));
}

// ---------------------------------------------------------------------------
// Kamino (LIVE strategies)
// ---------------------------------------------------------------------------

interface KaminoStrategy {
  address: string;
  tokenAMint: string;
  tokenBMint: string;
  feesApy24h: number; // already as percentage
  feesApy7d: number | null;
  tvl: number;
  volume24h: number | null;
  status: string;
}

async function fetchKaminoYields(pair: YieldPair, topN: number): Promise<YieldRow[]> {
  const res = await fetchJson<KaminoStrategy[]>(
    "https://api.kamino.finance/strategies/list?status=LIVE",
  );
  return res
    .filter((s) => matchesPair(s.tokenAMint, s.tokenBMint, pair))
    .slice(0, topN)
    .map((s): YieldRow => ({
      venue: "kamino",
      pool: s.address,
      feeBps: 0, // Kamino auto-compounds; no fixed fee tier exposed in this endpoint
      feeApr24h: s.feesApy24h ?? 0,
      feeApr7d: s.feesApy7d ?? null,
      tvlUsd: s.tvl,
      volume24hUsd: s.volume24h ?? 0,
      rank: 0,
    }));
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function matchesPair(a: string, b: string, pair: YieldPair): boolean {
  return (
    (a === pair.mintA && b === pair.mintB) ||
    (a === pair.mintB && b === pair.mintA)
  );
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
  return res.json() as Promise<T>;
}
