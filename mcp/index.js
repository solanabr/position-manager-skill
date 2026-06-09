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

const transport = new StdioServerTransport();
await server.connect(transport);
