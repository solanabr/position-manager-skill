/**
 * Per-wallet tax-lot ledger for LP activity. PURE compute, no network.
 *
 * RECORD-KEEPING AID, NOT TAX ADVICE. LP add/remove taxability is unsettled
 * (deposit/withdraw may or may not be a disposal depending on facts and your
 * jurisdiction's treatment). This builder FLAGS ambiguous lots for CPA review
 * rather than guessing.
 *
 * IRS context (last-verified 2026-06): per-wallet cost-basis became mandatory
 * Jan 1 2025 (Rev Proc 2024-28) -> lots are tracked PER WALLET, never pooled
 * across wallets. For 2026 the new items are broker 1099-DA cost-basis
 * reporting and the expiry of Notice 2025-7 spec-ID transitional relief; if
 * you used the global/standing-order method under that relief, confirm your
 * 2026 spec-ID records with a CPA.
 *
 * Methods: FIFO (default), HIFO, SPECID (caller supplies lotId to dispose).
 */

export type TaxMethod = "FIFO" | "HIFO" | "SPECID";

export type LpEventType =
  | "acquire"       // bought / received an asset (creates a lot)
  | "lpAdd"         // deposited an asset into an LP position (AMBIGUOUS)
  | "lpRemove"      // withdrew an asset from an LP position (AMBIGUOUS)
  | "feeClaim"      // claimed LP fees (income at FMV; new zero-cost-deferred lot)
  | "dispose";      // sold / swapped out (closes lot(s), realizes gain/loss)

export interface LpEvent {
  /** Unix seconds; ordering key. */
  t: number;
  type: LpEventType;
  /** Wallet that owns the lot (per-wallet basis is mandatory). */
  wallet: string;
  /** Asset mint / symbol the event concerns. */
  asset: string;
  /** Quantity in decimal units of the asset (positive). */
  qty: number;
  /** Per-unit fair-market value in USD at event time. */
  priceUsd: number;
  /** For SPECID dispose: explicit lot id to draw from. */
  lotId?: string;
  /** Free-form source ref (tx sig, venue) for the audit trail. */
  ref?: string;
}

/** An open or closed tax lot (per wallet, per asset). */
export interface TaxLot {
  lotId: string;
  wallet: string;
  asset: string;
  /** Remaining open quantity (0 when fully disposed). */
  qtyOpen: number;
  /** Original acquired quantity. */
  qtyAcquired: number;
  /** Per-unit cost basis in USD. */
  costBasisUsd: number;
  /** Acquisition time (unix seconds). */
  acquiredAt: number;
  /** True if the lot's basis/disposal treatment is uncertain (CPA review). */
  ambiguous: boolean;
  /** Why it was flagged, if ambiguous. */
  ambiguityReason?: string;
}

/** A realized disposal row (one per lot consumed by a dispose/lpRemove). */
export interface DisposalRow {
  lotId: string;
  wallet: string;
  asset: string;
  qty: number;
  proceedsUsd: number;
  costBasisUsd: number;
  gainUsd: number;
  /** "long" if held > 365 days, else "short". */
  term: "long" | "short";
  acquiredAt: number;
  disposedAt: number;
  ambiguous: boolean;
  ambiguityReason?: string;
}

export interface TaxLedger {
  method: TaxMethod;
  /** Remaining open lots after processing all events. */
  openLots: TaxLot[];
  /** Realized disposals in event order. */
  disposals: DisposalRow[];
  /** Lots requiring CPA review (subset reference of openLots + disposals). */
  flagged: Array<{ lotId: string; reason: string }>;
  /** Total realized gain/loss in USD. */
  totalRealizedUsd: number;
}

const ONE_YEAR_SEC = 365 * 24 * 3600;

function key(wallet: string, asset: string): string {
  return `${wallet}|${asset}`;
}

/** Pick the next lot to draw from per method (FIFO/HIFO/SPECID). */
function pickLot(lots: TaxLot[], method: TaxMethod, lotId?: string): TaxLot | undefined {
  const open = lots.filter((l) => l.qtyOpen > 1e-12);
  if (open.length === 0) return undefined;
  if (method === "SPECID") {
    if (!lotId) throw new Error("buildTaxLots: SPECID requires event.lotId on dispose");
    return open.find((l) => l.lotId === lotId);
  }
  if (method === "HIFO") {
    return open.reduce((hi, l) => (l.costBasisUsd > hi.costBasisUsd ? l : hi));
  }
  // FIFO
  return open.reduce((first, l) => (l.acquiredAt < first.acquiredAt ? l : first));
}

/**
 * Build a per-wallet tax-lot ledger from LP events.
 * Lots are NEVER pooled across wallets (per-wallet basis, Rev Proc 2024-28).
 * lpAdd/lpRemove are flagged AMBIGUOUS (taxability unsettled) for CPA review.
 */
export function buildTaxLots(events: LpEvent[], method: TaxMethod = "FIFO"): TaxLedger {
  const sorted = [...events].sort((a, b) => a.t - b.t);
  const lotsByKey = new Map<string, TaxLot[]>();
  const disposals: DisposalRow[] = [];
  let seq = 0;

  const ensure = (wallet: string, asset: string): TaxLot[] => {
    const k = key(wallet, asset);
    let arr = lotsByKey.get(k);
    if (!arr) lotsByKey.set(k, (arr = []));
    return arr;
  };

  const addLot = (e: LpEvent, ambiguous: boolean, reason?: string): void => {
    ensure(e.wallet, e.asset).push({
      lotId: `lot-${++seq}`,
      wallet: e.wallet,
      asset: e.asset,
      qtyOpen: e.qty,
      qtyAcquired: e.qty,
      costBasisUsd: e.priceUsd,
      acquiredAt: e.t,
      ambiguous,
      ambiguityReason: reason,
    });
  };

  const disposeFrom = (e: LpEvent, ambiguous: boolean, reason?: string): void => {
    const lots = ensure(e.wallet, e.asset);
    let remaining = e.qty;
    let guard = 0;
    while (remaining > 1e-12) {
      if (++guard > 100_000) throw new Error("buildTaxLots: dispose loop guard tripped");
      const lot = pickLot(lots, method, e.lotId);
      if (!lot) {
        // Disposing more than held: emit a flagged zero-basis row (missing acquisition).
        disposals.push({
          lotId: "MISSING",
          wallet: e.wallet,
          asset: e.asset,
          qty: remaining,
          proceedsUsd: remaining * e.priceUsd,
          costBasisUsd: 0,
          gainUsd: remaining * e.priceUsd,
          term: "short",
          acquiredAt: e.t,
          disposedAt: e.t,
          ambiguous: true,
          ambiguityReason: "dispose exceeds tracked basis (missing acquisition lot)",
        });
        break;
      }
      const take = Math.min(remaining, lot.qtyOpen);
      const proceeds = take * e.priceUsd;
      const cost = take * lot.costBasisUsd;
      const term: "long" | "short" = e.t - lot.acquiredAt > ONE_YEAR_SEC ? "long" : "short";
      const rowAmbiguous = ambiguous || lot.ambiguous;
      disposals.push({
        lotId: lot.lotId,
        wallet: e.wallet,
        asset: e.asset,
        qty: take,
        proceedsUsd: proceeds,
        costBasisUsd: cost,
        gainUsd: proceeds - cost,
        term,
        acquiredAt: lot.acquiredAt,
        disposedAt: e.t,
        ambiguous: rowAmbiguous,
        ambiguityReason: reason ?? lot.ambiguityReason,
      });
      lot.qtyOpen -= take;
      remaining -= take;
    }
  };

  const LP_AMBIGUITY = "LP add/remove taxability is unsettled; confirm disposal treatment with a CPA";

  for (const e of sorted) {
    switch (e.type) {
      case "acquire":
        addLot(e, false);
        break;
      case "feeClaim":
        // Claimed fees are income at FMV -> new lot with basis = FMV at claim.
        addLot(e, false);
        break;
      case "lpAdd":
        // May or may not be a disposal. Track the deposited units as a lot but
        // flag it: if your jurisdiction treats LP entry as a swap, this is a
        // taxable event needing a dispose row instead.
        addLot(e, true, LP_AMBIGUITY);
        break;
      case "lpRemove":
        // Withdrawal back to wallet; flagged for the same reason.
        disposeFrom(e, true, LP_AMBIGUITY);
        break;
      case "dispose":
        disposeFrom(e, false);
        break;
      default:
        throw new Error(`buildTaxLots: unknown event type ${(e as LpEvent).type}`);
    }
  }

  const openLots: TaxLot[] = [];
  for (const arr of lotsByKey.values()) {
    for (const l of arr) if (l.qtyOpen > 1e-12) openLots.push(l);
  }

  const flagged: Array<{ lotId: string; reason: string }> = [];
  for (const l of openLots) {
    if (l.ambiguous && l.ambiguityReason) flagged.push({ lotId: l.lotId, reason: l.ambiguityReason });
  }
  for (const d of disposals) {
    if (d.ambiguous && d.ambiguityReason) flagged.push({ lotId: d.lotId, reason: d.ambiguityReason });
  }

  const totalRealizedUsd = disposals.reduce((s, d) => s + d.gainUsd, 0);

  return { method, openLots, disposals, flagged, totalRealizedUsd };
}
