# Risk Check — Portfolio Health Assessment

> **Wallet**: `Hx9bK...4mQv` on Solana
> **Check Time**: 2026-06-19 14:32 UTC
> **Overall Risk Score**: **58 / 100** — ⚠️ **MODERATE RISK**

---

## Risk Score Breakdown

| Category              | Score | Weight | Weighted | Status     |
|-----------------------|-------|--------|----------|------------|
| Liquidation Risk      | 82    | 30%    | 24.6     | ✅ Safe    |
| Concentration Risk    | 41    | 20%    | 8.2      | ⚠️ Warning |
| IL / Range Risk       | 55    | 20%    | 11.0     | ⚠️ Warning |
| Protocol Risk         | 60    | 15%    | 9.0      | ⚠️ Warning |
| Smart Contract Risk   | 50    | 10%    | 5.0      | ⚠️ Warning |
| Liquidity Risk        | 70    | 5%     | 3.5      | ✅ Safe    |
| **Total**             |       |        | **61.3** | **⚠️ Moderate** |

---

## 1. Liquidation Risk — Score: 82 ✅

### Kamino Lending Health

```
Collateral Value:     $20,802.43
Borrowed Value:       $5,200.00
─────────────────────────────────
LTV Ratio:            25.0%
Liquidation Threshold: 80.0% (est.)
Buffer:               55.0 percentage points
```

| Scenario                    | SOL Price | LTV   | Status        |
|-----------------------------|-----------|-------|---------------|
| Current                     | $155.37   | 25.0% | ✅ Safe       |
| SOL -20%                    | $124.30   | 28.1% | ✅ Safe       |
| SOL -40%                    | $93.22    | 32.3% | ✅ Safe       |
| SOL -65% (black swan)       | $54.38    | 42.8% | ✅ Safe       |
| SOL -78% (liquidation zone) | $34.18    | 68.2% | ⚠️ Approaching|

**Verdict**: Liquidation risk is **low**. Even a 65% SOL crash wouldn't trigger liquidation. The borrow is well-collateralized with USDC (stable) and SOL (volatile but with large buffer).

### MarginFi Position

```
JitoSOL Collateral:   $1,310.78
Borrowed:             $0.00
─────────────────────────────────
No borrow — no liquidation risk.
```

---

## 2. Concentration Risk — Score: 41 ⚠️

### Asset Concentration

| Asset Exposure     | Value        | % of Portfolio | Risk    |
|--------------------|-------------|----------------|---------|
| SOL (direct + LP)  | ~$18,400    | 38.1%          | ⚠️ High |
| USDC (direct + LP) | ~$15,500    | 32.1%          | ✅ Low  |
| JUP                | ~$1,365     | 2.8%           | ✅ Low  |
| mSOL               | ~$3,226     | 6.7%           | ✅ Low  |
| JitoSOL             | ~$3,789     | 7.8%           | ✅ Low  |
| infSOL             | ~$1,599     | 3.3%           | ✅ Low  |
| Other (BONK, etc.) | ~$186       | 0.4%           | ✅ Low  |

### Protocol Concentration

| Protocol   | Value        | % of Portfolio | Risk    |
|------------|-------------|----------------|---------|
| Kamino     | $20,802.43  | 43.1%          | ⚠️ High |
| Raydium    | $6,900.10   | 14.3%          | ✅ Med  |
| Marinade   | $3,408.14   | 7.1%           | ✅ Low  |
| Orca       | $3,225.75   | 6.7%           | ✅ Low  |
| Jito       | $2,477.75   | 5.1%           | ✅ Low  |
| MarginFi   | $1,310.78   | 2.7%           | ✅ Low  |
| Sanctum    | $1,598.50   | 3.3%           | ✅ Low  |
| Meteora    | $130.06     | 0.3%           | ✅ Low  |

**Key Concerns**:
- **SOL exposure at 38%** — a SOL crash impacts LPs, staking, and collateral simultaneously.
- **Kamino at 43%** — protocol risk concentrated in a single lending market.
- No stablecoin diversification beyond USDC/USDT.

---

## 3. Impermanent Loss / Range Risk — Score: 55 ⚠️

| Position      | In Range | Range Width | IL Exposure | Risk     |
|---------------|----------|-------------|-------------|----------|
| SOL/USDC      | ✅ Yes    | 54%         | Medium      | ⚠️ Med   |
| JUP/SOL       | ✅ Yes    | 200%        | High        | 🔴 High  |
| mSOL/SOL      | ✅ Yes    | 5%          | Very Low    | ✅ Low   |
| BONK/SOL      | ✅ Yes    | 206%        | High        | 🔴 High  |

### JUP/SOL — Detailed Range Analysis

```
Lower:     0.0015 SOL/JUP
Current:   0.00238 SOL/JUP    ← 29.6% above lower
Upper:     0.0045 SOL/JUP

Distance to lower: 37.0%
Distance to upper: 89.1%
Position skew:     68% toward lower bound ⚠️
```

If JUP drops 37% vs SOL, the position becomes 100% JUP (max IL). Given JUP's volatility, this is a real risk within a 1-2 week window.

### Estimated IL at Various Price Moves

| Position      | -30% Move   | -50% Move   | +50% Move   |
|---------------|-------------|-------------|-------------|
| SOL/USDC      | -2.1% IL    | -4.8% IL    | -3.2% IL    |
| JUP/SOL       | -6.4% IL ⚠️ | Out of range | -1.8% IL    |
| mSOL/SOL      | -0.1% IL    | -0.3% IL    | -0.1% IL    |
| BONK/SOL      | -5.8% IL    | -9.2% IL    | -2.1% IL    |

---

## 4. Protocol Risk — Score: 60 ⚠️

| Protocol  | Audit Status    | TVL        | Age      | Exploit History | Score |
|-----------|-----------------|------------|----------|-----------------|-------|
| Kamino    | Audited (2x)    | $1.8B      | 18 mo    | None            | 85 ✅ |
| Raydium   | Audited (3x)    | $2.1B      | 30 mo    | Dec 2022 (v1)   | 72 ✅ |
| Orca      | Audited (2x)    | $890M      | 36 mo    | None            | 88 ✅ |
| Meteora   | Audited (1x)    | $420M      | 12 mo    | None            | 62 ⚠️|
| MarginFi  | Audited (2x)    | $650M      | 14 mo    | None            | 70 ✅ |
| Marinade  | Audited (3x)    | $1.2B      | 30 mo    | None            | 85 ✅ |
| Jito      | Audited (2x)    | $2.4B      | 18 mo    | None            | 82 ✅ |
| Sanctum   | Audited (1x)    | $780M      | 10 mo    | None            | 60 ⚠️|

**Weighted Protocol Risk Score**: 76/100 ✅

**Concerns**:
- Meteora and Sanctum are newer protocols with fewer audits.
- Raydium CLMM (v3) is separate from the exploited v1 — but worth noting history.

---

## 5. Smart Contract Risk — Score: 50 ⚠️

Total value locked across **8 protocols** = **$48,273.56**

| Risk Factor                      | Assessment                     |
|----------------------------------|--------------------------------|
| Number of protocols              | 8 (moderate diversification)   |
| Composability depth              | 3 layers max (stake → collateral → borrow) |
| Upgrade authority                | Multi-sig on most protocols    |
| Oracle dependency                | Pyth + Switchboard (Kamino)    |
| Flash loan attack surface        | Medium (lending protocols)     |

**Key Risk**: The lending positions use SOL and JitoSOL as collateral. If an oracle manipulation event occurs on Kamino, liquidations could be triggered at incorrect prices. Mitigation: the 55% LTV buffer provides substantial cushion.

---

## 6. Liquidity Risk — Score: 70 ✅

| Position Type     | Exit Complexity | Est. Slippage | Time to Exit |
|-------------------|-----------------|---------------|--------------|
| CLMM positions    | Low             | 0.1-0.3%      | < 1 min      |
| Lending supply    | Low             | 0%            | < 1 min      |
| Lending borrow    | Low             | 0%            | < 1 min      |
| Native staking    | High            | 0%            | ~2-3 epochs  |
| Liquid staking    | Low             | 0.1-0.5%      | < 1 min      |

**Concern**: The 22 SOL in Marinade native staking has a 2-3 epoch unbonding period (~4-6 days). In a rapid downturn, this capital is inaccessible.

---

## Alerts Summary

| Severity | Alert                                                       |
|----------|-------------------------------------------------------------|
| 🔴 High  | JUP/SOL position skewed 68% toward lower range bound       |
| 🔴 High  | SOL asset concentration at 38% of portfolio                 |
| 🟡 Med   | Kamino protocol concentration at 43%                       |
| 🟡 Med   | Negative carry on USDT borrow ($5,200 at 11.84%)           |
| 🟡 Med   | $97 in uncollected CLMM fees                               |
| 🟢 Low   | Meteora and Sanctum have limited audit history              |
| 🟢 Low   | 22 SOL in native staking with 4-6 day unbonding            |

---

## Recommendations

1. **JUP/SOL**: Consider narrowing the range or reducing position size. A 37% drop in JUP/SOL is within 2-week historical volatility.
2. **SOL concentration**: If bearish on SOL, hedge with a perp short or rotate some SOL staking into stablecoins.
3. **Kamino concentration**: Consider splitting lending across MarginFi and Kamino to reduce single-protocol exposure.
4. **Collect fees**: $97 in uncollected fees is a free gain — harvest it.
5. **Close negative carry**: Evaluate if the USDT borrow is actually productive. If not, close it to save ~$170/year.
