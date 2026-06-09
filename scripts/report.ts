#!/usr/bin/env npx tsx
/**
 * Portfolio Report Generator
 * Generates comprehensive PDF-ready markdown and HTML reports for DeFi positions.
 */

import { Connection, PublicKey } from "@solana/web3.js";

const RPC_URL = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
const EXPLORER_BASE = "https://explorer.solana.com";

// ── Types ──────────────────────────────────────────────────────────────────────

interface Position {
  mint: string;
  protocol: string;
  poolAddress: string;
  tokenA: string;
  tokenB: string;
  amountA: number;
  amountB: number;
  liquidity: string;
  lowerTick: number;
  upperTick: number;
  status: "in-range" | "out-of-range" | "closed";
  valueUsd: number;
  costBasisUsd: number;
  feesEarnedUsd: number;
  impermanentLossPct: number;
}

interface RiskAssessment {
  overallScore: number; // 0-100
  ilRisk: "low" | "medium" | "high";
  concentrationRisk: "low" | "medium" | "high";
  protocolRisk: "low" | "medium" | "high";
  alerts: string[];
}

interface PortfolioReport {
  wallet: string;
  generatedAt: string;
  totalValueUsd: number;
  totalCostBasisUsd: number;
  totalUnrealizedPnl: number;
  totalRealizedPnl: number;
  totalFeesEarned: number;
  positions: Position[];
  risk: RiskAssessment;
  protocolExposure: Record<string, number>;
  recommendations: string[];
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function parseArgs(): { wallet?: string; format: string } {
  const args = process.argv.slice(2);
  const result: Record<string, string> = { format: "md" };
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith("--") && i + 1 < args.length) {
      result[args[i].slice(2)] = args[++i];
    }
  }
  return { wallet: result.wallet, format: result.format };
}

function usd(v: number): string {
  return `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function pct(v: number): string {
  return `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
}

function asciiChart(values: number[], width = 50, height = 10): string {
  if (values.length === 0) return "  (no data)";
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const rows: string[] = [];

  for (let row = height; row >= 0; row--) {
    const threshold = min + (range * row) / height;
    const label = usd(threshold).padStart(10);
    let line = `${label} │`;
    for (const v of values) {
      line += v >= threshold ? "█" : " ";
    }
    rows.push(line);
  }
  rows.push(" ".repeat(10) + "└" + "─".repeat(values.length));
  return rows.join("\n");
}

// ── Data fetching (stub — replace with real API calls) ─────────────────────────

async function fetchPortfolioData(wallet: string): Promise<PortfolioReport> {
  const connection = new Connection(RPC_URL, "confirmed");

  // Fetch token accounts to discover positions
  const tokenAccounts = await connection.getParsedTokenAccountsByOwner(
    new PublicKey(wallet),
    { programId: new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA") }
  );

  const positions: Position[] = [];
  let totalValue = 0, totalCost = 0, totalFees = 0;

  for (const ta of tokenAccounts.value) {
    const parsed = ta.account.data.parsed?.info;
    if (!parsed?.tokenAmount?.amount || parsed.tokenAmount.amount !== "1") continue;

    const mint = parsed.mint;
    const accountInfo = await connection.getAccountInfo(new PublicKey(mint));
    if (!accountInfo) continue;

    const programId = accountInfo.owner.toBase58();
    const isOrca = programId === "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc";
    const isRaydium = programId === "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK";

    if (!isOrca && !isRaydium) continue;

    const data = accountInfo.data;
    let lowerTick = 0, upperTick = 0, liquidity = "0", poolAddress = "";

    try {
      poolAddress = new PublicKey(data.slice(8, 40)).toBase58();
      if (isOrca) {
        lowerTick = data.readInt32LE(113);
        upperTick = data.readInt32LE(117);
        liquidity = data.readBigUInt64LE(121).toString();
      } else {
        lowerTick = data.readInt32LE(136);
        upperTick = data.readInt32LE(140);
        liquidity = data.readBigUInt64LE(144).toString();
      }
    } catch {}

    const value = 0; // Would be computed from price feeds
    const costBasis = 0;
    const fees = 0;

    totalValue += value;
    totalCost += costBasis;
    totalFees += fees;

    positions.push({
      mint,
      protocol: isOrca ? "Orca Whirlpool" : "Raydium CLMM",
      poolAddress,
      tokenA: "—",
      tokenB: "—",
      amountA: 0,
      amountB: 0,
      liquidity,
      lowerTick,
      upperTick,
      status: BigInt(liquidity) > 0n ? "in-range" : "out-of-range",
      valueUsd: value,
      costBasisUsd: costBasis,
      feesEarnedUsd: fees,
      impermanentLossPct: 0,
    });
  }

  const protocolExposure: Record<string, number> = {};
  for (const p of positions) {
    protocolExposure[p.protocol] = (protocolExposure[p.protocol] || 0) + p.valueUsd;
  }

  const risk: RiskAssessment = {
    overallScore: positions.length > 0 ? 45 : 0,
    ilRisk: positions.some((p) => Math.abs(p.impermanentLossPct) > 5) ? "high" : "low",
    concentrationRisk: positions.length < 3 ? "high" : "low",
    protocolRisk: Object.keys(protocolExposure).length < 2 ? "medium" : "low",
    alerts: [],
  };

  if (positions.length === 0) risk.alerts.push("No active positions found.");
  if (positions.filter((p) => p.status === "out-of-range").length > 0)
    risk.alerts.push(`${positions.filter((p) => p.status === "out-of-range").length} position(s) out of range.`);

  const recommendations: string[] = [];
  if (positions.filter((p) => p.status === "out-of-range").length > 0)
    recommendations.push("Consider rebalancing out-of-range positions to capture fees.");
  if (positions.length < 3)
    recommendations.push("Diversify across more positions to reduce concentration risk.");
  if (Object.keys(protocolExposure).length < 2)
    recommendations.push("Spread exposure across multiple protocols.");
  if (recommendations.length === 0) recommendations.push("Portfolio is well-diversified. No action needed.");

  return {
    wallet,
    generatedAt: new Date().toISOString(),
    totalValueUsd: totalValue,
    totalCostBasisUsd: totalCost,
    totalUnrealizedPnl: totalValue - totalCost,
    totalRealizedPnl: 0,
    totalFeesEarned: totalFees,
    positions,
    risk,
    protocolExposure,
    recommendations,
  };
}

// ── Report generators ──────────────────────────────────────────────────────────

function generateMarkdown(r: PortfolioReport): string {
  const L: string[] = [];
  const bar = "─".repeat(60);

  L.push(`# DeFi Portfolio Report`);
  L.push(`**Wallet:** \`${r.wallet}\` | **Generated:** ${r.generatedAt}\n`);
  L.push(`---\n`);

  // Executive summary
  L.push(`## Executive Summary\n`);
  L.push(`This portfolio holds ${r.positions.length} active position(s) across ${Object.keys(r.protocolExposure).length} protocol(s), ` +
    `with a total estimated value of ${usd(r.totalValueUsd)}. ` +
    `Cumulative fees earned stand at ${usd(r.totalFeesEarned)}, and the unrealized P&L is ${usd(r.totalUnrealizedPnl)}. ` +
    `The overall risk score is ${r.risk.overallScore}/100 (${r.risk.overallScore < 50 ? "moderate" : "elevated"}).\n`);

  // Position table
  L.push(`## Position Details\n`);
  L.push(`| # | Protocol | Pool | Range | Liquidity | Value | IL | Fees | Status |`);
  L.push(`|---|----------|------|-------|-----------|-------|-----|------|--------|`);
  r.positions.forEach((p, i) => {
    const status = p.status === "in-range" ? "🟢" : "🔴";
    L.push(`| ${i + 1} | ${p.protocol} | ${p.tokenA}/${p.tokenB} | [${p.lowerTick}, ${p.upperTick}] | ${p.liquidity} | ${usd(p.valueUsd)} | ${pct(p.impermanentLossPct)} | ${usd(p.feesEarnedUsd)} | ${status} |`);
  });
  if (r.positions.length === 0) L.push(`| — | _No positions_ | | | | | | | |`);
  L.push("");

  // P&L
  L.push(`## P&L Breakdown\n`);
  L.push(`| Metric | Amount |`);
  L.push(`|--------|--------|`);
  L.push(`| Total Value | ${usd(r.totalValueUsd)} |`);
  L.push(`| Cost Basis | ${usd(r.totalCostBasisUsd)} |`);
  L.push(`| Unrealized P&L | ${usd(r.totalUnrealizedPnl)} |`);
  L.push(`| Realized P&L | ${usd(r.totalRealizedPnl)} |`);
  L.push(`| Fees Earned | ${usd(r.totalFeesEarned)} |`);
  L.push("");

  // Risk
  L.push(`## Risk Assessment\n`);
  L.push(`| Factor | Level |`);
  L.push(`|--------|-------|`);
  L.push(`| Overall Score | ${r.risk.overallScore}/100 |`);
  L.push(`| Impermanent Loss | ${r.risk.ilRisk} |`);
  L.push(`| Concentration | ${r.risk.concentrationRisk} |`);
  L.push(`| Protocol | ${r.risk.protocolRisk} |`);
  if (r.risk.alerts.length) {
    L.push(`\n**Alerts:**\n`);
    r.risk.alerts.forEach((a) => L.push(`- ⚠️ ${a}`));
  }
  L.push("");

  // Protocol exposure
  L.push(`## Protocol Exposure\n`);
  L.push(`| Protocol | Value | Share |`);
  L.push(`|----------|-------|-------|`);
  for (const [proto, val] of Object.entries(r.protocolExposure)) {
    const share = r.totalValueUsd > 0 ? ((val / r.totalValueUsd) * 100).toFixed(1) : "0.0";
    L.push(`| ${proto} | ${usd(val)} | ${share}% |`);
  }
  if (Object.keys(r.protocolExposure).length === 0) L.push(`| _None_ | — | — |`);
  L.push("");

  // Performance chart
  L.push(`## Historical Performance (Simulated)\n`);
  const histValues = r.positions.length > 0
    ? Array.from({ length: 20 }, (_, i) => r.totalValueUsd * (0.9 + Math.sin(i / 3) * 0.1 + i * 0.005))
    : [];
  L.push("```\n" + asciiChart(histValues) + "\n```\n");

  // Recommendations
  L.push(`## Rebalancing Recommendations\n`);
  r.recommendations.forEach((rec, i) => L.push(`${i + 1}. ${rec}`));
  L.push("");

  L.push(`---\n_Report generated by DeFi Position Manager_`);
  return L.join("\n");
}

function generateHtml(r: PortfolioReport, md: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Portfolio Report – ${r.wallet.slice(0, 8)}…</title>
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:system-ui,-apple-system,sans-serif;max-width:960px;margin:2rem auto;padding:0 1rem;color:#1a1a2e;background:#fafafa}
  h1{font-size:1.8rem;border-bottom:3px solid #6c5ce7;padding-bottom:.5rem;margin-bottom:1rem}
  h2{font-size:1.3rem;color:#6c5ce7;margin:1.5rem 0 .5rem}
  table{width:100%;border-collapse:collapse;margin:.5rem 0 1rem;font-size:.9rem}
  th,td{padding:.5rem .7rem;border:1px solid #ddd;text-align:left}
  th{background:#6c5ce7;color:#fff;font-weight:600}
  tr:nth-child(even){background:#f5f3ff}
  code,pre{background:#eee;padding:.15rem .4rem;border-radius:4px;font-size:.85rem}
  pre{overflow-x:auto;padding:1rem}
  .summary{background:#f0edff;padding:1rem 1.2rem;border-radius:8px;border-left:4px solid #6c5ce7;margin:1rem 0}
  .alert{background:#fff3cd;padding:.5rem 1rem;border-radius:6px;border-left:4px solid #ffc107;margin:.5rem 0}
  .rec{background:#d4edda;padding:.5rem 1rem;border-radius:6px;border-left:4px solid #28a745;margin:.3rem 0}
  footer{text-align:center;color:#888;font-size:.8rem;margin-top:2rem}
</style>
</head>
<body>
<h1>DeFi Portfolio Report</h1>
<p><strong>Wallet:</strong> <code>${r.wallet}</code> &mdash; <strong>Generated:</strong> ${r.generatedAt}</p>

<h2>Executive Summary</h2>
<div class="summary">This portfolio holds <strong>${r.positions.length}</strong> active position(s) across <strong>${Object.keys(r.protocolExposure).length}</strong> protocol(s),
valued at <strong>${usd(r.totalValueUsd)}</strong>. Fees earned: <strong>${usd(r.totalFeesEarned)}</strong>. Unrealized P&L: <strong>${usd(r.totalUnrealizedPnl)}</strong>.
Risk score: <strong>${r.risk.overallScore}/100</strong>.</div>

<h2>Positions</h2>
<table>
<tr><th>#</th><th>Protocol</th><th>Pool</th><th>Range</th><th>Value</th><th>IL</th><th>Fees</th><th>Status</th></tr>
${r.positions.map((p, i) => `<tr><td>${i+1}</td><td>${p.protocol}</td><td>${p.tokenA}/${p.tokenB}</td>
<td>[${p.lowerTick}, ${p.upperTick}]</td><td>${usd(p.valueUsd)}</td><td>${pct(p.impermanentLossPct)}</td>
<td>${usd(p.feesEarnedUsd)}</td><td>${p.status === "in-range" ? "🟢" : "🔴"}</td></tr>`).join("\n")}
</table>

<h2>P&L Breakdown</h2>
<table>
<tr><th>Metric</th><th>Amount</th></tr>
<tr><td>Total Value</td><td>${usd(r.totalValueUsd)}</td></tr>
<tr><td>Cost Basis</td><td>${usd(r.totalCostBasisUsd)}</td></tr>
<tr><td>Unrealized P&L</td><td>${usd(r.totalUnrealizedPnl)}</td></tr>
<tr><td>Realized P&L</td><td>${usd(r.totalRealizedPnl)}</td></tr>
<tr><td>Fees Earned</td><td>${usd(r.totalFeesEarned)}</td></tr>
</table>

<h2>Risk Assessment</h2>
<table><tr><th>Factor</th><th>Level</th></tr>
<tr><td>Overall Score</td><td>${r.risk.overallScore}/100</td></tr>
<tr><td>Impermanent Loss</td><td>${r.risk.ilRisk}</td></tr>
<tr><td>Concentration</td><td>${r.risk.concentrationRisk}</td></tr>
<tr><td>Protocol</td><td>${r.risk.protocolRisk}</td></tr>
</table>
${r.risk.alerts.map((a) => `<div class="alert">⚠️ ${a}</div>`).join("\n")}

<h2>Protocol Exposure</h2>
<table><tr><th>Protocol</th><th>Value</th><th>Share</th></tr>
${Object.entries(r.protocolExposure).map(([p, v]) =>
  `<tr><td>${p}</td><td>${usd(v)}</td><td>${(v/r.totalValueUsd*100||0).toFixed(1)}%</td></tr>`).join("\n")}
</table>

<h2>Performance</h2>
<pre>${asciiChart(r.positions.length > 0 ? Array.from({length:20},(_,i)=>r.totalValueUsd*(0.9+Math.sin(i/3)*0.1+i*0.005)):[])}</pre>

<h2>Recommendations</h2>
${r.recommendations.map((rec) => `<div class="rec">✅ ${rec}</div>`).join("\n")}

<footer>Generated by DeFi Position Manager</footer>
</body></html>`;
}

// ── Main ───────────────────────────────────────────────────────────────────────

async function main() {
  const opts = parseArgs();
  if (!opts.wallet) {
    console.error("Usage: npx tsx report.ts --wallet <addr> [--format md|html]");
    process.exit(1);
  }

  console.error(`Generating portfolio report for ${opts.wallet}...`);
  const report = await fetchPortfolioData(opts.wallet);

  if (opts.format === "html") {
    const md = generateMarkdown(report);
    const html = generateHtml(report, md);
    console.log(html);
  } else {
    console.log(generateMarkdown(report));
  }
}

main().catch((e) => {
  console.error("Error:", e.message);
  process.exit(1);
});
