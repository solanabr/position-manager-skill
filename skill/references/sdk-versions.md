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

## Dev (last-verified 2026-06)

| Package        | Pin   | Notes |
|----------------|-------|-------|
| `typescript`   | `^6`  | latest 6.0.x. |
| `@types/node`  | `^24` | Node 24 LTS types; `engines` stays `>=22`. Code uses Node22+ globals (`WebSocket`, `AbortSignal.timeout`). |
| `tsx`          | `^4`  | runs the documented one-liners (`tsx skill/templates/*.ts`). Native `node --experimental-strip-types` also works on Node 22+/24. |

## DEX SDKs (import LAZILY - do NOT add as hard deps to core)

These are loaded with dynamic `import()` inside each adapter so the core skill compiles and
runs without every SDK present. Install only the venues you use.

| Package | Pin | Notes |
|---------|-----|-------|
| `@orca-so/whirlpools` | `^8` | Kit-native (v2) Whirlpools (8.0.1). High-level entry: `fetchPositionsForOwner(rpc, owner)` (takes the rpc directly; there is NO `setWhirlpoolsConfig` in v8). Account reads (`fetchWhirlpool`, `getWhirlpoolDecoder`) live in the transitively-shipped `@orca-so/whirlpools-client`; position math (`decreaseLiquidityQuote`, positional args) lives in `@orca-so/whirlpools-core`. NOTE: v8 still peers on `@solana/kit@^5`; with core on kit `^6` add `legacy-peer-deps=true` (see `.npmrc`) until Orca bumps its peer. |
| `@orca-so/whirlpools-sdk` | `^0.21` (legacy) | v1/web3.js-based legacy SDK (0.21.0). Only for code still on web3.js v1; bridge via `@solana/compat`. |
| `@raydium-io/raydium-sdk-v2` | `0.2.53-alpha` (EXACT) | Alpha; pin exactly (it is the published `latest` dist-tag, NOT the stale 2.0.0-rc line). Method/return shapes shift between alpha builds. v1/web3.js-based -> compat boundary. |
| `@meteora-ag/dlmm` | `^1.9` | DLMM (bins, not ticks; 1.9.x). Use `DLMM.getAllLbPairPositionsByUser` for a one-call portfolio read. v1-based -> compat. |
| `@meteora-ag/cp-amm-sdk` | `^1.4` | Meteora DAMM v2 (the cp-amm program; SDK is cp-amm-**sdk**, 1.4.3). Constant-product AMM, full-range or ranged positions. v1-based -> compat. |
| `@kamino-finance/kliquidity-sdk` | `^13` | Kamino CLMM vault strategies (13.0.0). **Kit-NATIVE in v13**: construct with `new Kamino("mainnet-beta", createSolanaRpc(url))`, NOT a web3.js Connection. Surface: `getAllStrategiesWithFilters({ strategyCreationStatus: "LIVE" })`, `getUserSharesBalanceForStrategy(owner, strategy)`, `getStrategySharePrice(strategy)`. The lending-native `KaminoVault` lives in the separate `@kamino-finance/klend-sdk`; keep imports behind the lazy loader for a one-line swap. |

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

Kit-native (use `createSolanaRpc` / `Address`): `@solana/kit`, `@solana/compat`,
**Orca v8**, and **Kamino kliquidity v13**. Only **Raydium** and **Meteora** (DLMM +
DAMM v2) remain web3.js v1; convert `Address` <-> `PublicKey` at their edges with
`@solana/compat`. Tx assembly/signing/priority-fees are delegated (`delegation.md`).

## Watcher account offsets (verified 2026-06)

The realtime watcher prefers each venue's SDK account decoder (lazy import) and falls
back to a verified raw byte offset only if the SDK is absent (`templates/decoders.ts`).
Offsets are per-venue (a single offset for all venues is the classic bug):

| Venue   | Account   | Field              | i32 LE offset |
|---------|-----------|--------------------|---------------|
| Orca    | whirlpool | `tickCurrentIndex` | 81            |
| Raydium | pool state| `tickCurrent`      | 269           |
| Meteora | lbPair    | `activeId`         | 76 (SDK decoder strongly preferred) |
| Kamino  | strategy  | derive from strategy (no single pool tick) | n/a |
