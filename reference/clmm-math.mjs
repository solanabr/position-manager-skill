// Concentrated-liquidity math (Uniswap-v3 style). Pure functions, zero deps.
// Conventions: token0 = base (X), token1 = quote (Y), price P = quote per base.
// Runnable reference for the TS snippets in skill/impermanent-loss.md.

/** Token amounts held by liquidity L at price P within [Pa, Pb]. */
export function amountsForLiquidity(L, P, Pa, Pb) {
  const sp = Math.sqrt(P), spa = Math.sqrt(Pa), spb = Math.sqrt(Pb);
  if (P <= Pa) return { x: L * (1 / spa - 1 / spb), y: 0 };
  if (P >= Pb) return { x: 0, y: L * (spb - spa) };
  return { x: L * (1 / sp - 1 / spb), y: L * (sp - spa) };
}

/** Recover L from a deposit (x,y) made at P0 in [Pa,Pb]; use the binding leg. */
export function liquidityForAmounts(x, y, P0, Pa, Pb) {
  const sp = Math.sqrt(P0), spa = Math.sqrt(Pa), spb = Math.sqrt(Pb);
  if (P0 <= Pa) return x / (1 / spa - 1 / spb);
  if (P0 >= Pb) return y / (spb - spa);
  return Math.min(x / (1 / sp - 1 / spb), y / (sp - spa));
}

/** Position value in quote (token1) at price P. */
export function positionValue(L, P, Pa, Pb) {
  const { x, y } = amountsForLiquidity(L, P, Pa, Pb);
  return x * P + y;
}

/** IL vs HODL of the entry basket; evaluated at P1. il <= 0. */
export function estimateIL({ Pa, Pb, P0, P1, L, deposit }) {
  const liq = L ?? liquidityForAmounts(deposit.x, deposit.y, P0, Pa, Pb);
  const { x: x0, y: y0 } = amountsForLiquidity(liq, P0, Pa, Pb);
  const vHodl = x0 * P1 + y0;
  const vLp = positionValue(liq, P1, Pa, Pb);
  return {
    il: vLp / vHodl - 1,
    vLp,
    vHodl,
    ilAtLower: positionValue(liq, Pa, Pa, Pb) / (x0 * Pa + y0) - 1,
    ilAtUpper: positionValue(liq, Pb, Pa, Pb) / (x0 * Pb + y0) - 1,
  };
}

/** Fee APR needed over `years` to offset current IL. */
export function breakEvenAPR(il, years) {
  return Math.max(0, -il) / years;
}
