# Position Manager

```
  ____           _        __  __             
 |  _ \ ___  ___| |_ ___ |  \/  | __ _ _ __  
 | |_) / _ \/ __| __/ _ \| |\/| |/ _` | '_ \ 
 |  __/ (_) \__ \ || (_) | |  | | (_| | | | |
 |_|   \___/|___/\__\___/|_|  |_|\__,_|_| |_|
                                              
  DeFi Position Management for Solana AI Kit
```

**Manage, analyze, and optimize your Solana DeFi positions with intelligent automation.**

Position Manager is a skill for [solana-ai-kit](https://github.com/solanabr/solana-ai-kit) that adds DeFi position tracking, P&L calculation, risk analysis, and rebalancing suggestions to your Claude Code workflow.

---

## Problem Statement

Solana DeFi power users often spread positions across multiple protocols — concentrated liquidity on Orca and Raydium, lending on Kamino, staking on Marinade and Jito. Tracking these positions manually is tedious, error-prone, and risky. Position Manager solves this by providing automated, intelligent position analysis, risk monitoring, and rebalancing suggestions directly in your Claude Code workflow.

**Who it's for:** DeFi LPs, yield farmers, and portfolio managers running concentrated liquidity, lending, or staking strategies on Solana who want programmatic position intelligence without building custom dashboards.

## Prerequisites

| Requirement | Details |
|-------------|---------|
| [solana-ai-kit](https://github.com/solanabr/solana-ai-kit) | Base framework — must be installed first |
| Helius API key | RPC access + position data fetching ([get one here](https://helius.dev)) |
| Birdeye API key | Price data for valuations and P&L ([get one here](https://birdeye.so)) |

## Environment Setup

Copy `.env.example` to `.env` and fill in your API keys:

```bash
cp .env.example .env
```

See the [Environment Variables](#environment-variables) section in CLAUDE.md for the full list of configuration options.

## Features

| Feature | Description |
|---------|-------------|
| 📊 Position Analysis | View all DeFi positions across protocols with current values |
| 💰 P&L Tracking | Calculate realized and unrealized profit/loss with fee income |
| 🛡️ Risk Assessment | IL, liquidation, concentration, and protocol risk scoring |
| 🔄 Rebalance Suggestions | Actionable rebalancing with cost-benefit analysis |
| 📝 Trade Journal | Structured logging of every DeFi action for analysis |

## Skills

| Skill | Description | Commands |
|-------|-------------|----------|
| `position-analyst` | Core position analysis and tracking | `/analyze-positions`, `/track-pnl` |
| `risk-manager` | Risk assessment and monitoring | `/check-risk` |
| `rebalance-advisor` | Rebalancing and position optimization | `/suggest-rebalance`, `/open-position` |
| `portfolio-analyst` | Portfolio analytics and allocation | `/analyze-positions` (portfolio view) |

## Agents

| Agent | Role | Description |
|-------|------|-------------|
| `position-analyst` | Analysis | Fetches and analyzes DeFi positions across protocols |
| `risk-manager` | Risk | Evaluates position risks and generates alerts |
| `rebalance-advisor` | Optimization | Suggests rebalancing and new position parameters |
| `portfolio-analyst` | Analytics | Portfolio-wide analysis, allocation, and diversification |

## Commands

| Command | Description |
|---------|-------------|
| `/analyze-positions [wallet]` | Analyze all DeFi positions — overview, values, risk status |
| `/track-pnl [wallet] [--period 30d]` | Track P&L with cost basis and fee income |
| `/check-risk [wallet] [--alert-level high]` | Risk analysis: IL, liquidation, concentration |
| `/suggest-rebalance [wallet]` | Rebalancing suggestions with cost-benefit |
| `/open-position [protocol] [pair]` | Guide for opening new positions with risk assessment |

## Supported Protocols

| Protocol | Type | Risk Level |
|----------|------|------------|
| Raydium CLMM | Concentrated Liquidity | Medium |
| Orca Whirlpool | Concentrated Liquidity | Medium |
| Meteora DLMM | Concentrated Liquidity | Medium-High |
| Kamino | Lending/Borrowing | Low-Medium |
| Marginfi | Lending/Borrowing | Low-Medium |
| Solend | Lending/Borrowing | Low-Medium |
| Marinade | Liquid Staking | Low |
| Jito | Liquid Staking + MEV | Low |
| Sanctum | Liquid Staking | Low |
| Drift | Perpetual Futures | High |

---

## Installation

### Automatic (Recommended)

```bash
# Clone this repository
git clone https://github.com/solanabr/position-manager-skill.git
cd position-manager-skill

# Run the installer
./install.sh

# Or with auto-confirm
./install.sh -y
```

The installer will:
1. Detect your `solana-ai-kit` installation
2. Copy the skill to `.claude/skills/ext/position-manager/`
3. Copy commands to `.claude/commands/`
4. Copy agents to `agents/`
5. Copy rules to `.claude/rules/`

### Manual

```bash
# Assuming solana-ai-kit is at ~/solana-ai-kit

# Copy skill
cp -r skill/ ~/solana-ai-kit/.claude/skills/ext/position-manager/

# Copy commands
cp commands/*.md ~/solana-ai-kit/.claude/commands/

# Copy agents
cp agents/*.md ~/solana-ai-kit/agents/

# Copy rules
cp rules/*.md ~/solana-ai-kit/.claude/rules/
```

---

## Usage Examples

### Analyze Your Positions

```
> /analyze-positions

Fetching positions for wallet abc123...
┌─────────────┬──────────┬────────────┬──────────┬──────────┐
│ Protocol    │ Type     │ Value (SOL)│ P&L      │ Risk     │
├─────────────┼──────────┼────────────┼──────────┼──────────┤
│ Raydium     │ CLMM     │ 45.2       │ +12.3%   │ ⚠️ Range │
│ Kamino      │ Lending  │ 100.0      │ +5.1%    │ ✅ Safe  │
│ Marinade    │ Staking  │ 50.0       │ +6.8%    │ ✅ Safe  │
├─────────────┼──────────┼────────────┼──────────┼──────────┤
│ TOTAL       │          │ 195.2      │ +7.4%    │          │
└─────────────┴──────────┴────────────┴──────────┴──────────┘
```

### Check Risk

```
> /check-risk

🛡️ Risk Analysis
━━━━━━━━━━━━━━━━━━━━━
Overall Risk Score: 45/100 ⚠️ Medium

🔴 Orca SOL/USDC — IL at 8.2%, out of range
⚠️ Kamino health factor: 1.6
✅ Marinade, Raydium — healthy
```

### Track P&L

```
> /track-pnl --period 30d

📊 P&L Report — Last 30 Days
━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Total Invested:  150.0 SOL
Current Value:   161.3 SOL
Total P&L:       +11.3 SOL (+7.5%)
Fees Earned:     8.2 SOL
```

---

## Default Tech Stack

> **Primary language:** TypeScript. Python examples and utilities are supplementary and optional — all core logic and agent implementations are TypeScript.

| Layer | Technology |
|-------|------------|
| Blockchain | Solana |
| Language | TypeScript |
| Precision | decimal.js |
| Price Data | Birdeye, Jupiter |
| Position Data | Helius, Protocol APIs |
| Transactions | @solana/web3.js |

---

## Repository Structure

```
position-manager/
├── agents/                    # Agent definitions
│   ├── position-analyst.md    # Analysis agent
│   ├── risk-manager.md        # Risk assessment agent
│   ├── rebalance-advisor.md   # Rebalancing agent
│   └── portfolio-analyst.md   # Portfolio analytics agent
├── commands/                  # Slash commands
│   ├── analyze-positions.md   # Position overview
│   ├── track-pnl.md           # P&L tracking
│   ├── check-risk.md          # Risk analysis
│   ├── suggest-rebalance.md   # Rebalancing suggestions
│   └── open-position.md       # New position guide
├── rules/                     # Claude Code rules
│   └── defi-calculations.md   # Calculation standards
├── skill/                     # Skill definition
│   └── SKILL.md               # Core skill instructions
├── templates/                 # Data templates
│   ├── position-tracker.md    # Position schema
│   └── trade-journal.md       # Trade journal template
├── install.sh                 # Installer script
├── README.md                  # This file
├── CLAUDE.md                  # Claude/Codex config
└── LICENSE                    # MIT License
```

---

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

### Development

```bash
# Test a command locally
# Add the skill to your workspace and run commands in Claude Code
```

### Guidelines

- Follow the calculation standards in `rules/defi-calculations.md`
- Use `decimal.js` for all financial math
- Always handle slippage in swap calculations
- Include risk assessment in all position operations
- Add templates for new data structures

---

## License

MIT License — see [LICENSE](LICENSE) for details.

---

## Marketplace

This skill includes a `marketplace.json` manifest for discovery in the solana-ai-kit skill marketplace. See the file for metadata, versioning, and dependency declarations.

---

Built with ❤️ by [Superteam Brazil](https://superteam.fun)
