# Risk Assessment — Evaluate Pool and Position Risk

## Overview

Before deploying capital into any CLMM position, evaluate these risk dimensions. Each flagged risk should be visible before the user decides to participate.

---

## Risk Factor Checklist

| Risk Factor | What to Check | Threshold |
|------------|---------------|-----------|
| Token concentration | Top 10 wallet % of supply | >50% = red flag |
| FDV vs Market Cap gap | Market Cap / FDV ratio | <30% = significant unlock overhang |
| Pair age | Pool creation timestamp | <7 days = skip |
| Liquidity depth | Total locked USD | <$10k = skip, <$50k = caution |
| Volume vs Liquidity | 24h volume / liquidity | <0.1 = low activity, >5 = potential manipulation |
| Pair type | Fee tier | 0.01% tier on volatile pair = low fee capture |
| Token-2022 | Mint extension check | Some infrastructure doesn't support it yet |

---

## 1. Token Concentration

```typescript
async function checkTokenConcentration(mintAddress: string): Promise<{
  top10Percent: number;
  risk: 'low' | 'medium' | 'high' | 'critical';
  holders: { address: string; percent: number }[];
}> {
  // Fetch top holders via Helius DAS API or similar
  const holders = await fetchTopHolders(mintAddress, 10);

  const totalSupply = await getTokenSupply(mintAddress);
  const top10Percent = holders.reduce(
    (sum, h) => sum + (h.balance / Number(totalSupply.value.amount)),
    0
  );

  const risk = top10Percent > 0.75 ? 'critical'
    : top10Percent > 0.50 ? 'high'
    : top10Percent > 0.25 ? 'medium'
    : 'low';

  return { top10Percent, risk, holders };
}
```

### Interpretation

| Concentration | Risk | Notes |
|--------------|------|-------|
| 0–25% | Low | Healthy distribution |
| 25–50% | Medium | Whale can influence price |
| 50–75% | High | One or two entities control the token |
| >75% | Critical | Essentially a multi-sig controlled token |

---

## 2. FDV vs Market Cap (Unlock Overhang)

```typescript
interface TokenEconomics {
  marketCap: number;
  fullyDilutedValuation: number;
  circulatingSupply: number;
  totalSupply: number;
  nextUnlockDate?: Date;
  unlockPercent?: number;  // % of circulating supply
}

function assessUnlockRisk(economics: TokenEconomics): {
  ratio: number;
  risk: 'low' | 'medium' | 'high' | 'critical';
  description: string;
} {
  const ratio = economics.marketCap / economics.fullyDilutedValuation;

  let risk: string;
  let description: string;

  if (ratio > 0.8) {
    risk = 'low';
    description = 'Most tokens are circulating — minimal unlock pressure';
  } else if (ratio > 0.5) {
    risk = 'medium';
    description = 'Significant tokens still locked — upcoming unlocks may create selling pressure';
  } else if (ratio > 0.3) {
    risk = 'high';
    description = `Only ${(ratio * 100).toFixed(0)}% circulating — large unlock overhang`;
  } else {
    risk = 'critical';
    description = `Extreme dilution risk — ${((1 - ratio) * 100).toFixed(0)}% of supply still locked`;
  }

  return { ratio, risk: risk as any, description };
}
```

---

## 3. Pair Age Check

```typescript
async function checkPairAge(poolAddress: string): Promise<{
  ageDays: number;
  risk: 'low' | 'medium' | 'high';
  warning: string | null;
}> {
  // Fetch pool creation slot from on-chain
  const accountInfo = await connection.getAccountInfo(new PublicKey(poolAddress));
  const ageMs = Date.now() - (accountInfo?.lamports ? Date.now() : 0);
  // Actually fetch the block time of the creation transaction

  const ageDays = ageMs / (1000 * 60 * 60 * 24);

  if (ageDays < 1) return {
    ageDays,
    risk: 'high',
    warning: 'Pool is less than 1 day old — extremely risky, possibly a rug'
  };

  if (ageDays < 7) return {
    ageDays,
    risk: 'high',
    warning: `Pool is ${ageDays.toFixed(1)} days old — high risk, limited track record`
  };

  if (ageDays < 30) return {
    ageDays,
    risk: 'medium',
    warning: `Pool is ${ageDays.toFixed(1)} days old — moderate risk`
  };

  return { ageDays, risk: 'low', warning: null };
}
```

---

## 4. Liquidity Depth vs Volume

```typescript
interface LiquidityHealth {
  liquidityUsd: number;
  volume24hUsd: number;
  ratio: number;
  risk: 'low' | 'medium' | 'high';
  warning: string | null;
}

function assessLiquidityHealth(
  liquidityUsd: number,
  volume24hUsd: number
): LiquidityHealth {
  const ratio = liquidityUsd > 0 ? volume24hUsd / liquidityUsd : Infinity;

  let risk: string;
  let warning: string | null = null;

  if (liquidityUsd < 10_000) {
    risk = 'high';
    warning = `Liquidity too shallow ($${liquidityUsd.toLocaleString()}) — high slippage risk`;
  } else if (ratio < 0.1) {
    risk = 'medium';
    warning = `Low trading activity — volume is ${(ratio * 100).toFixed(0)}% of liquidity`;
  } else if (ratio > 5) {
    risk = 'high';
    warning = `Extreme volume-to-liquidity ratio (${ratio.toFixed(1)}x) — potential wash trading`;
  } else {
    risk = 'low';
  }

  return {
    liquidityUsd,
    volume24hUsd,
    ratio,
    risk: risk as any,
    warning
  };
}
```

---

## 5. Complete Risk Report

```typescript
interface RiskReport {
  overall: 'pass' | 'caution' | 'fail';
  score: number;  // 0-100, higher = safer
  factors: {
    concentration: RiskFactor;
    unlockOverhang: RiskFactor;
    pairAge: RiskFactor;
    liquidity: RiskFactor;
    volumeRatio: RiskFactor;
  };
  warnings: string[];
  recommendation: string;
}

async function generateRiskReport(
  tokenAddress: string,
  poolAddress: string,
  poolInfo: any
): Promise<RiskReport> {
  const [concentration, liquidity, age] = await Promise.all([
    checkTokenConcentration(tokenAddress),
    fetchLiquidityInfo(poolAddress),
    checkPairAge(poolAddress),
  ]);

  const warnings: string[] = [];
  let score = 100;

  // Penalize based on risk levels
  // high = -25, medium = -10, low = 0
  const penalties: Record<string, number> = {
    critical: -40, high: -25, medium: -10, low: 0,
  };

  score += penalties[concentration.risk];
  score += penalties[liquidity.risk];
  score += penalties[age.risk];

  if (concentration.warning) warnings.push(`Concentration: ${concentration.warning}`);
  if (liquidity.warning) warnings.push(`Liquidity: ${liquidity.warning}`);
  if (age.warning) warnings.push(`Age: ${age.warning}`);

  return {
    overall: score >= 70 ? 'pass' : score >= 40 ? 'caution' : 'fail',
    score: Math.max(0, Math.min(100, score)),
    factors: {
      concentration: { ...concentration, label: 'Token Concentration' },
      unlockOverhang: { ...unlockData, label: 'Unlock Overhang' },
      pairAge: { ...age, label: 'Pair Age' },
      liquidity: { ...liquidity, label: 'Liquidity Depth' },
      volumeRatio: { ...volRatio, label: 'Volume/Liquidity Ratio' },
    },
    warnings,
    recommendation: score >= 70
      ? 'Low risk profile — consider small position to start'
      : score >= 40
        ? 'Medium risk — position size accordingly and monitor closely'
        : 'High risk — not recommended without additional safeguards',
  };
}
```

---

## Pitfalls

- **CMC/CoinGecko verification is essential** — Pump.fun tokens share tickers with legitimate projects. Always verify the contract address
- **Post-IPO lockups**: SPV tokens (like SPCX from exchanges) may have redemption lockups that don't appear in standard supply metrics
- **Top 10 wallet data lags**: On-chain holder data may be stale by hours. Cross-reference with recent transfer activity
- **DexScreener shows ALL pools with that ticker** — don't assume the first result is the legitimate one
