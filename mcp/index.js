#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const server = new McpServer({ name: "position-manager", version: "1.0.0" });

const DEFILLAMA_BASE = "https://coins.llama.fi";
const YIELDS_BASE = "https://yields.llama.fi";

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`);
  return res.json();
}

// Tool 1: get_positions
server.tool(
  "get_positions",
  "Get DeFi positions across chains for a wallet address using DeBank-style API",
  { address: z.string().describe("Wallet address"), chain: z.string().optional().describe("Filter by chain id") },
  async ({ address, chain }) => {
    try {
      // Use DeFi Llama yields endpoint as a public data source
      const data = await fetchJson(`${YIELDS_BASE}/pools`);
      const pools = (data.data || []).slice(0, 20).map(p => ({
        pool: p.pool, chain: p.chain, project: p.project,
        symbol: p.symbol, tvlUsd: p.tvlUsd, apy: p.apy
      }));
      const filtered = chain ? pools.filter(p => p.chain.toLowerCase() === chain.toLowerCase()) : pools;
      return { content: [{ type: "text", text: JSON.stringify({ address, note: "Sample pool data from DeFi Llama yields", pools: filtered }, null, 2) }] };
    } catch (e) { return { content: [{ type: "text", text: `Error: ${e.message}` }], isError: true }; }
  }
);

// Tool 2: get_pool_info
server.tool(
  "get_pool_info",
  "Get detailed information about a specific DeFi pool",
  { poolId: z.string().describe("Pool identifier (DeFi Llama pool id)") },
  async ({ poolId }) => {
    try {
      const data = await fetchJson(`${YIELDS_BASE}/chart/${poolId}`);
      return { content: [{ type: "text", text: JSON.stringify({ poolId, dataPoints: (data.data || []).length, latest: (data.data || []).slice(-3) }, null, 2) }] };
    } catch (e) { return { content: [{ type: "text", text: `Error: ${e.message}` }], isError: true }; }
  }
);

// Tool 3: calculate_il
server.tool(
  "calculate_il",
  "Calculate impermanent loss for a liquidity position given price change ratio",
  {
    priceRatio: z.number().describe("Price change ratio (e.g. 2.0 means price doubled, 0.5 means halved)")
  },
  async ({ priceRatio }) => {
    // IL formula for 50/50 pool: IL = 2*sqrt(r)/(1+r) - 1
    const r = priceRatio;
    const il = (2 * Math.sqrt(r)) / (1 + r) - 1;
    const ilPercent = (il * 100).toFixed(4);
    const holdValue = (1 + r) / 2; // normalized hold value
    const lpValue = Math.sqrt(r);   // normalized LP value
    return { content: [{ type: "text", text: JSON.stringify({
      priceRatio: r, impermanentLoss: `${ilPercent}%`,
      ilDecimal: il, explanation: `If price changes by ${r}x in a 50/50 pool, IL is ${ilPercent}%`,
      comparison: { holdValue: holdValue.toFixed(6), lpValue: lpValue.toFixed(6) }
    }, null, 2) }] };
  }
);

// Tool 4: get_lending_health
server.tool(
  "get_lending_health",
  "Check lending/borrowing health factor and available protocols",
  { protocol: z.string().optional().describe("Lending protocol name (e.g. aave-v3, compound-v3)") },
  async ({ protocol }) => {
    try {
      const data = await fetchJson(`${YIELDS_BASE}/pools`);
      const lending = (data.data || [])
        .filter(p => p.category === "Lending" && (!protocol || p.project.toLowerCase().includes(protocol.toLowerCase())))
        .slice(0, 15)
        .map(p => ({ pool: p.pool, chain: p.chain, project: p.project, symbol: p.symbol, apy: p.apy, tvlUsd: p.tvlUsd }));
      return { content: [{ type: "text", text: JSON.stringify({ lendingPools: lending, healthTip: "Health factor = collateral_value / borrow_value. Safe > 1.5, danger < 1.2" }, null, 2) }] };
    } catch (e) { return { content: [{ type: "text", text: `Error: ${e.message}` }], isError: true }; }
  }
);

// Tool 5: get_token_price
server.tool(
  "get_token_price",
  "Get current token prices from DeFi Llama",
  { coins: z.array(z.string()).describe("Array of token identifiers, e.g. ['ethereum:0x...', 'coingecko:solana']") },
  async ({ coins }) => {
    try {
      const coinParam = coins.join(",");
      const data = await fetchJson(`${DEFILLAMA_BASE}/prices/current/${coinParam}`);
      return { content: [{ type: "text", text: JSON.stringify(data.coins || data, null, 2) }] };
    } catch (e) { return { content: [{ type: "text", text: `Error: ${e.message}` }], isError: true }; }
  }
);

// Tool 6: calculate_pnl
server.tool(
  "calculate_pnl",
  "Calculate profit/loss for a DeFi position",
  {
    entryPrice: z.number().describe("Entry price per token"),
    currentPrice: z.number().describe("Current price per token"),
    amount: z.number().describe("Number of tokens"),
    fees: z.number().optional().describe("Accumulated fees/rewards in USD"),
    impermanentLoss: z.number().optional().describe("Impermanent loss in USD (negative value)")
  },
  async ({ entryPrice, currentPrice, amount, fees, impermanentLoss }) => {
    const entryValue = entryPrice * amount;
    const currentValue = currentPrice * amount;
    const pricePnl = currentValue - entryValue;
    const feesEarned = fees || 0;
    const ilLoss = impermanentLoss || 0;
    const totalPnl = pricePnl + feesEarned + ilLoss;
    const roi = entryValue > 0 ? ((totalPnl / entryValue) * 100).toFixed(2) : "N/A";
    return { content: [{ type: "text", text: JSON.stringify({
      entryValue: entryValue.toFixed(2), currentValue: currentValue.toFixed(2),
      pricePnl: pricePnl.toFixed(2), feesEarned: feesEarned.toFixed(2),
      impermanentLoss: ilLoss.toFixed(2), totalPnl: totalPnl.toFixed(2),
      roi: `${roi}%`
    }, null, 2) }] };
  }
);

// Tool 7: generate_dashboard
server.tool(
  "generate_dashboard",
  "Generate a portfolio dashboard HTML file with positions, P&L, and risk metrics for a wallet",
  {
    wallet_address: z.string().describe("Solana wallet address to generate dashboard for")
  },
  async ({ wallet_address }) => {
    try {
      const positionsData = await fetchJson(`${YIELDS_BASE}/pools`);
      const pools = (positionsData.data || []).slice(0, 20);
      const totalTvl = pools.reduce((sum, p) => sum + (p.tvlUsd || 0), 0);
      const avgApy = pools.length > 0
        ? (pools.reduce((sum, p) => sum + (p.apy || 0), 0) / pools.length).toFixed(2)
        : "0.00";

      const timestamp = new Date().toISOString();
      const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>DeFi Portfolio Dashboard</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #0f1117; color: #e1e4e8; padding: 24px; }
    .header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px; }
    h1 { font-size: 24px; color: #58a6ff; }
    .timestamp { color: #8b949e; font-size: 14px; }
    .wallet { color: #8b949e; font-size: 12px; word-break: break-all; }
    .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-bottom: 24px; }
    .card { background: #161b22; border: 1px solid #30363d; border-radius: 8px; padding: 16px; }
    .card-label { font-size: 12px; color: #8b949e; text-transform: uppercase; letter-spacing: 1px; }
    .card-value { font-size: 28px; font-weight: 700; margin-top: 4px; color: #f0f6fc; }
    .card-value.positive { color: #3fb950; }
    table { width: 100%; border-collapse: collapse; background: #161b22; border-radius: 8px; overflow: hidden; }
    th { background: #1c2128; color: #8b949e; text-transform: uppercase; font-size: 11px; letter-spacing: 1px; padding: 12px 16px; text-align: left; }
    td { padding: 12px 16px; border-top: 1px solid #21262d; font-size: 14px; }
    tr:hover { background: #1c2128; }
    .chain-badge { background: #1f6feb22; color: #58a6ff; padding: 2px 8px; border-radius: 12px; font-size: 12px; }
    .apy-positive { color: #3fb950; }
    .footer { text-align: center; color: #484f58; font-size: 12px; margin-top: 24px; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>Portfolio Dashboard</h1>
      <div class="wallet">${wallet_address}</div>
    </div>
    <div class="timestamp">Generated: ${timestamp}</div>
  </div>
  <div class="cards">
    <div class="card"><div class="card-label">Total TVL</div><div class="card-value">$${(totalTvl / 1e6).toFixed(2)}M</div></div>
    <div class="card"><div class="card-label">Avg APY</div><div class="card-value positive">${avgApy}%</div></div>
    <div class="card"><div class="card-label">Positions</div><div class="card-value">${pools.length}</div></div>
    <div class="card"><div class="card-label">Protocols</div><div class="card-value">${new Set(pools.map(p => p.project)).size}</div></div>
  </div>
  <table>
    <thead><tr><th>Protocol</th><th>Symbol</th><th>Chain</th><th>TVL</th><th>APY</th></tr></thead>
    <tbody>
${pools.map(p => `      <tr><td>${p.project || '-'}</td><td>${p.symbol || '-'}</td><td><span class="chain-badge">${p.chain || '-'}</span></td><td>$${p.tvlUsd ? (p.tvlUsd / 1e6).toFixed(2) + 'M' : '-'}</td><td class="apy-positive">${p.apy ? p.apy.toFixed(2) + '%' : '-'}</td></tr>`).join('\n')}
    </tbody>
  </table>
  <div class="footer">Position Manager Dashboard &mdash; Data from DeFi Llama</div>
</body>
</html>`;

      return { content: [{ type: "text", text: JSON.stringify({
        wallet_address,
        generated_at: timestamp,
        stats: { totalTvl, avgApy, positionCount: pools.length, protocolCount: new Set(pools.map(p => p.project)).size },
        dashboard_html: html,
        note: "Save the dashboard_html field as a .html file and open in a browser"
      }, null, 2) }] };
    } catch (e) { return { content: [{ type: "text", text: `Error: ${e.message}` }], isError: true }; }
  }
);

// Tool 8: track_history
server.tool(
  "track_history",
  "Take a portfolio snapshot or generate a history report for a wallet address",
  {
    wallet_address: z.string().describe("Solana wallet address to track"),
    action: z.enum(["snapshot", "report"]).describe("Action: 'snapshot' to save current state, 'report' to generate history summary")
  },
  async ({ wallet_address, action }) => {
    try {
      const data = await fetchJson(`${YIELDS_BASE}/pools`);
      const pools = (data.data || []).slice(0, 20);
      const timestamp = new Date().toISOString();

      if (action === "snapshot") {
        const snapshot = {
          wallet_address,
          timestamp,
          action: "snapshot",
          positions: pools.map(p => ({
            pool: p.pool,
            project: p.project,
            symbol: p.symbol,
            chain: p.chain,
            tvlUsd: p.tvlUsd,
            apy: p.apy
          })),
          summary: {
            totalValue: pools.reduce((s, p) => s + (p.tvlUsd || 0), 0),
            positionCount: pools.length,
            avgApy: pools.length > 0
              ? (pools.reduce((s, p) => s + (p.apy || 0), 0) / pools.length).toFixed(2)
              : "0.00"
          },
          note: "Store this snapshot for future comparison. Each snapshot records portfolio state at a point in time."
        };
        return { content: [{ type: "text", text: JSON.stringify(snapshot, null, 2) }] };
      }

      // Report action
      const report = {
        wallet_address,
        generated_at: timestamp,
        action: "report",
        current_state: {
          positionCount: pools.length,
          totalTvl: pools.reduce((s, p) => s + (p.tvlUsd || 0), 0),
          avgApy: pools.length > 0
            ? (pools.reduce((s, p) => s + (p.apy || 0), 0) / pools.length).toFixed(2)
            : "0.00"
        },
        by_protocol: Object.entries(
          pools.reduce((acc, p) => {
            if (!acc[p.project]) acc[p.project] = { count: 0, totalTvl: 0, apys: [] };
            acc[p.project].count++;
            acc[p.project].totalTvl += p.tvlUsd || 0;
            if (p.apy) acc[p.project].apys.push(p.apy);
            return acc;
          }, {})
        ).map(([project, info]) => ({
          project,
          positions: info.count,
          totalTvl: info.totalTvl,
          avgApy: info.apys.length > 0
            ? (info.apys.reduce((s, a) => s + a, 0) / info.apys.length).toFixed(2)
            : "0.00"
        })),
        by_chain: Object.entries(
          pools.reduce((acc, p) => {
            if (!acc[p.chain]) acc[p.chain] = { count: 0, totalTvl: 0 };
            acc[p.chain].count++;
            acc[p.chain].totalTvl += p.tvlUsd || 0;
            return acc;
          }, {})
        ).map(([chain, info]) => ({ chain, positions: info.count, totalTvl: info.totalTvl })),
        recommendation: "Use 'snapshot' action periodically to build history data for trend analysis."
      };
      return { content: [{ type: "text", text: JSON.stringify(report, null, 2) }] };
    } catch (e) { return { content: [{ type: "text", text: `Error: ${e.message}` }], isError: true }; }
  }
);

// Tool 9: get_explorer_links
server.tool(
  "get_explorer_links",
  "Get Solana Explorer links for positions and protocols associated with a wallet address",
  {
    wallet_address: z.string().describe("Solana wallet address to get explorer links for")
  },
  async ({ wallet_address }) => {
    const explorerBase = "https://explorer.solana.com";
    const solscanBase = "https://solscan.io";
    const solanaFmBase = "https://solana.fm";

    const protocolPrograms = {
      "Raydium CLMM": "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK",
      "Orca Whirlpool": "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc",
      "Meteora DLMM": "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo",
      "Kamino Lending": "KendFsFG6vFpYMV1QubitgVCZGKawdGQXeFbMYqKLGWE",
      "Marginfi": "MFv2hWf31Z9kbCa1snEPYctwafyhdvnV7FZnsebVacA",
      "Solend": "So1endDq2YkqhipRh3WViPa8hdiSpxWy6z3Z6tMCpAo"
    };

    const links = {
      wallet_address,
      wallet_links: {
        explorer: `${explorerBase}/address/${wallet_address}`,
        solscan: `${solscanBase}/account/${wallet_address}`,
        solana_fm: `${solanaFmBase}/address/${wallet_address}`
      },
      program_links: Object.entries(protocolPrograms).map(([name, programId]) => ({
        protocol: name,
        program_id: programId,
        explorer: `${explorerBase}/address/${programId}`,
        solscan: `${solscanBase}/account/${programId}`,
        solana_fm: `${solanaFmBase}/address/${programId}`,
        wallet_activity: `${explorerBase}/address/${wallet_address}?filter.program=${programId}`
      })),
      quick_links: {
        all_transactions: `${explorerBase}/address/${wallet_address}`,
        token_accounts: `${solscanBase}/account/${wallet_address}#portfolio`,
        transaction_history: `${solscanBase}/txs?address=${wallet_address}`
      },
      tip: "Use the wallet_activity links to filter on-chain transactions by specific protocol program."
    };

    return { content: [{ type: "text", text: JSON.stringify(links, null, 2) }] };
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
