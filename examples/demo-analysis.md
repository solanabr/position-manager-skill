# Position Analysis — Full Portfolio Review

> **Wallet**: `Hx9bK...4mQv` on Solana
> **Snapshot**: 2026-06-19 14:32 UTC
> **Total Portfolio Value**: **$48,273.56**

---

## Portfolio Summary

| Category       | Value        | % of Portfolio | Positions |
|----------------|-------------|----------------|-----------|
| CLMM / DLMM    | $10,255.91  | 21.2%          | 4         |
| Lending        | $15,602.43  | 32.3%          | 4         |
| Staking        | $7,284.39   | 15.1%          | 3         |
| Token Balances | $766.91     | 1.6%           | 4         |
| *Unaccounted*  | *$14,363.92*| *29.8%*        | —         |

> ⚠️ *Unaccounted value may include positions in protocols not yet tracked, or wrapped/tokenized assets not detected.*

---

## Concentrated Liquidity Positions (CLMM)

### 1. SOL/USDC — Raydium

| Metric            | Value                          |
|-------------------|--------------------------------|
| Value             | $5,694.66                      |
| Range             | $120.00 – $185.00              |
| Current Price     | $155.37                        |
| Status            | ✅ **In Range**                 |
| Range Position    | 54% (closer to upper bound)    |
| Fee APR (24h)     | 34.7%                          |
| Fee APR (7d avg)  | 28.2%                          |
| Uncollected Fees  | 0.314 SOL + 48.62 USDC ($97.41)|
| Token Composition | 18.42 SOL / 2,847.33 USDC      |

**Assessment**: Solid core position. Range is well-centered around current price with room for a ±20% move. Fee APR is healthy. Fees have been accumulating for ~3 days based on volume — worth collecting soon to avoid impermanent loss compounding.

---

### 2. JUP/SOL — Raydium

| Metric            | Value                          |
|-------------------|--------------------------------|
| Value             | $1,205.44                      |
| Range             | 0.0015 – 0.0045 SOL per JUP    |
| Current Price     | 0.00238 SOL per JUP            |
| Status            | ✅ **In Range**                 |
| Range Position    | 30% (closer to lower bound)    |
| Fee APR (24h)     | 112.3%                         |
| Fee APR (7d avg)  | 87.6%                          |
| Uncollected Fees  | 58.4 JUP + 0.055 SOL ($20.17)  |
| Token Composition | 4,120 JUP / 3.88 SOL           |

**Assessment**: High-fee pair with aggressive range. APR is excellent but position is skewed toward the lower end — a 30% drop in JUP/SOL ratio would push it out of range. Monitor closely.

---

### 3. mSOL/SOL — Orca

| Metric            | Value                          |
|-------------------|--------------------------------|
| Value             | $3,225.75                      |
| Range             | 0.98 – 1.03                    |
| Current Price     | 1.012                          |
| Status            | ✅ **In Range**                 |
| Fee APR (24h)     | 5.8%                           |
| Fee APR (7d avg)  | 5.1%                           |
| Uncollected Fees  | 0.018 mSOL + 0.012 SOL ($4.65) |
| Token Composition | 12.5 mSOL / 8.3 SOL            |

**Assessment**: Stable pair, tight range. Low APR but minimal IL risk. Essentially a delta-neutral SOL position with a small yield boost.

---

### 4. BONK/SOL — Meteora DLMM

| Metric            | Value                              |
|-------------------|------------------------------------|
| Value             | $130.06                            |
| Range             | 0.0000032 – 0.0000098 SOL per BONK |
| Current Price     | 0.0000047 SOL per BONK             |
| Status            | ✅ **In Range**                     |
| Fee APR (24h)     | 210.4%                             |
| Fee APR (7d avg)  | 178.9%                             |
| Uncollected Fees  | 1.24M BONK + 0.006 SOL ($3.12)     |

**Assessment**: DeFi degen play — tiny position, astronomical APR. The 210% APR on $130 is ~$0.75/day. Not worth the gas to rebalance unless it goes out of range. Let it ride.

---

## Lending Positions

### Supplied Assets

| Protocol | Asset  | Amount    | Value      | APY   | Collateral |
|----------|--------|-----------|------------|-------|------------|
| Kamino   | USDC   | 12,500    | $12,500.00 | 8.42% | ✅ Enabled  |
| Kamino   | SOL    | 45.0      | $6,991.65  | 5.17% | ✅ Enabled  |
| MarginFi | JitoSOL| 8.2       | $1,310.78  | 6.91% | ✅ Enabled  |
| **Total**|        |           | **$20,802.43** | **6.9% wtd** | |

### Borrowed Assets

| Protocol | Asset | Amount  | Value     | APY    | Borrow Limit | Usage |
|----------|-------|---------|-----------|--------|-------------|-------|
| Kamino   | USDT  | 5,200   | $5,200.00 | 11.84% | $8,200.00   | 63.4% |
| **Total**|       |         | **$5,200.00** |       |             |       |

**Net Lending Position**: +$15,602.43

**Assessment**: Healthy lending book. Borrow utilization at 63.4% — well within safe margins. However, borrowing USDT at 11.84% while supplying USDC at 8.42% creates a **negative carry of ~3.4%** on the $5,200 borrowed. This is only justified if the borrowed USDT is deployed elsewhere earning more (e.g., in a USDT/USDC LP).

---

## Staking Positions

| Protocol  | Asset    | Amount | Value      | APY   | Type           |
|-----------|----------|--------|------------|-------|----------------|
| Marinade  | SOL      | 22.0   | $3,408.14  | 7.24% | Native Stake   |
| Jito      | JitoSOL  | 15.5   | $2,477.75  | 8.12% | Liquid Staking |
| Sanctum   | infSOL   | 10.0   | $1,598.50  | 7.85% | Liquid Staking |
| **Total** |          |        | **$7,484.39** | **7.6% wtd** | |

**Assessment**: Good staking diversification across 3 providers. JitoSOL earns MEV tips (0.14 SOL accumulated). The liquid staked assets (JitoSOL, infSOL) can be used as lending collateral or in LPs — currently only JitoSOL is deployed in MarginFi.

---

## Idle Token Balances

| Token | Amount    | Value    | Note                          |
|-------|-----------|----------|-------------------------------|
| SOL   | 2.34      | $363.46  | Could stake or add to LP      |
| USDC  | 187.22    | $187.22  | Dust — could supply to Kamino |
| JUP   | 890.0     | $159.83  | Earning nothing — LP or sell  |
| BONK  | 12,000,000| $56.40   | Dust                          |
| **Total** |       | **$766.91** |                              |

---

## Key Observations

1. **Portfolio is well-diversified** across CLMM, lending, and staking — but 30% is in a single USDC lending position.
2. **Negative carry on USDT borrow** — worth investigating if the borrowed funds are actually earning more elsewhere.
3. **$766 sitting idle** in wallets — small but could be earning yield.
4. **JUP/SOL CLMM is the riskiest position** — high APR but narrow and skewed range.
5. **BONK position** is a fun play but immaterial to portfolio.

---

## Suggested Actions

| Priority | Action                                              | Est. Impact        |
|----------|-----------------------------------------------------|--------------------|
| 🔴 High  | Collect fees on SOL/USDC CLMM ($97 unclaimed)      | Realize $97 gains   |
| 🟡 Med   | Evaluate USDT borrow — close if no deployment       | Save ~3.4% carry    |
| 🟡 Med   | Stake idle SOL (2.34) via Jito or Marinade          | +$0.47/day yield    |
| 🟢 Low   | Supply idle USDC ($187) to Kamino                    | +$0.04/day yield    |
| 🟢 Low   | Monitor JUP/SOL — tighten range if it drifts up     | Prevent IL spike    |
