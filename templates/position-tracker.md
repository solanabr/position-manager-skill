---
description: JSON schema and template for tracking DeFi positions
---

# Position Tracker Template

Use this schema when recording and tracking DeFi positions.

## Position Schema

```json
{
  "id": "pos_20260115_raydium_solusdc_001",
  "wallet": "wallet_address_here",
  "protocol": "raydium",
  "type": "clmm",
  "status": "active",

  "tokens": {
    "tokenA": {
      "mint": "So11111111111111111111111111111111111111112",
      "symbol": "SOL",
      "amount": "25000000000",
      "decimals": 9
    },
    "tokenB": {
      "mint": "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      "symbol": "USDC",
      "amount": "3500000000",
      "decimals": 6
    }
  },

  "entry": {
    "date": "2026-01-15T10:30:00Z",
    "price": {
      "tokenA_usd": 140.00,
      "tokenB_usd": 1.00
    },
    "total_value_usd": 7000.00,
    "cost_basis_sol": 50.0,
    "tx_hash": "5abc...def"
  },

  "current": {
    "date": "2026-01-20T10:30:00Z",
    "price": {
      "tokenA_usd": 142.00,
      "tokenB_usd": 1.00
    },
    "total_value_usd": 7120.00,
    "current_value_sol": 50.14
  },

  "range": {
    "lower_tick": -10000,
    "upper_tick": 10000,
    "lower_price": 130.00,
    "upper_price": 155.00,
    "in_range": true,
    "utilization": 0.48
  },

  "fees": {
    "total_earned_usd": 310.00,
    "total_earned_sol": 2.18,
    "fee_apr": 0.42,
    "last_claim": "2026-01-19T10:30:00Z"
  },

  "pnl": {
    "unrealized_usd": 120.00,
    "unrealized_sol": 0.85,
    "realized_fees_usd": 310.00,
    "realized_fees_sol": 2.18,
    "total_return_pct": 6.14
  },

  "risk": {
    "il_pct": -1.2,
    "health_factor": null,
    "risk_score": 35,
    "alerts": [],
    "last_checked": "2026-01-20T10:30:00Z"
  },

  "metadata": {
    "pool_address": "pool_pubkey_here",
    "position_address": "position_pda_here",
    "nft_mint": "nft_mint_if_applicable",
    "notes": "Manual entry, conservative range"
  }
}
```

## Position Types

| Type | Description | Key Fields |
|------|-------------|------------|
| `clmm` | Concentrated liquidity (Raydium, Orca) | range, fees |
| `amm` | Standard AMM pool | pool_share |
| `lending` | Borrow/lend (Kamino, Marginfi) | health_factor, borrow |
| `staking` | Liquid staking (Marinade, Jito) | exchange_rate |
| `perps` | Perpetual futures (Drift) | leverage, funding |

## Status Values

- `active` — Position is open and earning/accruing
- `out_of_range` — CLMM position no longer earning fees
- `at_risk` — Lending position near liquidation
- `closed` — Position fully closed
- `partially_closed` — Some capital withdrawn

## Tracking Workflow

1. **Open**: Create position record with entry data
2. **Update**: Refresh current values and risk metrics periodically
3. **Claim**: Record fee claims and rewards
4. **Close**: Update final values and calculate realized P&L
