# CLAUDE.md

This repository provides the **position-manager** skill for the Solana AI Kit.

- Skill entry point: [`skill/SKILL.md`](./skill/SKILL.md)
- Load topical files (`concepts`, `protocols`, `impermanent-loss`, `rebalancing`,
  `resources`) only as needed — progressive, token-efficient loading.
- This skill is **read-only and advisory**: analyze positions and recommend
  rebalances; never sign or broadcast on the user's behalf.
- It extends the core `solana-dev-skill` for RPC, wallets, and transactions.
