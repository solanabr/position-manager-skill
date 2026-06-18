# SDK Version Matrix (2026)

Last verified 2026-06. Versions drift; before relying on any pin run
`npm view <pkg> version` (and for alpha lines `npm view <pkg> versions --json`) to confirm
the latest. Honest pins beat fake precision.

## Core (always installed)

| Package                      | Pin   | Notes |
|------------------------------|-------|-------|
| `@solana/kit`                | `^6`  | npm major 6.x (lockstep with `@solana/compat`); web3.js successor. Use `Address` (not `PublicKey`), `KeyPairSigner` (not `Keypair`). v1.x is maintenance-only. |
| `@solana/compat`             | `^6`  | Convert at any v1-only SDK boundary (`toLegacyPublicKey` / fromLegacy). Lockstep with `@solana/kit` (both 6.x). |
| `@triton-one/yellowstone-grpc` | `^5` | Yellowstone gRPC streaming (last-verified 2026-06). |

## Dev

| Package        | Pin   |
|----------------|-------|
| `typescript`   | `^6`  |
| `@types/node`  | `^22` |

## DEX SDKs (import LAZILY - do NOT add as hard deps to core)

These are loaded with dynamic `import()` inside each adapter so the core skill compiles and
runs without every SDK present. Install only the venues you use.

| Package | Pin | Notes |
|---------|-----|-------|
| `@orca-so/whirlpools` | `^8` | Kit-native (v2) Whirlpools. Use for new code. |
| `@orca-so/whirlpools-sdk` | `^0.20` (legacy) | v1/web3.js-based legacy SDK. Only for code still on web3.js v1; bridge via `@solana/compat`. |
| `@raydium-io/raydium-sdk-v2` | `0.2.53-alpha` (EXACT) | Alpha; pin exactly. Method names shift between alpha builds. v1/web3.js-based -> compat boundary. |
| `@meteora-ag/dlmm` | `^1.9` | DLMM (bins, not ticks). Also `@meteora-ag/...` DAMM v2 where used. v1-based -> compat. |
| `@kamino-finance/kliquidity-sdk` | `^13` | Kamino CLMM vault strategies (last-verified 2026-06). Migrating to `KaminoVault` under the klend SDK family; keep behind lazy loader for a one-line swap. |

## Why lazy import

```ts
// GOOD: core compiles even if @raydium-io/raydium-sdk-v2 is not installed.
export async function fetchPositions(owner: Address) {
  const { Raydium } = await import("@raydium-io/raydium-sdk-v2");
  // ...
}
```

A static `import { Raydium } from "@raydium-io/raydium-sdk-v2"` at module top would make the
whole skill fail to build/load when that single alpha SDK is missing or broken. Lazy import
isolates each venue's blast radius and keeps `Promise.allSettled` aggregation honest
(`positions.md`).

## Boundary reminder

Orca v8, `@solana/kit`, and `@solana/compat` are the only Kit-native pieces. Raydium,
Meteora, and Kamino SDKs are web3.js v1; convert `Address` <-> `PublicKey` at their edges
with `@solana/compat`. Tx assembly/signing/priority-fees are delegated (`delegation.md`).
