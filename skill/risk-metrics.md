---
description: DeFi risk metrics: impermanent loss, liquidation risk, concentration analysis, protocol risk scoring
---

# DeFi Risk Metrics for Solana

## Overview

Comprehensive risk assessment framework for Solana DeFi positions across lending, liquidity provision, and staking strategies.

---

## 1. Impermanent Loss (IL)

### 1.1 Standard AMM IL Formula

For a 50/50 constant-product AMM pool:

```
IL = 2 * sqrt(price_ratio) / (1 + price_ratio) - 1

Where price_ratio = current_price / entry_price
```

**Example IL values for standard AMM:**

| Price Change | IL % |
|---|---|
| ±25% | -0.6% |
| ±50% | -2.0% |
| ±75% | -3.8% |
| ±100% (2x) | -5.7% |
| ±200% (3x) | -13.4% |
| ±400% (5x) | -25.5% |

### 1.2 Concentrated Liquidity (CLMM) IL

CLMM IL is amplified by the concentration factor. Narrower tick ranges amplify both fees AND IL.

```
CLMM_IL ≈ Standard_IL * Concentration_Factor

Concentration_Factor ≈ 1 / (sqrt(upper_tick) - sqrt(lower_tick)) * (sqrt(P_entry) * (sqrt(P_upper) - sqrt(P_lower)))
```

**Key insight:** A position concentrated 4x earns ~4x fees but also suffers ~4x IL. The net benefit depends on whether fee income outpaces amplified IL.

**Visual:**
```
Fee APR vs IL (schematic)

Narrow range:  ████████████  High fees, High IL
Medium range:  ████████      Moderate fees, Moderate IL
Full range:    ████          Low fees, Low IL

Net P&L depends on volume and price movement magnitude.
```

### 1.3 IL Calculation Code

**TypeScript:**
```typescript
import Decimal from 'decimal.js';
Decimal.set({ precision: 30 });

function calculateIL(entryPrice: Decimal, currentPrice: Decimal): Decimal {
  const ratio = currentPrice.div(entryPrice);
  const sqrtRatio = ratio.sqrt();
  return sqrtRatio.mul(2).div(ratio.add(1)).sub(1);
}

function clmmIL(
  entryPrice: Decimal,
  currentPrice: Decimal,
  lowerTick: Decimal,
  upperTick: Decimal
): Decimal {
  const sqrtL = lowerTick.sqrt();
  const sqrtU = upperTick.sqrt();

  // Out of range check
  if (currentPrice.lt(lowerTick) || currentPrice.gt(upperTick)) {
    return new Decimal(-1); // Fully concentrated in single asset
  }

  const standardIL = calculateIL(entryPrice, currentPrice);
  const concentration = new Decimal(1).div(sqrtU.sub(sqrtL));
  return standardIL.mul(concentration);
}
```

**Python:**
```python
import math

def impermanent_loss(entry_price: float, current_price: float) -> float:
    ratio = current_price / entry_price
    return 2 * math.sqrt(ratio) / (1 + ratio) - 1

def clmm_il(entry_price, current_price, lower_price, upper_price):
    """IL for concentrated liquidity position."""
    if current_price < lower_price or current_price > upper_price:
        # Out of range: position is 100% one asset
        return impermanent_loss(entry_price, 
            lower_price if current_price < lower_price else upper_price)
    
    sqrt_p = math.sqrt(current_price)
    sqrt_l = math.sqrt(lower_price)
    sqrt_u = math.sqrt(upper_price)
    
    base_il = impermanent_loss(entry_price, current_price)
    concentration = 1 / (sqrt_u - sqrt_l)
    return base_il * concentration
```

---

## 2. Liquidation Risk

### 2.1 Health Factor

```
Health Factor = (Collateral Value * Liquidation Threshold) / Borrowed Value

Safe:           HF > 2.0
Caution:        HF 1.5 - 2.0
Danger:         HF 1.2 - 1.5
Critical:       HF 1.0 - 1.2
Liquidation:    HF ≤ 1.0
```

### 2.2 Protocol-Specific Parameters

| Protocol | Type | Liquidation Threshold | Liquidation Penalty | Min HF |
|---|---|---|---|---|
| Solend | Lending | 50-90% (asset dependent) | 5-10% | 1.0 |
| Marginfi | Lending | 70-90% | 5% | 1.0 |
| Kamino | Lending | 75-85% | 5% | 1.0 |
| Drift | Perps | 80-90% | 5% | 1.0 |

### 2.3 Liquidation Distance

```python
def liquidation_distance(
    collateral_value: float,
    collateral_weight: float,
    borrow_value: float,
    price_drop_pct: float = 0.0
) -> float:
    """Calculate how much price can drop before liquidation."""
    current_hf = (collateral_value * collateral_weight) / borrow_value
    # Price drop reduces collateral value proportionally
    max_drop = 1 - (1 / (current_hf * collateral_weight))
    return max_drop
```

---

## 3. Concentration Risk

### 3.1 Position Overlap Analysis

Identify correlated exposure across positions:

```
Portfolio Exposure Matrix:
             SOL    USDC   ETH    JTO    BONK
Position 1:  60%    40%    -      -      -
Position 2:  50%    -      50%    -      -
Position 3:  -      80%    -      20%    -
Position 4:  100%   -      -      -      -
─────────────────────────────────────────────
Net:          55%    30%    12.5%  5%     0%
```

### 3.2 Correlation Matrix

```
Pair Correlation (30-day rolling):
       SOL   ETH   JTO   BONK
SOL    1.0   0.75  0.60  0.85
ETH    0.75  1.0   0.55  0.65
JTO    0.60  0.55  1.0   0.70
BONK   0.85  0.65  0.70  1.0

High correlation (>0.7) = concentrated risk
```

### 3.3 Diversification Score

```python
def diversification_score(weights: list[float], correlations: list[list[float]]) -> float:
    """0 = fully concentrated, 100 = maximally diversified."""
    n = len(weights)
    portfolio_variance = sum(
        weights[i] * weights[j] * correlations[i][j]
        for i in range(n) for j in range(n)
    )
    max_variance = sum(w**2 for w in weights)  # if all corr = 1
    return max(0, (1 - portfolio_variance / max_variance)) * 100
```

---

## 4. Protocol Risk

### 4.1 Risk Factors

| Factor | Weight | Description |
|---|---|---|
| Smart Contract Age | 15% | Time since deployment, audit history |
| TVL Stability | 10% | Consistent TVL vs sudden drops |
| Audit Coverage | 20% | Number/quality of audits |
| Admin Key Risk | 15% | Multisig config, timelock duration |
| Oracle Dependency | 15% | Oracle diversity, manipulation resistance |
| Upgrade Mechanism | 10% | Governance-controlled vs immutable |
| Historical Exploits | 15% | Past incidents and response quality |

### 4.2 Protocol Risk Scores (Reference)

| Protocol | Score (0-100) | Notes |
|---|---|---|
| Marinade | 85 | Audited, established, decentralized |
| Orca | 82 | Audited, active development |
| Raydium | 78 | Audited, some centralization concerns |
| Solend | 75 | Audited, had oracle incident 2022 |
| Marginfi | 70 | Newer, growing TVL |
| Meteora | 68 | Newer, DLMM innovation |
| Kamino | 72 | Built on Solend infrastructure |

---

## 5. Slippage Impact

### 5.1 Effective Price vs Quoted Price

```
Slippage = (Executed Price - Quoted Price) / Quoted Price * 100

Acceptable:  < 0.5%
Moderate:    0.5% - 2%
High:        2% - 5%
Extreme:     > 5%
```

### 5.2 Sandwich Attack Exposure

```
Risk Factors:
- Large trade size relative to pool liquidity
- Wide slippage tolerance set
- Public mempool visibility (Solana uses local fee markets, reduced risk)
- High MEV activity on the pair

Mitigation:
- Use Jupiter aggregator with built-in protection
- Set tight slippage (0.5-1%)
- Split large trades
- Use priority fees for faster inclusion
```

---

## 6. Exposure Analysis

### 6.1 Per-Asset Breakdown

```json
{
  "exposure_by_asset": {
    "SOL": { "value_usd": 5000, "pct": 45.5, "source": ["LP-ORCA", "LEND-SOLEND"] },
    "USDC": { "value_usd": 3000, "pct": 27.3, "source": ["LP-ORCA", "LP-RAYDIUM"] },
    "ETH": { "value_usd": 2000, "pct": 18.2, "source": ["LP-RAYDIUM"] },
    "JTO": { "value_usd": 1000, "pct": 9.0, "source": ["STAKE-JTO"] }
  }
}
```

### 6.2 Per-Protocol Breakdown

```
Protocol Concentration Limit: 50% max per protocol
Current: Orca 40%, Solend 35%, Raydium 25% ✓
```

### 6.3 Per-Strategy Breakdown

```
Strategy         Allocation   Risk Level   Expected APR
─────────────────────────────────────────────────────────
LP (CLMM)        40%          High         15-50%
LP (Standard)    15%          Medium       8-15%
Lending          25%          Low-Medium   5-10%
Staking          15%          Low          6-8%
Reserve          5%           None         0%
```

---

## 7. Risk Scoring Methodology

### 7.1 Composite Risk Score (0-100)

```
Risk Score = w1*IL_Risk + w2*Liquidation_Risk + w3*Concentration_Risk 
           + w4*Protocol_Risk + w5*Slippage_Risk

Weights:
  IL_Risk:           25%
  Liquidation_Risk:  25%
  Concentration_Risk: 20%
  Protocol_Risk:     15%
  Slippage_Risk:     15%

Score Interpretation:
  0-25:   Low Risk (conservative portfolio)
  26-50:  Moderate Risk (balanced approach)
  51-75:  High Risk (aggressive strategy)
  76-100: Very High Risk (degen territory)
```

### 7.2 Individual Risk Calculations

```python
def il_risk(position) -> float:
    """0-100 score based on IL exposure."""
    concentration = position.concentration_factor  # 1 = full range
    vol_estimate = position.asset_volatility_30d
    return min(100, concentration * vol_estimate * 50)

def liquidation_risk(position) -> float:
    """0-100 score based on health factor."""
    if position.health_factor is None:
        return 0
    if position.health_factor > 2.0:
        return 10
    elif position.health_factor > 1.5:
        return 30
    elif position.health_factor > 1.2:
        return 60
    elif position.health_factor > 1.05:
        return 85
    return 100

def concentration_risk(portfolio) -> float:
    """0-100 score based on diversification."""
    hhi = sum((pct/100)**2 for pct in portfolio.asset_weights.values())
    return min(100, hhi * 200)  # HHI of 0.5 = score of 100
```

---

## 8. Alerts Configuration

### 8.1 Alert Types

| Alert | Trigger | Priority |
|---|---|---|
| IL Threshold | IL > configured % of position value | Medium |
| Liquidation Proximity | HF < 1.5 | Critical |
| Out of Range | CLMM price outside tick range | High |
| Price Deviation | Asset moves >10% in 1h | Medium |
| Protocol Anomaly | TVL drop >20% in 24h | High |
| Oracle Staleness | Oracle price not updated >5min | Critical |

### 8.2 Alert Configuration

```yaml
alerts:
  il_threshold:
    warning: 2%    # IL exceeds 2% of position value
    critical: 5%
  liquidation:
    warning_hf: 1.5
    critical_hf: 1.2
  out_of_range:
    enabled: true
    check_interval: 60s  # 1 minute on Solana
  price_deviation:
    threshold_pct: 10
    timeframe: 1h
```

---

## 9. Stress Testing

### 9.1 What-If Scenarios

| Scenario | SOL Drop | IL Impact | Liquidation Risk | Portfolio Impact |
|---|---|---|---|---|
| Mild Correction | -20% | -0.6% (standard) | Low if HF > 1.8 | -8% |
| Bear Market | -50% | -2.0% (standard) | Medium if leveraged | -22% |
| Black Swan | -80% | -5.7% (standard) | High for leveraged | -45% |
| Flash Crash | -30% in 1h | Minimal | High (oracle lag) | -15% |

### 9.2 Oracle Failure Impact

```
If price oracle fails:
1. Lending protocols freeze (no new borrows/liquidations)
2. CLMM positions continue earning fees at last known price
3. Perpetual DEX positions may be forcibly closed
4. Recovery depends on oracle redundancy (Pyth vs Switchboard)
```

### 9.3 Stress Test Code

```python
def stress_test_portfolio(positions: list, scenarios: dict) -> dict:
    results = {}
    for scenario_name, params in scenarios.items():
        total_impact = 0
        for pos in positions:
            il = calculate_il_after_move(pos, params['price_changes'])
            liq_risk = check_liquidation(pos, params['price_changes'])
            total_impact += il + liq_risk
        results[scenario_name] = {
            'total_impact_usd': total_impact,
            'impact_pct': total_impact / portfolio_value * 100
        }
    return results
```

---

## 10. Reference Data

### Typical IL Ranges by Price Movement

| Price Move | 50/50 AMM IL | 4x CLMM IL | 8x CLMM IL |
|---|---|---|---|
| ±10% | -0.1% | -0.4% | -0.8% |
| ±25% | -0.6% | -2.4% | -4.8% |
| ±50% | -2.0% | -8.0% | -16.0% |
| ±100% | -5.7% | -22.8% | -45.6% |

### Solana-Specific Considerations

- Transaction fees: ~$0.00025 per tx (negligible for rebalancing)
- Slot time: ~400ms (fast confirmation)
- Network congestion: can spike during memecoin surges
- Jito MEV tips: additional cost for priority inclusion
- Jupiter routing: best execution across all Solana DEXs

---

## 11. Risk Dashboard Data Schema

```typescript
interface RiskDashboard {
  portfolio_risk_score: number;        // 0-100
  total_value_usd: number;
  positions: PositionRisk[];
  alerts: Alert[];
  stress_test_results: StressTestResult[];
  exposure: {
    by_asset: Record<string, number>;
    by_protocol: Record<string, number>;
    by_strategy: Record<string, number>;
  };
  updated_at: string;  // ISO timestamp
}

interface PositionRisk {
  id: string;
  protocol: string;
  strategy: string;
  value_usd: number;
  il_current: number;          // current IL %
  il_risk_score: number;       // 0-100
  health_factor: number | null;
  in_range: boolean | null;    // for CLMM
  risk_score: number;          // composite 0-100
}
```