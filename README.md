# Position Manager Skill (Solana CLMM/DLMM)

A [Solana AI Kit](https://github.com/solanabr/solana-ai-kit) skill for managing
**concentrated-liquidity positions** on Solana — Orca Whirlpools, Raydium CLMM,
and Meteora DLMM. It turns a coding agent into a position manager that can:

- **Fetch** open CLMM/DLMM positions across protocols (normalized into one shape).
- **Estimate impermanent loss** for a concentrated range vs HODL.
- **Detect out-of-range** positions that are earning no fees, and how far out they are.
- **Propose rebalances** sized to volatility, gated by an explicit cost/benefit check.

It is **read-only and advisory** by design: it analyzes and recommends; the user
reviews and signs every transaction. It extends the core
[`solana-dev-skill`](https://github.com/solana-foundation/solana-dev-skill).

## Install
```bash
./install.sh           # installs into ~/.claude/skills/position-manager/
```
Then your agent loads `skill/SKILL.md` and routes to focused files as needed.

## Commands
- `/check-positions <wallet>` — scan positions, flag out-of-range
- `/il-report <wallet>` — impermanent loss + break-even fee APR
- `/rebalance-plan <wallet>` — EV-gated rebalance suggestions (recommend-only)

## Tests
The math is implemented as a zero-dependency runnable reference with unit tests:
```bash
cd reference && node --test     # 9/9 passing on Node 18+
```

## Repository structure
```
position-manager-skill/
├── skill/                   # the skill (markdown, progressively loaded)
│   ├── SKILL.md             # entry point + routing table
│   ├── concepts.md          # CLMM/DLMM fundamentals (ticks, bins, ranges, fees)
│   ├── protocols.md         # Orca / Raydium / Meteora: fetch & decode positions
│   ├── impermanent-loss.md  # IL math for concentrated ranges
│   ├── rebalancing.md       # out-of-range detection + rebalance strategy & EV gate
│   └── resources.md         # SDKs, program IDs, RPC, docs
├── commands/                # /check-positions, /il-report, /rebalance-plan
├── reference/               # zero-dep runnable implementation + unit tests
│   ├── clmm-math.mjs
│   ├── rebalance.mjs
│   └── clmm-math.test.mjs
├── install.sh
├── CLAUDE.md
├── LICENSE                  # MIT
└── README.md
```

## Design principles
- **Progressive loading** — SKILL.md routes to one focused file per task; context stays lean.
- **On-chain truth** — every number cites its on-chain source; no guessed figures.
- **Recommend, never execute** — transactions are built for the user to sign.
- **Current to the 2026 stack** — SDK versions pinned in `resources.md`.

## Status
Building toward production-grade (Solana AI Kit bounty). Spine + routing in place;
protocol adapters and reference math implementations are being filled — see the
`TODO` markers in each `skill/*.md`.

## License
MIT — see [LICENSE](./LICENSE).
