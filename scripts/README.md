# Scripts — DeFi Position Manager

CLI tools for Solana DeFi position management, portfolio reporting, and blockchain exploration.

## Prerequisites

- Node.js ≥ 18
- `npm install @solana/web3.js` (or use workspace deps)
- Set `SOLANA_RPC_URL` env var for custom RPC (defaults to mainnet-beta public)

## Scripts

### `explorer.ts` — Solana Explorer Integration

Generates clickable explorer links for DeFi positions, fetches on-chain data, and decodes Orca Whirlpool / Raydium CLMM position accounts.

**By wallet:**
```bash
npx tsx explorer.ts --wallet <ADDRESS>
```

**By position NFT mint:**
```bash
npx tsx explorer.ts --position <MINT>
```

**Options:**
| Flag | Description | Default |
|------|-------------|---------|
| `--wallet` | Wallet address to scan | — |
| `--position` | Position NFT mint address | — |
| `--cluster` | Solana cluster | `mainnet-beta` |

**Output:** Markdown report with position table, status indicators (🟢/🔴), and clickable explorer links.

---

### `report.ts` — Portfolio Report Generator

Generates comprehensive portfolio reports in Markdown or HTML format.

**Markdown report:**
```bash
npx tsx report.ts --wallet <ADDRESS> --format md
```

**HTML report (PDF-ready):**
```bash
npx tsx report.ts --wallet <ADDRESS> --format html > report.html
```

**Options:**
| Flag | Description | Default |
|------|-------------|---------|
| `--wallet` | Wallet address | _required_ |
| `--format` | Output format: `md` or `html` | `md` |

**Report sections:**
- Executive summary
- Position details table
- P&L breakdown (realized + unrealized)
- Fee income summary
- Risk assessment (IL, concentration, protocol)
- Protocol exposure breakdown
- Historical performance chart (ASCII)
- Rebalancing recommendations

---

## Environment Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `SOLANA_RPC_URL` | Solana RPC endpoint | No (defaults to mainnet-beta) |
| `HELIUS_API_KEY` | Helius API key for enhanced data | No |

## Examples

```bash
# Scan all positions for a wallet
npx tsx explorer.ts --wallet 7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU

# Look up a specific position
npx tsx explorer.ts --position 3uL2LzPMayEK6XYUFpRvNbNiKm2hSWPgFN2XY6nYkpVE

# Generate HTML portfolio report
npx tsx report.ts --wallet 7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU --format html > portfolio.html
```
