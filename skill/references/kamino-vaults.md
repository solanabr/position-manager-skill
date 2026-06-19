# Kamino Vaults

Kamino vaults are MANAGED CLMM strategies: you deposit, the vault auto-rebalances and
auto-compounds fees into share price. This skill reads vault state, share value, and
rebalance config; deposits/withdrawals are scaffolded but still go through the
simulate-first + typed-confirm gate (`safety-rails.md`). Program/tx plumbing -> `../solana-dev`.

`kamino-vault.ts` exports the vault helpers below. SDK: `@kamino-finance/kliquidity-sdk`
(imported lazily). See `sdk-versions.md`.

## Transport + migration note (read first)

kliquidity-sdk **v13 is @solana/kit-native**: construct the client with a Kit `rpc`
(`createSolanaRpc(url)`), NOT a web3.js v1 `Connection`. (v12 and earlier took a
`Connection`; v13 took the Kit `rpc`.) The earlier "Kamino = web3.js v1 boundary" note
was stale for v13 - only Raydium and Meteora remain on the v1 boundary now.

The lending-native `KaminoVault` class lives in the SEPARATE `@kamino-finance/klend-sdk`;
its `getUserShares` / `withdrawShares` semantics differ. For CLMM liquidity strategies use
`kliquidity-sdk` as below. Keep the import behind the lazy loader so the migration is a
one-line swap and the core compiles either way.

## List live strategies

```ts
export async function listLiveStrategies(rpcUrl: string) {
  const { Kamino } = await import("@kamino-finance/kliquidity-sdk");
  const { createSolanaRpc } = await import("@solana/kit");
  const kamino = new Kamino("mainnet-beta", createSolanaRpc(rpcUrl)); // Kit-native
  // status LIVE only; filter further by token mints / dex as needed
  return kamino.getAllStrategiesWithFilters({ strategyCreationStatus: "LIVE" });
}
```

## Share price & user value

Fees compound into share price, so a user's earned yield is the share-price delta times
their shares (no separate "unclaimed fees" account; cf. `positions.md`).

```ts
export async function getUserVaultValue(rpc: ReturnType<typeof createSolanaRpc>, owner: Address, strategy: Address) {
  const { Kamino } = await import("@kamino-finance/kliquidity-sdk");
  const kamino = new Kamino("mainnet-beta", rpc); // Kit-native
  const shares = await kamino.getUserSharesBalanceForStrategy(owner, strategy);
  const sharePrice = await kamino.getStrategySharePrice(strategy); // USD value per share
  return { shares, sharePrice, valueUsd: shares.toNumber() * sharePrice.toNumber() };
}
```

Persist `(strategy, sharePrice, ts)` snapshots; realized APR =
`(priceNow/priceAgo - 1) * 365/daysElapsed`. This feeds `yield-routing.md`'s Kamino row and
`tax-lots.md` (auto-compound increases basis-bearing share value; flag as ambiguous for CPA).

## Rebalance methods (config, not execution)

A vault's `rebalanceRaw` declares HOW it self-manages. Read it to explain behavior and to
pick a strategy in yield routing; this skill does not change a vault's rebalance policy.

| Method            | Behavior                                                        |
|-------------------|----------------------------------------------------------------|
| MANUAL            | Range moved only by an explicit instruction.                   |
| PERIODIC          | Recenters on a fixed time interval.                            |
| PRICE_PERCENTAGE  | Recenters when price drifts a set % from center.               |
| TAKE_PROFIT       | Exits/realizes on hitting a target price.                      |
| DRIFT             | Range follows price (trend-following band).                    |

```ts
export async function describeRebalance(rpc: ReturnType<typeof createSolanaRpc>, strategy: Address) {
  const { Kamino } = await import("@kamino-finance/kliquidity-sdk");
  const kamino = new Kamino("mainnet-beta", rpc); // Kit-native
  const strat = await kamino.getStrategyByAddress(strategy);
  return { rebalanceType: strat?.rebalanceRaw, /* method enum + params (e.g. drift bps) */ };
}
```

## Deposit / withdraw (scaffold, gated)

Build the instructions with the SDK, then route through the safety gate. NEVER auto-submit.

```ts
export async function buildDeposit(rpc: ReturnType<typeof createSolanaRpc>, owner: Address, strategy: Address,
  amountA: string, amountB: string) {
  const { Kamino } = await import("@kamino-finance/kliquidity-sdk");
  const kamino = new Kamino("mainnet-beta", rpc); // Kit-native
  // returns instruction(s); caller assembles a tx, SIMULATES, prompts typed confirm, then signs
  return kamino.deposit(strategy, amountA, amountB, owner);
}

export async function buildWithdraw(rpc: ReturnType<typeof createSolanaRpc>, owner: Address, strategy: Address,
  sharesAmount: string) {
  const { Kamino } = await import("@kamino-finance/kliquidity-sdk");
  const kamino = new Kamino("mainnet-beta", rpc); // Kit-native
  return kamino.withdrawShares(strategy, sharesAmount, owner);
}
```

Both builders return INSTRUCTIONS only. Signing/submission, priority fees, and tx assembly
are delegated to `../solana-dev`; the human-confirm + simulate-first + slippage/exposure
caps in `safety-rails.md` are mandatory before any deposit or withdraw is signed.
