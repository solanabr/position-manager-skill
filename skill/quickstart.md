# Quick Start — Position Manager Setup

## Prerequisites

- Node.js 18+ or Bun 1.0+
- A Solana keypair for signing transactions (automated ops)
- A dedicated RPC endpoint (Helius, QuickNode recommended — public RPCs rate-limit heavily)

## Install Dependencies

```bash
# Core Solana
npm install @solana/web3.js @solana/spl-token

# Raydium CLMM
npm install @raydium-io/raydium-sdk-v2

# Orca Whirlpools
npm install @orca-so/whirlpools-sdk

# Meteora DLMM
npm install @meteora-ag/dlmm

# Swap utilities
npm install @jup-ag/api

# Math
npm install decimal.js bn.js

# Dev tooling
npm install --save-dev typescript ts-node @types/node
```

### Using Bun (faster)

```bash
bun add @solana/web3.js @solana/spl-token @raydium-io/raydium-sdk-v2 decimal.js bn.js
bun add -d typescript
```

## Environment Setup

```bash
# Create .env file
cat > .env << 'EOF'
RPC_ENDPOINT=https://rpc.youprovid.er
RPC_WEBSOCKET_ENDPOINT=wss://rpc.youprovid.er
KEYPAIR_PATH=./keypair.json     # Path to your Solana keypair
JUPITER_API=https://quote-api.jup.ag/v6
COMMITMENT_LEVEL=confirmed       # confirmed or finalized
SLIPPAGE_BPS=50                  # 0.5% default slippage
EOF
```

### Generate a Keypair (for automated operations)

```bash
solana-keygen new --outfile ./keypair.json --no-passphrase
# Or generate programmatically:
# const { Keypair } = require('@solana/web3.js');
# const kp = Keypair.generate();
# fs.writeFileSync('./keypair.json', JSON.stringify(Array.from(kp.secretKey)));
```

> **Security**: Never commit keypair.json to version control. Use a dedicated automation wallet with limited funds.

## Quick Sanity Check

```typescript
import { Connection, PublicKey, LAMPORTS_PER_SOL } from '@solana/web3.js';

const connection = new Connection(process.env.RPC_ENDPOINT);
const wallet = JSON.parse(fs.readFileSync(process.env.KEYPAIR_PATH, 'utf-8'));
const keypair = Keypair.fromSecretKey(new Uint8Array(wallet));

const balance = await connection.getBalance(keypair.publicKey);
console.log(`Wallet: ${keypair.publicKey.toBase58()}`);
console.log(`Balance: ${balance / LAMPORTS_PER_SOL} SOL`);

if (balance < 0.1 * LAMPORTS_PER_SOL) {
  console.warn('Low balance — fund this wallet before running operations');
}
```

## Next Steps

| You want to… | Go to |
|-------------|-------|
| Find LP pools for a token | [`pool-discovery.md`](pool-discovery.md) |
| Open your first position | [`position-lifecycle.md`](position-lifecycle.md) |
| Monitor an existing position | `position-lifecycle.md` → Monitoring section |
| Check if you're out of range | [`rebalance-logic.md`](rebalance-logic.md) |
| Calculate impermanent loss | [`impermanent-loss.md`](impermanent-loss.md) |

## Understanding the SDKs

All three DEX SDKs follow a similar pattern:

```
connection → fetch pool info → derive pool keys → build instructions → sign & send
```

The main difference is how each DEX structures its pool data and computes tick/price conversions. The specialized skill files handle these differences.
