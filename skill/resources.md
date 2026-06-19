# Resources — SDK Links, Tools, and References

## Official SDKs

| SDK | Version | Purpose | Link |
|-----|---------|---------|------|
| Raydium SDK v2 | Latest | CLMM/CPMM pool interactions | [GitHub](https://github.com/raydium-io/raydium-sdk-v2) |
| Orca Whirlpools SDK | Latest | Whirlpool CLMM operations | [GitHub](https://github.com/orca-so/whirlpools-sdk) |
| Meteora DLMM SDK | Latest | DLMM pool + position management | [GitHub](https://github.com/MeteoraAg/dlmm-sdk) |
| Jupiter v6 API | — | Token swaps and routing | [Docs](https://station.jup.ag/docs/) |
| Solana Web3.js | v2 | Core Solana operations | [Docs](https://docs.solanalabs.com/) |
| Solana SPL Token | Latest | Token program interactions | [GitHub](https://github.com/solana-labs/solana-program-library) |

## RPC Providers

| Provider | Free Tier | Notes |
|----------|-----------|-------|
| **Helius** | Yes — 25 req/s | Best DX, WebSocket, DAS API |
| **QuickNode** | Yes — 25 req/s | Fast, good uptime |
| **Triton** | No free tier | Enterprise-grade |
| **Public RPC** | Yes — rate limited | Not recommended for automation |

## Tools & Explorers

| Tool | URL | Use Case |
|------|-----|----------|
| **DexScreener** | https://dexscreener.com/solana | Pool discovery, price charts, basic info |
| **Solscan** | https://solscan.io | Transaction explorer, token holders |
| **Birdeye** | https://birdeye.so | Token analytics, holder distribution |
| **CoinGecko** | https://coingecko.com | Token price, market cap, circulating supply |
| **CoinMarketCap** | https://coinmarketcap.com | Token verification, supply data |
| **SolanaFM** | https://solana.fm | Block explorer, program accounts |
| **Dune** | https://dune.com | On-chain analytics dashboards |

## Solana AI Kit Integration

This skill is designed to be submoduled into the [Solana AI Kit](https://github.com/solanabr/solana-ai-kit):

```bash
cd your-project/.claude/skills/ext/
git submodule add https://github.com/CoachCryptos/position-manager-skill
```

The skill's `SKILL.md` is the entry point — the kit automatically routes to focused `.md` files as needed.

## DeFi Protocol References

| Protocol | Description | Link |
|----------|-------------|------|
| **Kamino** | Lend LP tokens, extra KMNO rewards | https://kamino.finance |
| **Save** | LP staking vaults | https://save.finance |
| **Marginfi** | Lending + points | https://marginfi.com |
| **Drift** | Perpetual DEX, can hedge LP | https://drift.trade |
| **Zeta** | Options DEX, hedging | https://zeta.markets |
| **Meteora** | DLMM + dynamic fee pools | https://meteora.ag |

## Node.js TypeScript Template

Use this as a starting point for your position manager bot:

```typescript
// src/index.ts
import { Connection, Keypair, PublicKey } from '@solana/web3.js';
import { Raydium } from '@raydium-io/raydium-sdk-v2';
import fs from 'fs';
import dotenv from 'dotenv';

dotenv.config();

async function main() {
  const connection = new Connection(process.env.RPC_ENDPOINT!);
  const owner = Keypair.fromSecretKey(
    new Uint8Array(JSON.parse(fs.readFileSync(process.env.KEYPAIR_PATH!, 'utf-8')))
  );

  console.log(`Wallet: ${owner.publicKey.toBase58()}`);
  console.log(`Balance: ${await connection.getBalance(owner.publicKey)} lamports`);
}

main().catch(console.error);
```

```json
// tsconfig.json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "node",
    "esModuleInterop": true,
    "resolveJsonModule": true,
    "strict": true,
    "outDir": "./dist"
  },
  "include": ["src/**/*"]
}
```

```json
// package.json
{
  "name": "position-manager-bot",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "start": "tsx src/index.ts",
    "dev": "tsx watch src/index.ts",
    "build": "tsc"
  },
  "dependencies": {
    "@raydium-io/raydium-sdk-v2": "^2.0.0",
    "@orca-so/whirlpools-sdk": "^0.13.0",
    "@meteora-ag/dlmm": "^1.0.0",
    "@solana/web3.js": "^2.0.0",
    "@solana/spl-token": "^0.4.0",
    "decimal.js": "^10.4.3",
    "bn.js": "^5.2.1",
    "dotenv": "^16.4.0"
  },
  "devDependencies": {
    "typescript": "^5.4.0",
    "tsx": "^4.7.0",
    "@types/node": "^20.11.0",
    "@types/bn.js": "^5.1.5"
  }
}
```

## Further Reading

- [Raydium CLMM Docs](https://docs.raydium.io/) — Official Raydium documentation
- [Orca Whirlpools Documentation](https://orca-so.gitbook.io/) — Orca protocol docs
- [Meteora DLMM Documentation](https://docs.meteora.ag/) — Meteora DLMM docs
- [Jupiter Integration Guide](https://station.jup.ag/docs/) — Swap API docs
- [Solana Developer Resources](https://solana.com/developers) — Official Solana dev hub
