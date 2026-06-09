---
description: Portfolio analytics: Sharpe/Sortino ratios, drawdown, correlation, performance attribution
---

# Portfolio Analytics for DeFi Position Management

This reference covers portfolio-level metrics, risk measures, and performance analysis for Solana DeFi positions.

## Portfolio-Level Metrics

### Total Portfolio Value
```python
def calculate_total_value(positions: list[dict], prices: dict[str, float]) -> float:
    """Sum the USD value of all positions."""
    total = 0.0
    for pos in positions:
        if pos["type"] == "lp":
            # LP position value = token_a_amount * price_a + token_b_amount * price_b
            val = pos["token_a_amount"] * prices[pos["token_a"]]
            val += pos["token_b_amount"] * prices[pos["token_b"]]
        elif pos["type"] == "lending":
            val = pos["supplied_amount"] * prices[pos["asset"]]
        elif pos["type"] == "staking":
            val = pos["staked_amount"] * prices[pos["lst_token"]]
        total += val
    return total
```

### Allocation Breakdown
Three dimensions to analyze:
- **By asset**: percentage in SOL, USDC, mSOL, etc.
- **By protocol**: percentage on Orca, Raydium, Kamino, etc.
- **By strategy**: percentage in LP, lending, staking, leveraged, etc.

```python
def allocation_breakdown(positions: list[dict], prices: dict) -> dict:
    by_asset, by_protocol, by_strategy = {}, {}, {}
    total = calculate_total_value(positions, prices)
    for pos in positions:
        value = pos_value(pos, prices)
        # By asset
        for asset in pos_assets(pos):
            by_asset[asset] = by_asset.get(asset, 0) + value / len(pos_assets(pos))
        # By protocol
        by_protocol[pos["protocol"]] = by_protocol.get(pos["protocol"], 0) + value
        # By strategy
        by_strategy[pos["type"]] = by_strategy.get(pos["type"], 0) + value
    return {
        "by_asset": {k: v/total for k, v in by_asset.items()},
        "by_protocol": {k: v/total for k, v in by_protocol.items()},
        "by_strategy": {k: v/total for k, v in by_strategy.items()},
    }
```

## Risk-Adjusted Returns

### Sharpe Ratio
Measures excess return per unit of total volatility.
```python
import numpy as np

def sharpe_ratio(returns: list[float], risk_free_rate: float = 0.04/365) -> float:
    """Daily returns in, annualized Sharpe out."""
    excess = np.array(returns) - risk_free_rate
    if np.std(excess) == 0:
        return 0.0
    return (np.mean(excess) / np.std(excess)) * np.sqrt(365)
```

### Sortino Ratio
Uses only downside deviation — penalizes negative returns, not upside volatility.
```python
def sortino_ratio(returns: list[float], risk_free_rate: float = 0.04/365) -> float:
    excess = np.array(returns) - risk_free_rate
    downside = excess[excess < 0]
    if len(downside) == 0 or np.std(downside) == 0:
        return float('inf')
    return (np.mean(excess) / np.std(downside)) * np.sqrt(365)
```

### Calmar Ratio
Annualized return divided by maximum drawdown.
```python
def calmar_ratio(total_return_annualized: float, max_drawdown: float) -> float:
    if max_drawdown == 0:
        return float('inf')
    return total_return_annualized / abs(max_drawdown)
```

## Drawdown Analysis

```python
def drawdown_analysis(equity_curve: list[float]) -> dict:
    """Returns max drawdown, current drawdown, and drawdown duration."""
    peak = equity_curve[0]
    max_dd = 0.0
    max_dd_duration = 0
    current_dd_duration = 0
    current_dd = 0.0

    for i, val in enumerate(equity_curve):
        if val > peak:
            peak = val
            current_dd_duration = 0
        else:
            current_dd_duration += 1
            dd = (peak - val) / peak
            if dd > max_dd:
                max_dd = dd
                max_dd_duration = current_dd_duration
            current_dd = dd

    return {
        "max_drawdown": max_dd,
        "max_drawdown_duration_days": max_dd_duration,
        "current_drawdown": current_dd,
        "current_drawdown_duration_days": current_dd_duration,
    }
```

## Correlation Analysis

Track correlation between positions to understand diversification.
```python
import numpy as np

def position_correlations(position_returns: dict[str, list[float]]) -> dict:
    """position_returns: {position_id: [daily_returns]}"""
    ids = list(position_returns.keys())
    matrix = np.array([position_returns[p] for p in ids])
    corr = np.corrcoef(matrix)
    return {
        "positions": ids,
        "correlation_matrix": corr.tolist(),
        "avg_correlation": (corr.sum() - len(ids)) / (len(ids) * (len(ids) - 1)),
    }
```

Key insight: LP positions in correlated pairs (e.g., SOL/mSOL) behave very differently from uncorrelated pairs (SOL/USDC).

## Benchmark Comparison

Compare portfolio performance against simple strategies:
- **Hold SOL**: buy and hold, no activity
- **SOL staking**: ~6-7% APY via Marinade/Jito
- **Stablecoin lending**: ~5-10% APY on Kamino/Solend
- **50/50 SOL+USDC hold**: no LP, just hold

```python
def benchmark_comparison(portfolio_return: float, period_days: int) -> dict:
    benchmarks = {
        "sol_hold": 0.0,  # fill from price data
        "sol_staking": 0.065 * period_days / 365,
        "stablecoin_lending": 0.08 * period_days / 365,
    }
    return {k: portfolio_return - v for k, v in benchmarks.items()}
```

## Performance Attribution

Determine which positions drive returns:
```python
def performance_attribution(positions: list[dict], prices_start: dict, prices_end: dict) -> list[dict]:
    results = []
    for pos in positions:
        val_start = pos_value(pos, prices_start)
        val_end = pos_value(pos, prices_end)
        pnl = val_end - val_start
        results.append({
            "position": pos["id"],
            "protocol": pos["protocol"],
            "pnl_usd": pnl,
            "pnl_pct": pnl / val_start if val_start > 0 else 0,
        })
    return sorted(results, key=lambda x: x["pnl_usd"], reverse=True)
```

## Time-Weighted vs Money-Weighted Returns

- **Time-weighted (TWR)**: eliminates effect of deposits/withdrawals. Best for evaluating strategy.
- **Money-weighted (MWR/IRR)**: reflects actual investor experience including timing.

```python
def time_weighted_return(sub_period_returns: list[float]) -> float:
    """Geometric linking of sub-period returns."""
    cumulative = 1.0
    for r in sub_period_returns:
        cumulative *= (1 + r)
    return cumulative - 1

def money_weighted_return(cashflows: list[tuple[float, float]]) -> float:
    """cashflows: [(amount, day_number)], negative = outflow. Use IRR solver."""
    from scipy.optimize import brentq
    def npv(r):
        return sum(cf / (1 + r) ** (day / 365) for cf, day in cashflows)
    return brentq(npv, -0.99, 10.0)
```

## Volatility Analysis

```python
def position_volatility(returns: list[float], annualize: bool = True) -> float:
    std = np.std(returns)
    return std * np.sqrt(365) if annualize else std
```

LP positions typically have lower volatility than holding the volatile asset alone due to automatic rebalancing.

## Rebalancing Impact Analysis

Track value before and after rebalancing to measure impact:
```python
def rebalancing_impact(before_value: float, after_value: float, gas_cost: float) -> dict:
    slippage = before_value - after_value - gas_cost
    return {
        "value_before": before_value,
        "value_after": after_value,
        "gas_cost": gas_cost,
        "slippage_loss": slippage,
        "net_impact_pct": (after_value - before_value) / before_value,
    }
```

## Yield Tracking

```python
def yield_analysis(position: dict, expected_apy: float, days_held: int) -> dict:
    actual_yield = position["fees_earned"] + position.get("rewards_earned", 0)
    principal = position["initial_value"]
    actual_apy = (actual_yield / principal) * (365 / days_held) if days_held > 0 else 0
    return {
        "expected_apy": expected_apy,
        "actual_apy": actual_apy,
        "yield_gap": actual_apy - expected_apy,
        "total_yield_usd": actual_yield,
    }
```

## Capital Efficiency

```python
def capital_efficiency(total_return: float, avg_capital_deployed: float) -> float:
    """Return per dollar deployed (annualized)."""
    return total_return / avg_capital_deployed if avg_capital_deployed > 0 else 0
```

## Dashboard Data Schema

```json
{
  "portfolio_summary": {
    "total_value_usd": 45000.00,
    "total_pnl_usd": 3200.00,
    "total_pnl_pct": 7.65,
    "positions_count": 5,
    "last_updated": "2026-06-19T12:00:00Z"
  },
  "allocations": {
    "by_asset": {"SOL": 0.45, "USDC": 0.30, "mSOL": 0.25},
    "by_protocol": {"orca": 0.40, "kamino": 0.35, "marinade": 0.25},
    "by_strategy": {"lp": 0.40, "lending": 0.35, "staking": 0.25}
  },
  "risk_metrics": {
    "sharpe_ratio": 1.82,
    "sortino_ratio": 2.45,
    "max_drawdown": -0.12,
    "current_drawdown": -0.03,
    "portfolio_volatility": 0.35,
    "avg_correlation": 0.42
  },
  "performance": {
    "total_return_pct": 7.65,
    "benchmark_sol_hold": 5.20,
    "benchmark_staking": 4.10,
    "alpha_vs_sol": 2.45,
    "best_position": {"id": "orca-sol-usdc", "pnl_pct": 12.3},
    "worst_position": {"id": "ray-sol-meme", "pnl_pct": -4.1}
  },
  "positions": [
    {
      "id": "orca-sol-usdc",
      "protocol": "orca",
      "type": "lp",
      "tokens": ["SOL", "USDC"],
      "value_usd": 18000.00,
      "pnl_usd": 2200.00,
      "pnl_pct": 13.9,
      "fees_earned_usd": 1800.00,
      "apy_actual": 28.5,
      "in_range": true,
      "range_utilization": 0.72
    }
  ]
}
```

## Key Formulas Quick Reference

| Metric | Formula |
|--------|---------|
| Sharpe | (mean_excess / std) × √365 |
| Sortino | (mean_excess / downside_std) × √365 |
| Calmar | annualized_return / max_drawdown |
| TWR | ∏(1 + rᵢ) - 1 |
| IL (constant product) | 2√(price_ratio) / (1 + price_ratio) - 1 |
| IL (concentrated) | amplified by leverage factor based on range width |