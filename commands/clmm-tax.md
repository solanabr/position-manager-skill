---
description: Build a per-wallet CLMM tax-lot ledger (FIFO default, HIFO/SPECID supported); not tax advice
---

# /clmm-tax

Builds a per-wallet tax-lot ledger from LP add/remove/fee-claim events.
Supports FIFO (default), HIFO, and SPEC-ID cost-basis methods.

**NOT TAX ADVICE. This is a record-keeping tool. Consult a CPA or tax attorney
for your specific situation. LP add/remove taxability is unsettled law; ambiguous
lots are flagged for CPA review.**

## Regulatory Context (informational only)

- Per-wallet cost-basis tracking became mandatory Jan 1 2025 (Rev Proc 2024-28).
- 2026 additions: broker 1099-DA cost-basis reporting requirements; expiry of
  Notice 2025-7 spec-ID transitional relief. Verify current IRS guidance.
- This tool generates records; it does NOT file forms or give tax advice.

## Steps

1. **Set environment**:

   ```bash
   export SOLANA_RPC_URL="https://your-rpc-endpoint"
   export OWNER_ADDRESS="YourWallet111..."

   # Cost-basis method: FIFO | HIFO | SPECID (default: FIFO)
   export COST_BASIS_METHOD=FIFO

   # Tax year to report (filters events by year)
   export TAX_YEAR=2025
   ```

2. **Fetch on-chain LP events** for the wallet. The buildTaxLots function
   accepts a pre-parsed event array; fetch events first:

   ```bash
   npx ts-node -e "
   import { buildTaxLots } from './skill/templates/tax-lots';

   import type { LpEvent } from './skill/templates/tax-lots';

   // LpEvent[] - populate from on-chain transaction history (see step 3 for fetch).
   // Each event: { t: unixSeconds, type: 'acquire'|'lpAdd'|'lpRemove'|'feeClaim'|'dispose',
   //               wallet, asset, qty, priceUsd, lotId?, ref? }
   const events: LpEvent[] = parseEventsFromHistory(process.env.OWNER_ADDRESS!);

   const lots = buildTaxLots(events, process.env.COST_BASIS_METHOD as any);
   console.log(JSON.stringify(lots, null, 2));
   "
   ```

3. **Fetch transaction history** (use Helius or your RPC's getSignaturesForAddress):

   ```bash
   npx ts-node -e "
   import { createSolanaRpc } from '@solana/kit';

   const rpc = createSolanaRpc(process.env.SOLANA_RPC_URL!);
   const sigs = await rpc.getSignaturesForAddress(
     process.env.OWNER_ADDRESS! as any,
     { limit: 1000 }
   ).send();

   // Parse each transaction for LP add/remove/fee instructions
   // Filter by program IDs: Orca Whirlpool, Raydium CLMM, Meteora DLMM/DAMM
   // Map to LpEvent[]; pass to buildTaxLots above
   console.log(\`Found \${sigs.length} signatures\`);
   "
   ```

4. **Interpret the ledger output** (`buildTaxLots` returns a single `TaxLedger`
   object, not an array):

   ```json
   {
     "method": "FIFO",
     "openLots": [
       { "lotId": "lot-3", "wallet": "Your...", "asset": "SOL",
         "qtyOpen": 4.0, "qtyAcquired": 4.0, "costBasisUsd": 150.0,
         "acquiredAt": 1741000000, "ambiguous": false }
     ],
     "disposals": [
       { "lotId": "lot-1", "wallet": "Your...", "asset": "SOL",
         "qty": 6.0, "proceedsUsd": 1020.0, "costBasisUsd": 900.0,
         "gainUsd": 120.0, "term": "short",
         "acquiredAt": 1741000000, "disposedAt": 1748000000,
         "ambiguous": true,
         "ambiguityReason": "LP add/remove taxability is unsettled; confirm disposal treatment with a CPA" }
     ],
     "flagged": [ { "lotId": "lot-1", "reason": "LP add/remove taxability is unsettled; confirm disposal treatment with a CPA" } ],
     "totalRealizedUsd": 120.0
   }
   ```

5. **Export disposals to CSV** for your tax preparer:

   ```bash
   npx ts-node -e "
   import { buildTaxLots } from './skill/templates/tax-lots';
   import { writeFileSync } from 'node:fs';

   const events = parseEventsFromHistory(process.env.OWNER_ADDRESS!);
   const ledger = buildTaxLots(events, (process.env.COST_BASIS_METHOD as any) ?? 'FIFO');

   const csv = [
     'lotId,wallet,asset,qty,proceedsUsd,costBasisUsd,gainUsd,term,acquiredAt,disposedAt,ambiguous,ambiguityReason',
     ...ledger.disposals.map(d => [
       d.lotId, d.wallet, d.asset, d.qty, d.proceedsUsd, d.costBasisUsd,
       d.gainUsd, d.term, d.acquiredAt, d.disposedAt, d.ambiguous,
       JSON.stringify(d.ambiguityReason ?? '')
     ].join(','))
   ].join('\n');

   writeFileSync(\`tax-lots-\${process.env.TAX_YEAR}-\${process.env.COST_BASIS_METHOD}.csv\`, csv);
   console.log(\`Wrote \${ledger.disposals.length} disposal rows; \${ledger.flagged.length} flagged for CPA\`);
   "
   ```

6. **SPEC-ID method**: pass `method: 'SPECID'` and set `event.lotId` on each
   `dispose`/`lpRemove` event to the exact open lot to draw from; `buildTaxLots`
   throws if a SPECID dispose omits `lotId`. See `skill/references/tax-lots.md`.

7. **Review flagged lots**: every entry in `ledger.flagged` (and any row with
   `ambiguous: true`) should be reviewed by a CPA. The tool records the data; it
   does not determine whether LP entry/exit is a taxable event in your jurisdiction.

## Notes

- Fee claims are tracked separately as ordinary income (at FMV at time of claim).
- Cost-basis prices require reliable USD price at transaction time; supply via
  `priceUsd` fields. Consider a price oracle archive (Pyth historical, CoinGecko).
- This output is a record-keeping aid, NOT a 1099 or substitute for professional advice.
- See `skill/references/tax-lots.md` for full method details and edge cases.
