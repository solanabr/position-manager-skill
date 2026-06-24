# Resources

> Pinned packages, programs, and references. Keep current to the 2026 stack; verify
> versions before shipping. (SDK function names verified against current docs.)

## SDKs (verify exact version before pinning)
- **Orca Whirlpools** — `@orca-so/whirlpools` (modern SDK, uses `@solana/kit`).
  Key: `fetchPositionsForOwner`, `fetchPositionsInWhirlpool`, `setWhirlpoolsConfig`.
  Legacy: `@orca-so/whirlpools-sdk` → `getAllPositionAccountsByOwner`.
- **Raydium CLMM** — `@raydium-io/raydium-sdk-v2`.
  Key: `raydium.clmm.getOwnerPositionInfo`, `raydium.api.fetchPoolById`, `TickUtils`, `PoolUtils`.
  Examples: `raydium-io/raydium-sdk-v2-demo`.
- **Meteora DLMM** — `@meteora-ag/dlmm` (ts-client).
  Key: `DLMM.getAllLbPairPositionsByUser`, `getPositionsByUserAndLbPair` (returns `activeBin`).
- **Core** — `@solana/kit` (Orca) / `@solana/web3.js` (others) via upstream `solana-dev-skill`.

## Cross-protocol reference
- **Kamino** `@kamino-finance/kliquidity-sdk` — manages positions across all three DEXs with
  auto-rebalancing/fee-compounding. Best precedent for the unified abstraction.

## Program IDs (TODO — fill & verify on mainnet)
- Orca Whirlpools: `whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc`  *(verify)*
- Raydium CLMM: `CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK`  *(verify)*
- Meteora DLMM: `LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo`  *(verify)*

## Price / valuation
- Current price: pool `sqrtPrice` (Orca/Raydium) or `activeBin.price` (Meteora).
- USD valuation (optional): Pyth price feeds; otherwise value in the quote token.

## Docs
- Orca: dev.orca.so · Raydium: docs.raydium.io · Meteora: docs.meteora.ag
- (Pulled via Context7; refresh when SDKs bump.)

## Rules
- Read-only examples only. Never embed keys. Any tx is built for the user to sign.
