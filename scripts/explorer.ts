#!/usr/bin/env npx tsx
/**
 * Solana Explorer Integration for DeFi Positions
 * Generates explorer links, fetches on-chain data, decodes position accounts.
 */

import { Connection, PublicKey } from "@solana/web3.js";

const EXPLORER_BASE = "https://explorer.solana.com";
const HELIUS_API = process.env.HELIUS_API_KEY
  ? `https://api.helius.xyz/v0`
  : undefined;
const RPC_URL = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";

interface PositionInfo {
  mint: string;
  owner: string;
  protocol: "orca" | "raydium" | "unknown";
  poolAddress: string;
  tokenA: string;
  tokenB: string;
  liquidity: string;
  lowerTick: number;
  upperTick: number;
  explorerUrl: string;
  status: "in-range" | "out-of-range" | "closed";
  createdAt?: string;
}

interface ExplorerReport {
  wallet: string;
  cluster: string;
  generatedAt: string;
  positions: PositionInfo[];
  explorerUrl: string;
}

// Known program IDs
const PROGRAMS: Record<string, string> = {
  "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc": "Orca Whirlpool",
  "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK": "Raydium CLMM",
  "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8": "Raydium AMM",
};

function parseArgs(): { wallet?: string; position?: string; cluster: string } {
  const args = process.argv.slice(2);
  const result: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith("--") && i + 1 < args.length) {
      result[args[i].slice(2)] = args[++i];
    }
  }
  return {
    wallet: result.wallet,
    position: result.position,
    cluster: result.cluster || "mainnet-beta",
  };
}

function explorerLink(address: string, cluster = "mainnet-beta", type: "address" | "tx" = "address"): string {
  const suffix = cluster === "mainnet-beta" ? "" : `?cluster=${cluster}`;
  return `${EXPLORER_BASE}/${type}/${address}${suffix}`;
}

function identifyProtocol(programId: string): "orca" | "raydium" | "unknown" {
  const name = PROGRAMS[programId];
  if (name?.includes("Whirlpool")) return "orca";
  if (name?.includes("Raydium")) return "raydium";
  return "unknown";
}

async function fetchAccountInfo(connection: Connection, address: string) {
  try {
    const info = await connection.getAccountInfo(new PublicKey(address));
    return info;
  } catch {
    return null;
  }
}

async function fetchTokenAccountsByOwner(connection: Connection, owner: string) {
  const resp = await connection.getParsedTokenAccountsByOwner(
    new PublicKey(owner),
    { programId: new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA") }
  );
  return resp.value;
}

async function fetchPositionsByWallet(wallet: string): Promise<PositionInfo[]> {
  const connection = new Connection(RPC_URL, "confirmed");
  const tokenAccounts = await fetchTokenAccountsByOwner(connection, wallet);
  const positions: PositionInfo[] = [];

  for (const ta of tokenAccounts) {
    const parsed = ta.account.data.parsed?.info;
    if (!parsed?.tokenAmount?.amount || parsed.tokenAmount.amount !== "1") continue;

    const mint = parsed.mint;
    const accountInfo = await fetchAccountInfo(connection, mint);
    if (!accountInfo) continue;

    const programId = accountInfo.owner.toBase58();
    const protocol = identifyProtocol(programId);

    if (protocol === "unknown") continue;

    // Decode position data heuristically
    const data = accountInfo.data;
    let poolAddress = "";
    let tokenA = "";
    let tokenB = "";
    let liquidity = "0";
    let lowerTick = 0;
    let upperTick = 0;

    if (protocol === "orca" && data.length >= 200) {
      try {
        // Orca Whirlpool position: pool at offset 8, owner at 40
        poolAddress = new PublicKey(data.slice(8, 40)).toBase58();
        lowerTick = data.readInt32LE(113);
        upperTick = data.readInt32LE(117);
        liquidity = data.readBigUInt64LE(121).toString();
        const poolInfo = await fetchAccountInfo(connection, poolAddress);
        if (poolInfo && poolInfo.data.length >= 100) {
          tokenA = new PublicKey(poolInfo.data.slice(8, 40)).toBase58();
          tokenB = new PublicKey(poolInfo.data.slice(72, 104)).toBase58();
        }
      } catch { /* partial decode ok */ }
    } else if (protocol === "raydium" && data.length >= 200) {
      try {
        poolAddress = new PublicKey(data.slice(8, 40)).toBase58();
        lowerTick = data.readInt32LE(136);
        upperTick = data.readInt32LE(140);
        liquidity = data.readBigUInt64LE(144).toString();
        const poolInfo = await fetchAccountInfo(connection, poolAddress);
        if (poolInfo && poolInfo.data.length >= 100) {
          tokenA = new PublicKey(poolInfo.data.slice(8, 40)).toBase58();
          tokenB = new PublicKey(poolInfo.data.slice(72, 104)).toBase58();
        }
      } catch { /* partial decode ok */ }
    }

    // Determine status
    const status: PositionInfo["status"] = BigInt(liquidity) > 0n ? "in-range" : "out-of-range";

    positions.push({
      mint,
      owner: wallet,
      protocol,
      poolAddress,
      tokenA: tokenA || "Unknown",
      tokenB: tokenB || "Unknown",
      liquidity,
      lowerTick,
      upperTick,
      explorerUrl: explorerLink(mint),
      status,
    });
  }

  return positions;
}

async function fetchPositionByMint(mint: string): Promise<PositionInfo | null> {
  const connection = new Connection(RPC_URL, "confirmed");
  const accountInfo = await fetchAccountInfo(connection, mint);
  if (!accountInfo) return null;

  const programId = accountInfo.owner.toBase58();
  const protocol = identifyProtocol(programId);
  if (protocol === "unknown") return null;

  const data = accountInfo.data;
  let poolAddress = "", liquidity = "0", lowerTick = 0, upperTick = 0;
  let tokenA = "", tokenB = "";

  if (protocol === "orca" && data.length >= 200) {
    try {
      poolAddress = new PublicKey(data.slice(8, 40)).toBase58();
      const owner = new PublicKey(data.slice(40, 72)).toBase58();
      lowerTick = data.readInt32LE(113);
      upperTick = data.readInt32LE(117);
      liquidity = data.readBigUInt64LE(121).toString();
    } catch {}
  } else if (protocol === "raydium" && data.length >= 200) {
    try {
      poolAddress = new PublicKey(data.slice(8, 40)).toBase58();
      lowerTick = data.readInt32LE(136);
      upperTick = data.readInt32LE(140);
      liquidity = data.readBigUInt64LE(144).toString();
    } catch {}
  }

  return {
    mint,
    owner: new PublicKey(data.slice(40, 72)).toBase58(),
    protocol,
    poolAddress,
    tokenA, tokenB,
    liquidity,
    lowerTick,
    upperTick,
    explorerUrl: explorerLink(mint),
    status: BigInt(liquidity) > 0n ? "in-range" : "out-of-range",
  };
}

function generateMarkdown(report: ExplorerReport): string {
  const lines: string[] = [];
  lines.push(`# Solana Explorer Position Report`);
  lines.push(`**Wallet:** \`${report.wallet}\` ([Explorer](${explorerLink(report.wallet, report.cluster)}))`);
  lines.push(`**Cluster:** ${report.cluster} | **Generated:** ${report.generatedAt}`);
  lines.push(`**Total Positions:** ${report.positions.length}`);
  lines.push("");

  if (report.positions.length === 0) {
    lines.push("_No positions found._");
    return lines.join("\n");
  }

  lines.push(`## Positions\n`);
  lines.push(`| # | Protocol | Pool | Range | Liquidity | Status | Explorer |`);
  lines.push(`|---|----------|------|-------|-----------|--------|----------|`);

  report.positions.forEach((p, i) => {
    const statusEmoji = p.status === "in-range" ? "🟢" : p.status === "out-of-range" ? "🔴" : "⚪";
    const poolShort = `${p.tokenA.slice(0, 4)}…/${p.tokenB.slice(0, 4)}…`;
    lines.push(
      `| ${i + 1} | ${p.protocol} | ${poolShort} | [${p.lowerTick}, ${p.upperTick}] | ${p.liquidity} | ${statusEmoji} ${p.status} | [View](${p.explorerUrl}) |`
    );
  });

  lines.push(`\n## Quick Links\n`);
  report.positions.forEach((p, i) => {
    lines.push(`- **Position ${i + 1}:** [${p.mint.slice(0, 8)}…](${p.explorerUrl})`);
    if (p.poolAddress) lines.push(`  - Pool: [${p.poolAddress.slice(0, 8)}…](${explorerLink(p.poolAddress, report.cluster)})`);
  });

  return lines.join("\n");
}

async function main() {
  const opts = parseArgs();
  if (!opts.wallet && !opts.position) {
    console.error("Usage: npx tsx explorer.ts --wallet <addr> | --position <mint> [--cluster mainnet-beta]");
    process.exit(1);
  }

  let positions: PositionInfo[];
  let wallet = opts.wallet || "";

  if (opts.position) {
    const pos = await fetchPositionByMint(opts.position);
    positions = pos ? [pos] : [];
    wallet = pos?.owner || "unknown";
  } else {
    wallet = opts.wallet!;
    console.error(`Fetching positions for ${wallet}...`);
    positions = await fetchPositionsByWallet(wallet);
  }

  const report: ExplorerReport = {
    wallet,
    cluster: opts.cluster,
    generatedAt: new Date().toISOString(),
    positions,
    explorerUrl: explorerLink(wallet, opts.cluster),
  };

  const md = generateMarkdown(report);
  console.log(md);
}

main().catch((e) => {
  console.error("Error:", e.message);
  process.exit(1);
});
