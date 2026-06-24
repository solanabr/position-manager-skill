import { test } from 'node:test';
import assert from 'node:assert/strict';
import { amountsForLiquidity, estimateIL, positionValue, breakEvenAPR } from './clmm-math.mjs';
import { ewmaVol, suggestRange, rebalanceEV } from './rebalance.mjs';

const approx = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

test('amounts: below range = all base, above = all quote, in range = both', () => {
  const below = amountsForLiquidity(1000, 40, 50, 200);
  assert.equal(below.y, 0);
  assert.ok(below.x > 0);
  const above = amountsForLiquidity(1000, 250, 50, 200);
  assert.equal(above.x, 0);
  assert.ok(above.y > 0);
  const inr = amountsForLiquidity(1000, 100, 50, 200);
  assert.ok(inr.x > 0 && inr.y > 0);
});

test('IL is zero when price does not move', () => {
  const { il } = estimateIL({ Pa: 50, Pb: 200, P0: 100, P1: 100, L: 1000 });
  assert.ok(approx(il, 0));
});

test('IL is non-positive for an in-range move (LP underperforms HODL)', () => {
  const { il } = estimateIL({ Pa: 50, Pb: 200, P0: 100, P1: 130, L: 1000 });
  assert.ok(il <= 1e-9);
  assert.ok(il > -1);
});

test('edge ILs are non-positive', () => {
  const r = estimateIL({ Pa: 50, Pb: 200, P0: 100, P1: 100, L: 1000 });
  assert.ok(r.ilAtLower <= 1e-9);
  assert.ok(r.ilAtUpper <= 1e-9);
});

test('positionValue is positive and finite in range', () => {
  const v = positionValue(1000, 100, 50, 200);
  assert.ok(v > 0 && Number.isFinite(v));
});

test('breakEvenAPR: positive IL loss -> positive APR, zero when no loss', () => {
  assert.ok(approx(breakEvenAPR(-0.05, 0.5), 0.1));
  assert.equal(breakEvenAPR(0, 1), 0);
});

test('ewmaVol: flat prices => 0, varying => > 0', () => {
  assert.equal(ewmaVol([100, 100, 100, 100]), 0);
  assert.ok(ewmaVol([100, 105, 98, 103, 110]) > 0);
});

test('suggestRange is log-symmetric (lower*upper == P^2) and brackets P', () => {
  const { lower, upper } = suggestRange(100, 0.02, 24, 1);
  assert.ok(approx(lower * upper, 100 * 100, 1e-6));
  assert.ok(lower < 100 && upper > 100);
});

test('rebalanceEV: recommends when fees beat cost, not otherwise', () => {
  const good = rebalanceEV({ value: 10000, feeApr: 0.3, horizonYears: 0.25, swapValue: 5000, swapFee: 0.001 });
  assert.equal(good.recommend, true);
  assert.ok(good.ev > 0);
  const bad = rebalanceEV({ value: 10000, feeApr: 0.001, horizonYears: 0.01, swapValue: 5000, swapFee: 0.05 });
  assert.equal(bad.recommend, false);
});
