# Delegation Boundary

This skill owns LP lifecycle INTELLIGENCE: monitoring, backtesting, yield routing,
rebalance PLANNING, and tax-lot accounting. It does NOT re-implement low-level Solana
program plumbing. That is delegated to the sibling core skill `../solana-dev/`.

## What `../solana-dev` owns (do not duplicate here)

| Concern                          | Where |
|----------------------------------|-------|
| Anchor program scaffolding, IDL parsing, account decoding helpers | `../solana-dev` |
| Transaction assembly with `@solana/kit` (`createTransactionMessage`, `appendTransactionMessageInstructions`, lifecycle, blockhash) | `../solana-dev` |
| Signing with `KeyPairSigner`, partial signing, multisig wiring | `../solana-dev` |
| Priority-fee / compute-budget instructions (`setComputeUnitLimit`, `setComputeUnitPrice`) | `../solana-dev` |
| Address Lookup Tables, versioned tx, Jito bundle/tip submission | `../solana-dev` |
| `@solana/compat` boundary conversions for v1-only SDKs (Raydium, Meteora, Kamino) | `../solana-dev` |

Reference the priority-fee formula consistently (do not reinvent it here):
`priority_fee_lamports = ceil(CU_price_microlamports * CU_limit / 1e6)`; base fee is 5000
lamports/sig; max 1.4M CU/tx; ALWAYS simulate first (you pay the CU_limit you set).

## What THIS skill owns

- Position enumeration/normalization across DEXes (`positions.md`).
- Realtime out-of-range alerting via gRPC/WS (`streaming.md`).
- IL-vs-HODL + fee-APR backtesting (`backtesting.md`).
- Cross-DEX risk-adjusted yield comparison (`yield-routing.md`).
- Kamino vault reads + gated deposit/withdraw scaffolds (`kamino-vaults.md`).
- Rebalance PLAN construction + the simulate-first/typed-confirm gate (`rebalancing.md`,
  `safety-rails.md`).
- Tax-lot ledger (`tax-lots.md`).

## Handoff shape

Rebalance and vault leaves build venue INSTRUCTIONS (via the DEX SDKs) and hand an array of
instructions plus signer intent to `../solana-dev` for tx assembly, simulation, fee
attachment, and signing. The CONFIRM GATE (`safety-rails.md`) lives in THIS skill and runs
BEFORE the signed tx is submitted - delegation never bypasses it.

```ts
// This skill: produce instructions + a typed plan.
const plan = await planRebalance(position, newRange);   // rebalance.ts (this skill)
// Safety gate (this skill): simulate + typed human confirm + caps.
await executeRebalance(plan, confirm);                   // calls ../solana-dev to assemble/sign/submit
```

Swaps (e.g. rebalancing a position requires rebalancing token ratios) delegate to the
Jupiter skill where present; otherwise use the DEX's own swap path. Do not embed a bespoke
router here.
