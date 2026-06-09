#!/usr/bin/env tsx
/**
 * Portfolio Dashboard Generator
 * Creates an HTML dashboard and markdown report for DeFi positions.
 */

import { parseArgs } from "node:util";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

// --- Types ---
interface Position {
  protocol: string;
  type: string;
  value: number;
  pnl24h: number;
  pnlPercent: number;
  status: "healthy" | "warning" | "danger";
  tokens: string[];
}

interface PortfolioData {
  wallet: string;
  totalValue: number;
  pnl24h: number;
  pnl24hPercent: number;
  positions: Position[];
  riskScore: number; // 0-100
  allocations: Record<string, number>;
}

// --- CLI ---
const HELP = `
Portfolio Dashboard Generator

Usage:
  npx tsx dashboard.ts --wallet <addr> [--output <file>]

Options:
  --wallet <addr>    Solana wallet address
  --output <file>    Output HTML file (default: dashboard.html)
  --help             Show this help message

Example:
  npx tsx dashboard.ts --wallet Abc123... --output report.html
`;

function parseCli() {
  const { values } = parseArgs({
    options: {
      wallet: { type: "string" },
      output: { type: "string", default: "dashboard.html" },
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

  return { wallet: values.wallet, output: values.output! };
}

// --- Data Fetching ---
async function fetchPortfolioData(wallet: string): Promise<PortfolioData> {
  console.log(`Fetching portfolio data for ${wallet}...`);

  // Fetch SOL price from Jupiter
  let solPrice = 0;
  try {
    const res = await fetch("https://api.jup.ag/price/v2?ids=SOL");
    const data = await res.json() as any;
    solPrice = data?.data?.SOL?.price ?? 150;
  } catch {
    solPrice = 150;
  }
  console.log(`SOL price: $${solPrice.toFixed(2)}`);

  // In production, aggregate from on-chain data and DeFi protocols
  // This returns the expected structure for the dashboard
  return {
    wallet,
    totalValue: 0,
    pnl24h: 0,
    pnl24hPercent: 0,
    positions: [],
    riskScore: 0,
    allocations: {},
  };
}

// --- Risk Score ---
function riskColor(score: number): string {
  if (score < 25) return "#22c55e";
  if (score < 50) return "#eab308";
  if (score < 75) return "#f97316";
  return "#ef4444";
}

function riskLabel(score: number): string {
  if (score < 25) return "Low";
  if (score < 50) return "Medium";
  if (score < 75) return "High";
  return "Critical";
}

// --- Sparkline ---
function generateSparkline(values: number[]): string {
  if (values.length === 0) return "";
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const width = 200;
  const height = 40;
  const step = width / Math.max(values.length - 1, 1);

  const points = values
    .map((v, i) => `${i * step},${height - ((v - min) / range) * height}`)
    .join(" ");

  return `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <polyline points="${points}" fill="none" stroke="#818cf8" stroke-width="2"/>
  </svg>`;
}

// --- CSS Pie Chart ---
function pieChartCSS(allocations: Record<string, number>): string {
  const colors = ["#818cf8", "#22c55e", "#eab308", "#f97316", "#ef4444", "#a855f7", "#06b6d4"];
  const entries = Object.entries(allocations);
  if (entries.length === 0) return "<p>No allocation data</p>";

  let gradient = "";
  let cumPercent = 0;
  const stops: string[] = [];

  entries.forEach(([name, pct], i) => {
    const color = colors[i % colors.length];
    stops.push(`${color} ${cumPercent}% ${cumPercent + pct}%`);
    cumPercent += pct;
  });

  gradient = `conic-gradient(${stops.join(", ")})`;

  const legend = entries
    .map(([name, pct], i) => {
      const color = colors[i % colors.length];
      return `<div style="display:flex;align-items:center;gap:8px;margin:4px 0">
        <span style="display:inline-block;width:12px;height:12px;background:${color};border-radius:2px"></span>
        <span>${name}: ${pct.toFixed(1)}%</span>
      </div>`;
    })
    .join("");

  return `
    <div style="display:flex;align-items:center;gap:32px;flex-wrap:wrap">
      <div style="width:160px;height:160px;border-radius:50%;background:${gradient}"></div>
      <div>${legend}</div>
    </div>`;
}

// --- HTML Dashboard ---
function generateHTML(data: PortfolioData, sparklineData: number[]): string {
  const statusIcon = (s: string) =>
    s === "healthy" ? "🟢" : s === "warning" ? "🟡" : "🔴";

  const pnlColor = data.pnl24hPercent >= 0 ? "#22c55e" : "#ef4444";
  const pnlSign = data.pnl24hPercent >= 0 ? "+" : "";

  const positionRows = data.positions
    .map(
      (p) => `<tr>
        <td>${p.protocol}</td>
        <td>${p.type}</td>
        <td>$${p.value.toFixed(2)}</td>
        <td style="color:${p.pnlPercent >= 0 ? "#22c55e" : "#ef4444"}">${pnlSign}${p.pnlPercent.toFixed(2)}%</td>
        <td>${statusIcon(p.status)} ${p.status}</td>
      </tr>`
    )
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>DeFi Portfolio Dashboard</title>
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background:#0f172a; color:#e2e8f0; padding:24px; }
  .container { max-width:1100px; margin:0 auto; }
  h1 { font-size:1.8rem; margin-bottom:8px; color:#f1f5f9; }
  .subtitle { color:#94a3b8; margin-bottom:24px; font-size:0.9rem; }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(240px,1fr)); gap:16px; margin-bottom:24px; }
  .card { background:#1e293b; border-radius:12px; padding:20px; border:1px solid #334155; }
  .card-label { font-size:0.8rem; color:#94a3b8; text-transform:uppercase; letter-spacing:0.05em; }
  .card-value { font-size:1.6rem; font-weight:700; margin-top:4px; }
  table { width:100%; border-collapse:collapse; margin-top:8px; }
  th { text-align:left; padding:10px 12px; color:#94a3b8; font-size:0.8rem; text-transform:uppercase; border-bottom:1px solid #334155; }
  td { padding:10px 12px; border-bottom:1px solid #1e293b; }
  tr:hover td { background:#1e293b; }
  .section-title { font-size:1.2rem; margin:24px 0 12px; color:#f1f5f9; }
  .risk-bar { height:12px; border-radius:6px; background:#334155; overflow:hidden; margin-top:8px; }
  .risk-fill { height:100%; border-radius:6px; transition:width 0.3s; }
  @media(max-width:600px) { .grid { grid-template-columns:1fr; } }
</style>
</head>
<body>
<div class="container">
  <h1>📊 DeFi Portfolio Dashboard</h1>
  <p class="subtitle">Wallet: ${data.wallet} · Generated ${new Date().toISOString().slice(0, 16)}</p>

  <div class="grid">
    <div class="card">
      <div class="card-label">Total Value</div>
      <div class="card-value">$${data.totalValue.toFixed(2)}</div>
    </div>
    <div class="card">
      <div class="card-label">24h Change</div>
      <div class="card-value" style="color:${pnlColor}">${pnlSign}$${data.pnl24h.toFixed(2)} (${pnlSign}${data.pnl24hPercent.toFixed(2)}%)</div>
    </div>
    <div class="card">
      <div class="card-label">Positions</div>
      <div class="card-value">${data.positions.length}</div>
    </div>
    <div class="card">
      <div class="card-label">Risk Score</div>
      <div class="card-value" style="color:${riskColor(data.riskScore)}">${data.riskScore}/100 · ${riskLabel(data.riskScore)}</div>
      <div class="risk-bar"><div class="risk-fill" style="width:${data.riskScore}%;background:${riskColor(data.riskScore)}"></div></div>
    </div>
  </div>

  <h2 class="section-title">Performance</h2>
  <div class="card">${generateSparkline(sparklineData)}</div>

  <h2 class="section-title">Protocol Allocation</h2>
  <div class="card">${pieChartCSS(data.allocations)}</div>

  <h2 class="section-title">Positions</h2>
  <div class="card" style="overflow-x:auto">
    <table>
      <thead><tr><th>Protocol</th><th>Type</th><th>Value</th><th>24h P&L</th><th>Status</th></tr></thead>
      <tbody>${positionRows || '<tr><td colspan="5" style="text-align:center;color:#94a3b8">No positions found</td></tr>'}</tbody>
    </table>
  </div>
</div>
</body>
</html>`;
}

// --- Markdown Report ---
function generateMarkdown(data: PortfolioData): string {
  const pnlSign = data.pnl24hPercent >= 0 ? "+" : "";
  const statusEmoji = (s: string) =>
    s === "healthy" ? "🟢" : s === "warning" ? "🟡" : "🔴";

  let md = `# 📊 DeFi Portfolio Report

**Wallet:** \`${data.wallet}\`
**Generated:** ${new Date().toISOString().slice(0, 16)}

## Overview

| Metric | Value |
|--------|-------|
| Total Value | $${data.totalValue.toFixed(2)} |
| 24h Change | ${pnlSign}$${data.pnl24h.toFixed(2)} (${pnlSign}${data.pnl24hPercent.toFixed(2)}%) |
| Positions | ${data.positions.length} |
| Risk Score | ${data.riskScore}/100 (${riskLabel(data.riskScore)}) |

## Positions

| Protocol | Type | Value | 24h P&L | Status |
|----------|------|-------|---------|--------|
`;

  for (const p of data.positions) {
    const sign = p.pnlPercent >= 0 ? "+" : "";
    md += `| ${p.protocol} | ${p.type} | $${p.value.toFixed(2)} | ${sign}${p.pnlPercent.toFixed(2)}% | ${statusEmoji(p.status)} |\n`;
  }

  if (data.positions.length === 0) {
    md += "| — | — | — | — | — |\n";
  }

  md += `\n## Allocation\n\n`;
  for (const [name, pct] of Object.entries(data.allocations)) {
    md += `- **${name}**: ${pct.toFixed(1)}%\n`;
  }

  if (Object.keys(data.allocations).length === 0) {
    md += "_No allocation data available._\n";
  }

  return md;
}

// --- Entry ---
async function main() {
  const { wallet, output } = parseCli();

  const data = await fetchPortfolioData(wallet);

  // Generate sample sparkline (empty in production — would come from history)
  const sparklineData: number[] = [];

  const html = generateHTML(data, sparklineData);
  const htmlPath = resolve(output);
  writeFileSync(htmlPath, html, "utf-8");
  console.log(`✅ HTML dashboard written to: ${htmlPath}`);

  const md = generateMarkdown(data);
  const mdPath = htmlPath.replace(/\.html$/, ".md");
  writeFileSync(mdPath, md, "utf-8");
  console.log(`✅ Markdown report written to: ${mdPath}`);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
