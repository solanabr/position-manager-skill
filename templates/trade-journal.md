---
description: Template for journaling DeFi actions and decisions
---

# Trade Journal Template

Record every DeFi action for analysis, learning, and tax purposes.

## Journal Entry Schema

```json
{
  "id": "journal_20260115_001",
  "date": "2026-01-15T10:30:00Z",
  "action": "open_position",

  "protocol": "raydium",
  "type": "clmm",
  "pair": "SOL/USDC",

  "details": {
    "side": "provide_liquidity",
    "tokenA_amount": "25.0 SOL",
    "tokenB_amount": "3500.0 USDC",
    "total_value_usd": 7000.00,
    "price_at_entry": 140.00,
    "range": {
      "lower": 130.00,
      "upper": 155.00
    }
  },

  "costs": {
    "tx_fee_sol": 0.000005,
    "slippage_pct": 0.12,
    "platform_fee": 0.0
  },

  "tx_hash": "5abc...def",
  "block": 245000000,

  "reasoning": "SOL showing strong support at $135. Range captures key levels with good fee APR. Expecting sideways movement next 2 weeks.",

  "outcome": {
    "status": "pending",
    "exit_date": null,
    "exit_value_usd": null,
    "realized_pnl_usd": null,
    "total_fees_earned_usd": null,
    "duration_days": null
  },

  "lessons": null,

  "tags": ["clmm", "sol", "stable-pair", "medium-risk"]
}
```

## Action Types

| Action | Description |
|--------|-------------|
| `open_position` | New DeFi position opened |
| `close_position` | Position fully closed |
| `partial_close` | Partial withdrawal |
| `rebalance` | Range/parameter adjustment |
| `add_collateral` | Increase lending collateral |
| `repay_borrow` | Reduce borrow amount |
| `claim_rewards` | Claim fee/reward tokens |
| `swap` | Token swap (standalone) |
| `bridge` | Cross-chain transfer |

## Journal Workflow

1. **Before action**: Record reasoning, risk assessment, expected outcome
2. **During action**: Capture tx hash, costs, actual amounts
3. **After action**: Update outcome, record actual vs expected, note lessons

## Example Entry

```markdown
## 2026-01-15 — Open Raydium SOL/USDC CLMM

**Action**: Open position
**Protocol**: Raydium CLMM
**Pair**: SOL/USDC
**Amount**: 25 SOL + 3,500 USDC ($7,000)

**Reasoning**: SOL consolidating at $140. Wide range ($130-$155) for
safety. Raydium offering 42% base APR + 8% RAY incentives. Good
risk/reward for 2-week timeframe.

**Risk Assessment**: IL risk medium (20% range). SC risk low (audited).
Market risk moderate (SOL volatility).

**Transaction**: `5abc...def`
**Cost**: 0.005 SOL + 0.12% slippage

**Expected**: ~47% APR, $208/month
**Break-even**: 3 days

---
*Update after close:*
**Exit date**: 2026-01-29
**Exit value**: $7,245
**Fees earned**: $185
**Total P&L**: +$430 (+6.1%)
**Duration**: 14 days
**Annualized**: ~79% APR

**Lessons**: Position performed above expectations. Range was appropriate
for the consolidation period. Should have allocated more capital given
the favorable conditions.
```

## Tags Reference

- **Risk**: `low-risk`, `medium-risk`, `high-risk`
- **Strategy**: `yield`, `directional`, `hedge`, `arb`
- **Asset**: `sol`, `btc`, `eth`, `stable`
- **Protocol**: `raydium`, `orca`, `kamino`, `marginfi`, `drift`
