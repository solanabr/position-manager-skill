---
description: Compare cross-DEX yield for a token pair across Orca, Raydium, Meteora, Kamino
---

# /clmm-compare

Fetches and compares fee APR, TVL, and tick-range characteristics for a token
pair across all supported venues, then recommends the highest-yield option.

## Steps

1. **Set environment** (RPC required for on-chain reads):

   ```bash
   export SOLANA_RPC_URL="https://your-rpc-endpoint"
   export OWNER_ADDRESS="YourWallet111..."  # optional, for current position context
   ```

2. **Run comparison**:

   ```bash
   npx ts-node -e "
   import { compareYields } from './skill/templates/yield-compare';

   const results = await compareYields({
     tokenA: 'SOL',
     tokenB: 'USDC',
     // Optional: filter to specific fee tiers (bps)
     // feeTiers: [100, 500, 3000],
   });

   for (const r of results) {
     console.log(\`\${r.venue} \${r.feeTierBps}bps | 7d APR \${(r.apr7d * 100).toFixed(1)}% | TVL \$\${r.tvlUsd.toLocaleString()} | \${r.notes}\`);
   }
   "
   ```

3. **Example output**:

   ```
   orca       100bps | 7d APR 42.3% | TVL $18,240,000 | whirlpool CLMM
   raydium    500bps | 7d APR 38.1% | TVL $9,100,000  | CLMM v3
   meteora    250bps | 7d APR 51.7% | TVL $4,200,000  | DLMM dynamic-fee
   kamino         -- | 7d APR 39.8% | TVL $22,000,000 | auto-compound vault
   ```

4. **Interpret results**:
   - TVL < $500k -> flag ILLIQUID_RISK; spread may be unreliable
   - APR spread > 200 bps between venues with similar IL profile -> migrate
   - Meteora DLMM dynamic-fee pools can show elevated short-window APR during
     high volatility; verify with 30d APR if available
   - Kamino APR includes auto-compounding; add ~10-15% effective boost vs manual

5. **Act on results**:
   - To rebalance into the winning venue: `/clmm-rebalance`
   - To assess IL risk first: `/agent lp-risk-analyst`
   - To see current positions: `/clmm-watch` or query `fetchPositions` directly

6. **Data freshness**: on-chain APR is computed from recent fee accrual;
   numbers are point-in-time. Re-run before executing any deposit.

## Notes

- compareYields pulls live on-chain data; no cached or hardcoded APR figures.
- Fee APR does not include IL; always review backtesting.md before large deposits.
- See `skill/references/yield-routing.md` for venue-specific nuances and
  TVL/liquidity concentration caveats.
