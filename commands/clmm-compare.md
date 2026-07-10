---
description: Compare cross-DEX yield for a token pair across Orca, Raydium, Meteora, Kamino
---

# /clmm-compare

Fetches and compares fee APR, TVL, and tick-range characteristics for a token
pair across all supported venues, then recommends the highest-yield option.

## Steps

1. **Set environment** (compareYields uses venue REST APIs, so no RPC is required
   for the comparison itself; RPC is only needed if you then read your own positions):

   ```bash
   export SOLANA_RPC_URL="https://your-rpc-endpoint"  # optional (position reads only)
   export OWNER_ADDRESS="YourWallet111..."            # optional (current-position context)
   ```

2. **Run comparison** (pass token MINT addresses, not symbols):

   ```bash
   npx tsx -e "
   import { compareYields } from './skill/templates/yield-compare';

   // mintA / mintB are base58 token mints (not symbols).
   const rows = await compareYields({
     mintA: 'So11111111111111111111111111111111111111112', // wSOL
     mintB: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
     topN: 5,
   });

   // rows are ranked by feeApr24h descending (rank 1 = best).
   for (const r of rows) {
     const apr7 = r.feeApr7d != null ? r.feeApr7d.toFixed(1) + '%' : '--';
     console.log(\`#\${r.rank} \${r.venue} \${r.feeBps}bps | 24h APR \${r.feeApr24h.toFixed(1)}% | 7d \${apr7} | TVL \$\${r.tvlUsd.toLocaleString()}\`);
   }
   "
   ```

3. **Example output**:

   ```
   #1 meteora 5bps  | 24h APR 51.7% | 7d --    | TVL $4,200,000
   #2 orca    4bps  | 24h APR 42.3% | 7d 40.0% | TVL $18,240,000
   #3 kamino  0bps  | 24h APR 39.8% | 7d 41.0% | TVL $22,000,000
   #4 raydium 5bps  | 24h APR 38.1% | 7d 36.0% | TVL $9,100,000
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

- compareYields pulls live venue REST APIs (Orca / Raydium / Meteora / Kamino); no
  hardcoded APR figures. One venue failing does not blank the others (Promise.allSettled).
- Fee APR does not include IL; always review backtesting.md before large deposits.
- See `skill/references/yield-routing.md` for venue-specific nuances and
  TVL/liquidity concentration caveats.
