---
globs:
  - "**/*.ts"
exclude:
  - "**/node_modules/**"
  - "**/dist/**"
---

# @solana/kit (web3.js v2) TypeScript Conventions

All TypeScript in this repo targets @solana/kit (web3.js v2). Deviations require an explicit comment explaining why.

## Type usage

| Concept          | Correct (@solana/kit v2)          | Forbidden (web3.js v1)       |
|------------------|-----------------------------------|------------------------------|
| Public key       | `Address`                         | `PublicKey`                  |
| Signer           | `KeyPairSigner`                   | `Keypair`                    |
| Lamport amounts  | `bigint` (e.g. `5_000_000n`)      | `number`                     |
| Token amounts    | `bigint`                          | `number` / `BN`              |
| Connection       | `createSolanaRpc` / `createSolanaRpcSubscriptions` | `Connection` |

```ts
// Correct
import { address, Address, KeyPairSigner, createKeyPairSigner } from "@solana/kit";
import { createSolanaRpc } from "@solana/kit";

const owner: Address = address("So11111111111111111111111111111111111111112");
const lamports = 5_000_000n;
```

## Tree-shakeable imports
Import only what you use from named exports. Never import the entire package as a namespace object.

```ts
// Correct
import { address, pipe, createTransactionMessage } from "@solana/kit";

// Forbidden
import * as web3 from "@solana/kit";
```

## v1-boundary interop
When interfacing with a library that still uses web3.js v1 types (PublicKey, Keypair, Connection), use `@solana/compat` adapters at the call boundary. Do not import v1 types into kit-native modules.

```ts
import { fromLegacyPublicKey, fromLegacyKeypair } from "@solana/compat";

// Convert at the boundary only
const addr: Address = fromLegacyPublicKey(legacyPubkey);
```

## BigInt discipline
- All lamport and token-amount variables use `bigint`.
- No implicit coercion: never pass `Number(bigintVal)` to a display function without explicit formatting.
- Safe display: `(lamports / 1_000_000_000n).toString()` + remainder for SOL.

## Transaction construction
Use the functional pipeline (`pipe`) pattern from @solana/kit. Do not use the mutable builder pattern from v1.

```ts
import { pipe, createTransactionMessage, setTransactionMessageFeePayerSigner,
         setTransactionMessageLifetimeUsingBlockhash, appendTransactionMessageInstructions,
         signTransactionMessageWithSigners, getBase64EncodedWireTransaction } from "@solana/kit";

const tx = pipe(
  createTransactionMessage({ version: 0 }),
  (m) => setTransactionMessageFeePayerSigner(signer, m),
  (m) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, m),
  (m) => appendTransactionMessageInstructions(instructions, m),
);
const signed = await signTransactionMessageWithSigners(tx);
```

## Simulation before send (reinforced here; mandatory in execution-safety.md)
Always simulate. Never call `sendTransaction` without a prior successful `simulateTransaction` in the same code path.

## Module format
Files use ES modules (`import`/`export`). `package.json` sets `"type": "module"`. Do not use `require()` or `module.exports`.
