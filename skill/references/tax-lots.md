# Tax lots: cost-basis ledger for LP activity

Maps to `templates/tax-lots.ts` -> `buildTaxLots(events, method)` with
`method: "FIFO" | "HIFO" | "SPECID"`. This is a RECORD-KEEPING AID, NOT tax
advice. Output is for you and your CPA to review.

## IRS state (US, as of 2026 - get current rules from a professional)

- Per-wallet (per-account) cost-basis tracking became MANDATORY on
  **Jan 1, 2025** under Rev. Proc. 2024-28. You can no longer pool basis
  universally across wallets; track each wallet separately. (Do NOT say this
  started in 2026 - it started 2025.)
- New for 2026: broker **Form 1099-DA** cost-basis reporting comes online, and
  the **Notice 2025-7** transitional relief for specific-identification
  (spec-ID) expires. After expiry you must make a spec-ID election at or before
  the time of sale per the standing rules, not retroactively.
- Default method here is **FIFO**; `HIFO` and `SPECID` are supported but a
  valid spec-ID election depends on adequate records made in time - flag it.

## Deriving lots from LP events

Each adapter / `rebalance.ts` emits events you turn into lots:

- **LP add (liquidity in)** -> opens basis. Cost basis = fair value of tokens
  deposited at deposit time (price * amount, both legs). Holding period starts.
- **LP remove (liquidity out)** -> a DISPOSAL of the LP position. Proceeds =
  fair value of tokens withdrawn at removal time. Gain/loss includes realized
  impermanent loss (you get back a different A:B mix than you put in).
- **Fee / reward claim** -> ORDINARY INCOME at the fair value on claim date;
  that value also becomes the cost basis of the claimed tokens (a new lot).

Ambiguity (MUST flag for CPA): whether adding/removing CLMM liquidity is itself
a taxable disposal of the deposited tokens is UNSETTLED. Treatment of in-kind
add/remove, wrapped position NFTs, and auto-compounding vaults (Kamino) varies.
Mark such lots `ambiguous: true` with a reason; do not silently pick a side.

## Lot matching

- **FIFO** (default): dispose oldest open lot first.
- **HIFO**: dispose highest-cost-basis lot first (minimizes gain; still needs
  the records to support it).
- **SPECID**: caller supplies the exact lot id to dispose; reject if no valid
  election/record is present and flag `ambiguous`.
All matching is **per wallet** - never net across wallets (2025 rule).

## Template signature

```ts
// templates/tax-lots.ts (canonical exports)
export type TaxMethod = "FIFO" | "HIFO" | "SPECID";

export type LpEventType =
  | "acquire"   // bought/received an asset (opens a lot)
  | "lpAdd"     // deposited into an LP position (AMBIGUOUS; opens a flagged lot)
  | "lpRemove"  // withdrew from an LP position (AMBIGUOUS; disposes lots)
  | "feeClaim"  // claimed LP fees (income at FMV; opens a basis-bearing lot)
  | "dispose";  // sold/swapped out (closes lots, realizes gain/loss)

export interface LpEvent {
  t: number;                  // unix seconds; ordering key
  type: LpEventType;
  wallet: string;             // per-wallet basis is mandatory
  asset: string;              // mint / symbol
  qty: number;                // decimal units of the asset (positive)
  priceUsd: number;           // per-unit FMV in USD at event time
  lotId?: string;             // for SPECID dispose: explicit lot to draw from
  ref?: string;               // tx sig / venue, audit trail
}

export interface DisposalRow {
  lotId: string; wallet: string; asset: string; qty: number;
  proceedsUsd: number; costBasisUsd: number; gainUsd: number;
  term: "long" | "short";     // long if held > 365 days
  acquiredAt: number; disposedAt: number;
  ambiguous: boolean; ambiguityReason?: string;
}

export interface TaxLot {
  lotId: string; wallet: string; asset: string;
  qtyOpen: number; qtyAcquired: number; costBasisUsd: number;
  acquiredAt: number; ambiguous: boolean; ambiguityReason?: string;
}

export interface TaxLedger {
  method: TaxMethod;
  openLots: TaxLot[];
  disposals: DisposalRow[];
  flagged: Array<{ lotId: string; reason: string }>; // route to CPA
  totalRealizedUsd: number;
}

export function buildTaxLots(events: LpEvent[], method?: TaxMethod): TaxLedger;
// method defaults to "FIFO"; SPECID requires event.lotId on each dispose.
```

## Output

Emit both CSV (one row per disposal, IRS Form 8949-shaped columns: description,
acquired, disposed, proceeds, basis, gain) and JSON (`TaxLedger`). Always surface
the not-tax-advice disclaimer and `ledger.flagged` (ambiguous lots) for CPA review.

```
disclaimer = "This ledger is a record-keeping aid, not tax advice. " +
  "LP add/remove taxability is unsettled; ambiguous lots are flagged for a CPA. " +
  "Per-wallet basis is mandatory since 2025-01-01 (Rev Proc 2024-28). " +
  "Confirm 2026 Form 1099-DA reconciliation and spec-ID election timing."
```

See `rebalancing.md` (close emits remove + fee events), `positions.md`
(`unclaimedFees` valuation), `kamino-vaults.md` (auto-compound ambiguity).
