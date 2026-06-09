# Position Manager MCP Server

MCP server for DeFi position management — tracking pools, calculating impermanent loss, monitoring lending health, fetching token prices, and computing PnL.

## Tools

| Tool | Description |
|------|-------------|
| `get_positions` | Get DeFi pool positions/yields for a wallet across chains |
| `get_pool_info` | Get detailed history for a specific pool by ID |
| `calculate_il` | Calculate impermanent loss for a 50/50 LP position given a price ratio |
| `get_lending_health` | List lending/borrowing pools and health factor guidance |
| `get_token_price` | Fetch current token prices from DeFi Llama |
| `calculate_pnl` | Calculate profit/loss including fees and impermanent loss |

## Setup

```bash
npm install
node index.js
```

## Data Sources

- **DeFi Llama Yields API** (`yields.llama.fi`) — pool data, TVL, APY
- **DeFi Llama Coins API** (`coins.llama.fi`) — token prices

## Usage with Hermes

Add to your MCP config:

```json
{
  "position-manager": {
    "command": "node",
    "args": ["/path/to/position-manager-skill-build/mcp/index.js"]
  }
}
```
