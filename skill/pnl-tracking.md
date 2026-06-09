---
description: P&L tracking with cost basis methods, fee income, realized/unrealized gains
---

# P&L Tracking for DeFi Positions

## Overview

Comprehensive profit and loss tracking framework for Solana DeFi positions including LP, lending, staking, and perp strategies.

---

## 1. Cost Basis Methods

### 1.1 Supported Methods

| Method | Description | Best For |
|---|---|---|
| **FIFO** | First In, First Out | Simplicity, most common |
| **LIFO** | Last In, First Out | Tax optimization (short-term) |
| **Specific ID** | Choose exact lots sold | Maximum flexibility |
| **Average Cost** | Weighted average of all purchases | Simplicity, many small buys |

### 1.2 Implementation

```python
class CostBasisTracker:
    def __init__(self, method: str = "fifo"):
        self.method = method
        self.lots: list[dict] = []  # {amount, price, timestamp, tx_id}
    
    def add_lot(self, amount: float, price_usd: float, timestamp: str, tx_id: str):
        self.lots.append({
            "amount": amount,
            "price_usd": price_usd,
            "timestamp": timestamp,
            "tx_id": tx_id,
            "remaining": amount
        })
    
    def calculate_cost_basis(self, sell_amount: float) -> list[dict]:
        """Returns lots consumed for the sale."""
        if self.method == "fifo":
            return self._fifo(sell_amount)
        elif self.method == "lifo":
            return self._lifo(sell_amount)
        elif self.method == "average":
            return self._average(sell_amount)
    
    def _fifo(self, sell_amount: float) -> list[dict]:
        consumed = []
        remaining = sell_amount
        for lot in self.lots:
            if remaining <= 0:
                break
            if lot["remaining"] > 0:
                take = min(lot["remaining"], remaining)
                consumed.append({**lot, "amount_used": take})
                lot["remaining"] -= take
                remaining -= take
        return consumed
    
    def _average(self, sell_amount: float) -> list[dict]:
        total_remaining = sum(l["remaining"] for l in self.lots)
        if total_remaining == 0:
            return []
        avg_cost = sum(l["remaining"] * l["price_usd"] for l in self.lots) / total_remaining
        return [{"amount_used": sell_amount, "price_usd": avg_cost}]
```

### 1.3 LP-Specific Cost Basis

For LP positions, cost basis includes:
- Token A deposited (at USD value at deposit time)
- Token B deposited (at USD value at deposit time)
- Minus: tokens received if position is closed at different ratio

```typescript
interface LPCostBasis {
  tokenA: { amount: number; priceAtDeposit: number; valueUsd: number };
  tokenB: { amount: number; priceAtDeposit: number; valueUsd: number };
  totalCostBasisUsd: number;
  depositTxId: string;
  timestamp: string;
}
```

---

## 2. Fee Income Calculation

### 2.1 LP Fees Earned

```python
def calculate_lp_fees(
    initial_value: float,
    current_value: float,
    il: float,
    additional_deposits: float = 0,
    withdrawals: float = 0
) -> float:
    """
    Fee income = current_value - initial_value - additional_deposits 
                + withdrawals + impermanent_loss
    """
    return current_value - initial_value - additional_deposits + withdrawals + il
```

### 2.2 Lending Interest

```python
def calculate_lending_interest(
    principal: float,
    apr: float,
    days_elapsed: float,
    compound_frequency: str = "continuous"
) -> float:
    """Calculate earned interest."""
    if compound_frequency == "continuous":
        return principal * (math.exp(apr * days_elapsed / 365) - 1)
    elif compound_frequency == "daily":
        return principal * ((1 + apr/365)**days_elapsed - 1)
    else:
        return principal * apr * days_elapsed / 365
```

### 2.3 Staking Rewards

```
Staking P&L = (current_staked_value + claimed_rewards_value) 
            - initial_staked_value
            + unclaimed_rewards_value
```

### 2.4 Fee Tracking Per Position

```typescript
interface FeeIncome {
  position_id: string;
  protocol: string;
  fees: {
    lp_fees_usd: number;      // LP swap fees earned
    lending_interest_usd: number;  // Lending yield
    staking_rewards_usd: number;   // Staking rewards
    incentive_rewards_usd: number; // Protocol incentives (JTO, ORCA, etc.)
  };
  total_fees_usd: number;
  period: { start: string; end: string };
}
```

---

## 3. Realized vs Unrealized P&L

### 3.1 Definitions

```
Realized P&L = Gains/losses from closed positions, claimed fees, sold assets
Unrealized P&L = Paper gains/losses on open positions (mark-to-market)

Total P&L = Realized P&L + Unrealized P&L
```

### 3.2 Classification

```python
class PnLClassifier:
    @staticmethod
    def classify(transaction: dict) -> str:
        """
        Classify transaction as realized or unrealized P&L event.
        
        Realized events:
        - Closing an LP position
        - Selling tokens received as rewards
        - Liquidation events
        - Claiming and selling fees
        
        Unrealized events:
        - Opening an LP position
        - Price changes on held tokens
        - Accruing (unclaimed) fees
        """
        tx_type = transaction["type"]
        
        realized_types = [
            "close_position", "swap_sell", "liquidation",
            "claim_and_sell", "withdraw_all"
        ]
        unrealized_types = [
            "open_position", "price_update", "accrue_fee",
            "deposit", "add_liquidity"
        ]
        
        if tx_type in realized_types:
            return "realized"
        elif tx_type in unrealized_types:
            return "unrealized"
        return "unknown"
```

### 3.3 Mark-to-Market for Unrealized P&L

```python
def unrealized_pnl(position, current_prices: dict) -> dict:
    """Calculate unrealized P&L for open position."""
    current_value = position.current_value_usd(current_prices)
    cost_basis = position.total_cost_basis_usd
    accrued_fees = position.accrued_fees_usd(current_prices)
    current_il = position.current_il(current_prices)
    
    return {
        "unrealized_pnl_usd": current_value - cost_basis + accrued_fees,
        "unrealized_pnl_pct": (current_value - cost_basis) / cost_basis * 100,
        "accrued_fees_usd": accrued_fees,
        "current_il_usd": current_il * cost_basis,
        "mark_to_market_value": current_value
    }
```

---

## 4. Transaction-Level Tracking

### 4.1 Transaction Types

| Type | P&L Impact | Example |
|---|---|---|
| Deposit | Cost basis increase | Adding SOL to LP |
| Withdrawal | Realized P&L partial | Removing liquidity |
| Swap | Realized P&L | Selling reward tokens |
| Fee Claim | Realized income | Claiming LP fees |
| Rebalance | Realized + new cost basis | Closing + reopening position |
| Liquidation | Realized loss | Health factor breach |

### 4.2 Transaction Journal Entry

```typescript
interface TransactionEntry {
  id: string;
  timestamp: string;
  type: "deposit" | "withdraw" | "swap" | "fee_claim" | "rebalance" | "liquidation";
  protocol: string;
  position_id: string;
  
  // Inflows
  tokens_in: Array<{ mint: string; amount: number; price_usd: number }>;
  
  // Outflows
  tokens_out: Array<{ mint: string; amount: number; price_usd: number }>;
  
  // P&L
  realized_pnl_usd: number;
  fees_earned_usd: number;
  gas_cost_usd: number;
  
  // Reference
  tx_signature: string;
  slot: number;
}
```

### 4.3 Transaction Parsing

```python
def parse_lp_deposit(tx: dict) -> TransactionEntry:
    """Parse an LP deposit transaction."""
    return {
        "type": "deposit",
        "tokens_in": [
            {"mint": tx["tokenA"], "amount": tx["amountA"], "price_usd": tx["priceA"]},
            {"mint": tx["tokenB"], "amount": tx["amountB"], "price_usd": tx["priceB"]}
        ],
        "tokens_out": [
            {"mint": "LP_TOKEN", "amount": tx["lp_amount"], "price_usd": tx["lp_price"]}
        ],
        "realized_pnl_usd": 0,
        "fees_earned_usd": 0,
        "gas_cost_usd": tx["fee_sol"] * tx["sol_price"]
    }
```

---

## 5. Multi-Token P&L

### 5.1 P&L Denominations

Track P&L in multiple units for complete picture:

```python
def multi_denomination_pnl(
    position,
    prices: dict,
    sol_price: float
) -> dict:
    """Calculate P&L in USD, SOL, and native token terms."""
    pnl_native = position.current_value_native - position.cost_basis_native
    pnl_usd = pnl_native * prices[position.token]
    pnl_sol = pnl_usd / sol_price
    
    return {
        "pnl_native": pnl_native,
        "pnl_usd": pnl_usd,
        "pnl_sol": pnl_sol,
        "pnl_pct": pnl_native / position.cost_basis_native * 100
    }
```

### 5.2 SOL-Denominated Tracking

```
Why track in SOL?
- SOL is the native unit of Solana
- Accounts for USD volatility
- Shows "alpha" vs holding SOL
- Relevant for tax in some jurisdictions

SOL P&L = Current SOL value of position - Initial SOL invested
SOL Alpha = Position SOL return - SOL buy-and-hold return
```

---

## 6. Tax-Lot Tracking

### 6.1 Lot Record

```typescript
interface TaxLot {
  lot_id: string;
  asset: string;
  amount: number;
  acquisition_date: string;
  cost_basis_per_unit_usd: number;
  total_cost_basis_usd: number;
  status: "open" | "closed" | "partial";
  
  // If closed
  disposal_date?: string;
  proceeds_per_unit_usd?: number;
  realized_gain_usd?: number;
  holding_period_days?: number;
  gain_type?: "short_term" | "long_term";
}
```

### 6.2 LP Tax Complexity

```
LP positions create complex tax events:
1. Deposit: Two assets exchanged for LP token (taxable swap in some jurisdictions)
2. Fee accrual: Continuous income generation (may need periodic recognition)
3. IL: Not a taxable event until position is closed
4. Withdrawal: LP token exchanged back (taxable event)
5. Reward claims: Taxable income at fair market value when claimed
```

---

## 7. Historical Snapshots

### 7.1 Snapshot Structure

```typescript
interface PositionSnapshot {
  timestamp: string;
  position_id: string;
  
  // Valuation
  value_usd: number;
  value_sol: number;
  value_native_tokens: Record<string, number>;
  
  // P&L
  cost_basis_usd: number;
  realized_pnl_usd: number;
  unrealized_pnl_usd: number;
  fees_earned_usd: number;
  impermanent_loss_usd: number;
  
  // Position state
  in_range: boolean | null;
  health_factor: number | null;
  utilization: number | null;
}
```

### 7.2 Time-Weighted Return

```python
def time_weighted_return(snapshots: list[dict]) -> float:
    """
    Calculate TWR: geometric chain of sub-period returns.
    Eliminates impact of deposit/withdrawal timing.
    """
    twr = 1.0
    for i in range(1, len(snapshots)):
        prev = snapshots[i-1]
        curr = snapshots[i]
        
        # Adjust for external flows
        adjusted_start = prev["value_usd"] + curr.get("deposits", 0) - curr.get("withdrawals", 0)
        if adjusted_start == 0:
            continue
        
        period_return = curr["value_usd"] / adjusted_start
        twr *= period_return
    
    return twr - 1  # as percentage
```

### 7.3 Snapshot Frequency

```
Recommended:
- Daily snapshots for all active positions
- Snapshot at every transaction (deposit, withdraw, claim)
- Snapshot at every rebalance event
- Pre/post large price moves (>5%)
```

---

## 8. APR/APY vs Actual Returns

### 8.1 Why They Differ

```
Quoted APR/APY ≠ Actual Returns because:

1. APR assumes constant conditions (volume, price, liquidity)
2. IL is not accounted for in quoted APR
3. Fee APR changes with market conditions
4. Position may go out of range (0 fees while OOR)
5. Gas costs reduce net returns
6. Reward token prices fluctuate
7. Compounding frequency assumptions may not match reality
```

### 8.2 Actual Return Calculation

```python
def actual_return(
    position_age_days: float,
    initial_value_usd: float,
    current_value_usd: float,
    realized_pnl_usd: float,
    gas_costs_usd: float
) -> dict:
    """Calculate actual returns vs quoted APR."""
    net_pnl = current_value_usd - initial_value_usd + realized_pnl_usd - gas_costs_usd
    
    # Simple APR (annualized)
    daily_return = net_pnl / initial_value_usd / position_age_days
    actual_apr = daily_return * 365
    
    # Compound APR (daily compounding assumption)
    actual_apy = (1 + daily_return) ** 365 - 1
    
    return {
        "net_pnl_usd": net_pnl,
        "actual_apr": actual_apr,
        "actual_apy": actual_apy,
        "position_age_days": position_age_days
    }
```

---

## 9. Net P&L = Fees - IL

### 9.1 Core Formula

```
LP Net P&L = Fees Earned - Impermanent Loss + Price Change on Net Exposure

For a 50/50 LP:
  Net Exposure = 0 (fully hedged between two assets)
  Net P&L ≈ Fees Earned - IL

For a CLMM position (e.g., SOL/USDC wide range):
  If SOL appreciates: IL is negative (lost SOL, gained USDC)
  Fees may or may not compensate

Break-even: Fees Earned > |IL|
```

### 9.2 Tracking Component P&L

```python
def lp_component_pnl(position, current_prices) -> dict:
    """Break down LP P&L into components."""
    fees = position.total_fees_claimed_usd + position.accrued_fees_usd(current_prices)
    il = position.calculate_il(current_prices)  # negative number
    
    # If held instead of LP'd
    hold_value = position.initial_token_a * current_prices[position.token_a] + \
                 position.initial_token_b * current_prices[position.token_b]
    
    lp_value = position.current_value_usd(current_prices)
    
    return {
        "fees_earned_usd": fees,
        "impermanent_loss_usd": il,  # negative
        "net_pnl_usd": fees + il,
        "vs_hold_pnl": lp_value - hold_value,  # LP vs simple hold
        "fee_advantage": fees + il > 0  # True if LP beat hold
    }
```

---

## 10. Rebalancing P&L

Track gains/losses specifically from rebalancing actions:

```python
def rebalance_pnl(old_position, new_position, execution_costs: float) -> dict:
    """P&L impact of a rebalance."""
    close_value = old_position.close_value_usd
    open_cost = new_position.open_cost_usd
    
    return {
        "close_proceeds_usd": close_value,
        "new_position_cost_usd": open_cost,
        "execution_costs_usd": execution_costs,  # gas + slippage
        "realized_at_rebalance_usd": old_position.realized_pnl_at_close,
        "net_cost_of_rebalance": execution_costs,
        "capital_deployed": open_cost
    }
```

---

## 11. Portfolio-Level Aggregation

### 11.1 Portfolio Summary

```python
def portfolio_summary(positions: list, current_prices: dict) -> dict:
    total_value = sum(p.current_value_usd(current_prices) for p in positions)
    total_cost = sum(p.cost_basis_usd for p in positions)
    total_realized = sum(p.realized_pnl_usd for p in positions)
    total_fees = sum(p.fees_earned_usd for p in positions)
    total_il = sum(p.current_il_usd(current_prices) for p in positions)
    
    return {
        "total_value_usd": total_value,
        "total_cost_basis_usd": total_cost,
        "total_unrealized_pnl_usd": total_value - total_cost,
        "total_realized_pnl_usd": total_realized,
        "total_pnl_usd": total_value - total_cost + total_realized,
        "total_fees_earned_usd": total_fees,
        "total_il_usd": total_il,
        "net_yield_pnl_usd": total_fees + total_il,
        "positions_count": len(positions),
        "strategy_breakdown": group_by_strategy(positions)
    }
```

### 11.2 Per-Strategy Return

```
Strategy Performance Report:
──────────────────────────────────────────────────────
Strategy        Value     Cost Basis  P&L      APR   
──────────────────────────────────────────────────────
CLMM LP         $5,200    $5,000      +$200    18.2%
Standard LP     $2,100    $2,000      +$100    12.5%
Lending         $3,050    $3,000      +$50     6.1%
Staking         $1,080    $1,000      +$80     7.8%
──────────────────────────────────────────────────────
Total           $11,430   $11,000     +$430    11.2%
```

---

## 12. Data Sources

### 12.1 On-Chain History

```python
# Helius Enhanced Transactions API
import requests

def get_transaction_history(wallet: str, api_key: str) -> list:
    url = f"https://api.helius.xyz/v0/addresses/{wallet}/transactions"
    params = {"api-key": api_key, "limit": 100}
    resp = requests.get(url, params=params)
    return resp.json()

# Solana Web3 getSignaturesForAddress
# Returns raw transaction signatures for further parsing
```

### 12.2 Price Data

```python
# Jupiter Price API
def get_token_price(mint: str) -> float:
    url = f"https://price.jup.ag/v6/price?ids={mint}"
    resp = requests.get(url)
    return resp.json()["data"][mint]["price"]

# Birdeye API for historical prices
def get_historical_price(mint: str, timestamp: int) -> float:
    url = "https://public-api.birdeye.so/defi/history_price"
    headers = {"X-API-KEY": BIRDEYE_KEY}
    params = {"address": mint, "type": "1H", "time_from": timestamp}
    resp = requests.get(url, headers=headers, params=params)
    return resp.json()["data"]["items"][0]["value"]
```

### 12.3 Protocol-Specific APIs

```
Orca:     getPoolData() via @orca-so/whirlpools-sdk
Raydium:  getPoolInfo() via @raydium-io/raydium-sdk
Meteora:  fetchPool() via @mercurial-finance/meteora-sdk
Solend:   getReserveData() via @solendprotocol/solend-sdk
Marginfi: fetchMarginfiGroup() via marginfi-client
```

---

## 13. Position Journal Template

```
═══════════════════════════════════════════════════════
POSITION JOURNAL ENTRY
═══════════════════════════════════════════════════════
Date:           2024-01-15
Position ID:    ORCA-SOL-USDC-CLMM-001
Protocol:       Orca (Whirlpool)
Strategy:       CLMM LP

─── OPEN ──────────────────────────────────────────────
Entry Date:     2024-01-10
Token A:        10 SOL @ $100 = $1,000
Token B:        1,000 USDC @ $1 = $1,000
Total Deposit:  $2,000
Tick Range:     -887040 to 887040 (±50%)
Tx:             5abc...def

─── CURRENT STATE ─────────────────────────────────────
Current Date:   2024-01-15
Token A:        8.5 SOL @ $110 = $935
Token B:        1,150 USDC @ $1 = $1,150
Current Value:  $2,085
In Range:       ✓ Yes
Fees Earned:    $45
IL:             -$20 (from SOL price increase)

─── P&L SUMMARY ───────────────────────────────────────
Gross P&L:      +$85
Fees:           +$45
IL:             -$20
Gas Costs:      -$2
Net P&L:        +$63
Net APR:        23.0% (annualized from 5 days)

─── NOTES ─────────────────────────────────────────────
- SOL trending up, IL increasing but fees compensate
- Consider widening range if volatility increases
- Monitor for out-of-range if SOL > $150
═══════════════════════════════════════════════════════
```