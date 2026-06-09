#!/usr/bin/env tsx
/**
 * Position History Tracker
 * Takes snapshots, calculates returns, detects significant changes.
 */

import { parseArgs } from "node:util";
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { resolve, join } from "node:path";

// --- Types ---
interface PositionSnapshot {
  protocol: string;
  type: string;
  address: string;
  value: number;
  tokens: string[];
}

interface Snapshot {
  timestamp: string;
  wallet: string;
  totalValue: number;
  solPrice: number;
  positions: PositionSnapshot[];
}

interface Change {
  type: "new_position" | "closed_position" | "big_pnl_move";
  description: string;
  timestamp: string;
}

// --- CLI ---
const HELP = `
Position History Tracker

Usage:
  npx tsx history.ts --wallet <addr> --snapshot [--dir <path>]
  npx tsx history.ts --wallet <addr> --report [--dir <path>] [--last <n>]

Commands:
  --snapshot           Take a snapshot of current positions
  --report             Generate a change report from history

Options:
  --wallet <addr>      Solana wallet address
  --dir <path>         Directory for snapshot files (default: ./snapshots)
  --last <n>           Number of recent snapshots to analyze (default: 30)
  --help               Show this help message

Examples:
  npx tsx history.ts --wallet Abc123... --snapshot
  npx tsx history.ts --wallet Abc123... --report --last 10
`;

function parseCli() {
  const { values } = parseArgs({
    options: {
      wallet: { type: "string" },
      snapshot: { type: "boolean", default: false },
      report: { type: "boolean", default: false },
      dir: { type: "string", default: "./snapshots" },
      last: { type: "string", default: "30" },
      help: { type: "boolean", short: "h" },
    },
  });

  if (values.help) {
    console.log(HELP);
    process.exit(0);
  }

  if (!values.wallet) {
    console.error("Error: --wallet is required.\n");
    console.log(HELP);
    process.exit(1);
  }

  if (!values.snapshot && !values.report) {
    console.error("Error: specify --snapshot or --report.\n");
    console.log(HELP);
    process.exit(1);
  }

  return {
    wallet: values.wallet!,
    snapshot: values.snapshot!,
    report: values.report!,
    dir: resolve(values.dir!),
    last: parseInt(values.last as string),
  };
}

// --- Helpers ---
function getSnapshotDir(dir: string, wallet: string): string {
  const snapDir = join(dir, wallet.slice(0, 8));
  if (!existsSync(snapDir)) mkdirSync(snapDir, { recursive: true });
  return snapDir;
}

async function getSolPrice(): Promise<number> {
  try {
    const res = await fetch("https://api.jup.ag/price/v2?ids=SOL", {
      signal: AbortSignal.timeout(10000),
    });
    const data = await res.json() as any;
    return data?.data?.SOL?.price ?? 0;
  } catch {
    return 0;
  }
}

async function fetchCurrentPositions(wallet: string): Promise<PositionSnapshot[]> {
  // In production, query on-chain data via RPC + protocol APIs
  // Returns expected structure
  return [];
}

function loadSnapshots(dir: string, limit: number): Snapshot[] {
  if (!existsSync(dir)) return [];

  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .slice(-limit);

  return files.map((f) => {
    try {
      return JSON.parse(readFileSync(join(dir, f), "utf-8")) as Snapshot;
    } catch {
      return null;
    }
  }).filter(Boolean) as Snapshot[];
}

// --- Snapshot ---
async function takeSnapshot(wallet: string, dir: string): Promise<void> {
  const snapDir = getSnapshotDir(dir, wallet);
  console.log(`Taking snapshot for ${wallet}...`);

  const solPrice = await getSolPrice();
  console.log(`SOL price: $${solPrice.toFixed(2)}`);

  const positions = await fetchCurrentPositions(wallet);
  const totalValue = positions.reduce((sum, p) => sum + p.value, 0);

  const snapshot: Snapshot = {
    timestamp: new Date().toISOString(),
    wallet,
    totalValue,
    solPrice,
    positions,
  };

  const filename = `snapshot-${snapshot.timestamp.replace(/[:.]/g, "-")}.json`;
  const filepath = join(snapDir, filename);
  writeFileSync(filepath, JSON.stringify(snapshot, null, 2), "utf-8");

  console.log(`✅ Snapshot saved: ${filepath}`);
  console.log(`   Positions: ${positions.length}`);
  console.log(`   Total value: $${totalValue.toFixed(2)}`);
}

// --- Report ---
function detectChanges(snapshots: Snapshot[]): Change[] {
  const changes: Change[] = [];

  for (let i = 1; i < snapshots.length; i++) {
    const prev = snapshots[i - 1];
    const curr = snapshots[i];

    const prevAddrs = new Set(prev.positions.map((p) => p.address));
    const currAddrs = new Set(curr.positions.map((p) => p.address));

    // New positions
    for (const addr of currAddrs) {
      if (!prevAddrs.has(addr)) {
        const pos = curr.positions.find((p) => p.address === addr)!;
        changes.push({
          type: "new_position",
          description: `New ${pos.type} position on ${pos.protocol}: $${pos.value.toFixed(2)}`,
          timestamp: curr.timestamp,
        });
      }
    }

    // Closed positions
    for (const addr of prevAddrs) {
      if (!currAddrs.has(addr)) {
        const pos = prev.positions.find((p) => p.address === addr)!;
        changes.push({
          type: "closed_position",
          description: `Closed ${pos.type} position on ${pos.protocol} (was $${pos.value.toFixed(2)})`,
          timestamp: curr.timestamp,
        });
      }
    }

    // Big P&L moves (>10% change in total value)
    if (prev.totalValue > 0) {
      const changePercent = ((curr.totalValue - prev.totalValue) / prev.totalValue) * 100;
      if (Math.abs(changePercent) > 10) {
        const sign = changePercent >= 0 ? "+" : "";
        changes.push({
          type: "big_pnl_move",
          description: `Portfolio ${sign}${changePercent.toFixed(2)}%: $${prev.totalValue.toFixed(2)} → $${curr.totalValue.toFixed(2)}`,
          timestamp: curr.timestamp,
        });
      }
    }
  }

  return changes;
}

function calculateTimeWeightedReturn(snapshots: Snapshot[]): number {
  if (snapshots.length < 2) return 0;

  let cumulativeReturn = 1;
  for (let i = 1; i < snapshots.length; i++) {
    if (snapshots[i - 1].totalValue > 0) {
      const periodReturn = snapshots[i].totalValue / snapshots[i - 1].totalValue;
      cumulativeReturn *= periodReturn;
    }
  }

  return (cumulativeReturn - 1) * 100;
}

async function generateReport(wallet: string, dir: string, last: number): Promise<void> {
  const snapDir = getSnapshotDir(dir, wallet);
  const snapshots = loadSnapshots(snapDir, last);

  if (snapshots.length === 0) {
    console.log("No snapshots found. Run with --snapshot first.");
    return;
  }

  console.log(`\n📊 Position History Report`);
  console.log(`   Wallet: ${wallet}`);
  console.log(`   Snapshots analyzed: ${snapshots.length}`);
  console.log(`   Period: ${snapshots[0].timestamp.slice(0, 10)} → ${snapshots[snapshots.length - 1].timestamp.slice(0, 10)}`);

  // Time-weighted return
  const twr = calculateTimeWeightedReturn(snapshots);
  const sign = twr >= 0 ? "+" : "";
  console.log(`\n📈 Time-Weighted Return: ${sign}${twr.toFixed(2)}%`);

  // Value progression
  const first = snapshots[0].totalValue;
  const lastVal = snapshots[snapshots.length - 1].totalValue;
  console.log(`   Start value: $${first.toFixed(2)}`);
  console.log(`   End value:   $${lastVal.toFixed(2)}`);
  console.log(`   Change:      $${(lastVal - first).toFixed(2)}`);

  // Changes
  const changes = detectChanges(snapshots);
  if (changes.length > 0) {
    console.log(`\n🔔 Significant Changes (${changes.length}):`);
    for (const c of changes) {
      const icon = c.type === "new_position" ? "🆕" : c.type === "closed_position" ? "❌" : "📊";
      console.log(`   ${icon} [${c.timestamp.slice(0, 10)}] ${c.description}`);
    }
  } else {
    console.log(`\n✅ No significant changes detected.`);
  }

  // SOL price history
  console.log(`\n💰 SOL Price History:`);
  for (const s of snapshots.slice(-5)) {
    console.log(`   ${s.timestamp.slice(0, 10)}: $${s.solPrice.toFixed(2)}`);
  }
}

// --- Entry ---
async function main() {
  const config = parseCli();

  if (config.snapshot) {
    await takeSnapshot(config.wallet, config.dir);
  }

  if (config.report) {
    await generateReport(config.wallet, config.dir, config.last);
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
