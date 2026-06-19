# Position Manager Skill — Solana AI Kit

> **CLMM position manager for Orca Whirlpools / Raydium CLMM / Meteora DLMM**  
> Track impermanent loss, alert on out-of-range positions, and suggest rebalances.

[![MIT License](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

---

## The Problem

Every DeFi builder on Solana who provides concentrated liquidity faces the same recurring problems:

- **Where are the best pools?** — Finding active CLMM pools across Raydium, Orca, and Meteora
- **Is my position earning?** — Tracking whether you're in range, and how much you've earned in fees
- **When to rebalance?** — Deciding if an out-of-range position is worth rebalancing or should stay
- **How bad is the IL?** — Calculating impermanent loss accurately for concentrated ranges
- **Is it safe?** — Evaluating token concentration, unlock overhangs, and liquidity depth

This skill solves all of those. It's a production-grade knowledge base with executable SDK patterns, risk evaluation frameworks, and proven rebalance logic — designed for AI agents (Claude Code, Codex, Cursor) and human builders alike.

---

## What's Inside

```
position-manager-skill/
├── skill/
│   ├── SKILL.md               ← Entry point — progressive routing to focused files
│   ├── quickstart.md          ← Dependencies, .env, setup, sanity check
│   ├── pool-discovery.md      ← Find pools via DexScreener + direct SDK queries
│   ├── position-lifecycle.md  ← Open, monitor, add/remove liquidity, close
│   ├── rebalance-logic.md     ← Out-of-range detection, drift check, cost analysis
│   ├── impermanent-loss.md    ← IL calculation, tracking, mitigation strategies
│   ├── risk-assessment.md     ← Token concentration, FDV gaps, pair age, liquidity depth
│   ├── yield-analysis.md      ← Fee tiers, native rewards (RAY/ORCA), incentive stacking
│   └── resources.md           ← SDK links, RPC providers, starter template
├── README.md
├── install.sh
└── LICENSE (MIT)
```

### Key Capabilities

| Capability | What it gives you |
|-----------|------------------|
| **Pool Discovery** | DexScreener + direct Raydium/Orca/Meteora SDK queries — fetch pool info, tick data, fee tiers |
| **Position Lifecycle** | Open positions, monitor range status, adjust liquidity, collect fees, close properly |
| **Rebalance Logic** | Drift-checked rebalance decision engine with cost analysis, cooldown, and dead-man's switch |
| **Impermanent Loss** | Accurate CLMM-adjusted IL calculation — not CPMM approximations |
| **Risk Framework** | Token concentration, unlock overhang, pair age, liquidity depth — all quantified |
| **Yield Analysis** | Fee APR, native reward APR, incentive stacking (Kamino/Save/Marginfi), points programs |

---

## Quick Start

### 1. Install via the Solana AI Kit

```bash
cd your-project/.claude/skills/ext/
git submodule add https://github.com/CoachCryptos/position-manager-skill
```

Or standalone:

```bash
git clone https://github.com/CoachCryptos/position-manager-skill
cd position-manager-skill
./install.sh
```

### 2. Install Dependencies

```bash
npm install @raydium-io/raydium-sdk-v2 @orca-so/whirlpools-sdk @meteora-ag/dlmm @solana/web3.js @solana/spl-token decimal.js bn.js
```

### 3. Configure

```bash
cp .env.example .env
# Edit RPC_ENDPOINT, KEYPAIR_PATH
```

### 4. Use It

Inside Claude Code or Codex with the Solana AI Kit loaded:

> *"Find all CLMM pools for [TOKEN] on Solana and compare their APR."*
> *"My position is out of range — should I rebalance?"*
> *"Check the risk profile of this pool before I add liquidity."*
> *"Calculate the impermanent loss on my SOL-USDC position."*

---

## How It Works (Progressive Skill Loading)

The skill follows the **Solana AI Kit's progressive loading pattern** — `SKILL.md` is a lightweight entry point that routes to specialized `.md` files only when needed. This saves tokens and context.

```
User asks about pools
  → Agent loads skill/SKILL.md (routing guide)
    → Routes to skill/pool-discovery.md (full SDK methods)
      → If risk check needed, routes to skill/risk-assessment.md
      → If yield comparison, routes to skill/yield-analysis.md
```

---

## Architecture

The skill is DEX-agnostic at the top level, with DEX-specific SDK details in each file:

```
┌─────────────────────────────────────────────┐
│ Position Manager Skill                      │
│   ┌───────────────────────────────────────┐ │
│   │ DEX-Agnostic Logic                    │ │
│   │ ├── Rebalance decision engine        │ │
│   │ ├── IL calculation framework         │ │
│   │ ├── Risk scoring                     │ │
│   │ └── Yield comparison                 │ │
│   └───────────────────────────────────────┘ │
│                     ▼                        │
│   ┌───────────────────────────────────────┐ │
│   │ DEX-Specific SDK Patterns             │ │
│   │ ├── Raydium CLMM (raydium-sdk-v2)    │ │
│   │ ├── Orca Whirlpools                  │ │
│   │ └── Meteora DLMM                     │ │
│   └───────────────────────────────────────┘ │
│                     ▼                        │
│   ┌───────────────────────────────────────┐ │
│   │ Swap / Compound                       │ │
│   │ └── Jupiter v6 Aggregator API        │ │
│   └───────────────────────────────────────┘ │
└─────────────────────────────────────────────┘
```

---

## Requirements

- **Solana AI Kit** (or any Claude Code / Codex setup that can load `.md` skill files)
- **Node.js 18+** or Bun 1.0+
- **Dedicated RPC** (Helius / QuickNode recommended)
- **Solana keypair** for automated operations

---

## Submission: Superteam Earn Bounty

This skill was built for the [Superteam Earn bounty](https://superteam.fun/earn/listing/skills/) — "Ship useful agent skills for Solana AI Kit."

**Path**: Fork + PR to [position-manager-skill](https://github.com/solanabr/position-manager-skill) seed  
**Prize pool**: 3,000 USDG across 10 winners (400/200 per slot)

---

## License

MIT — See [LICENSE](LICENSE)
