import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectDeal, shouldExpire, type PriceContext } from '../src/engine/detector.ts';

const base: PriceContext = {
  price: 15_999_00, previousPrice: 21_999_00, listPrice: 22_999_00, median30: 21_999_00,
  lowestBefore: 20_999_00, historyDays: 60, stock: 'in_stock', rating: 4.7, reviewsCount: 1890,
};

test('27% real drop to a new low -> all_time_low (below the 40% big-discount bar)', () => {
  const d = detectDeal(base)!;
  assert.equal(d.type, 'all_time_low');
  assert.equal(d.realDiscountPct, 27);
  assert.equal(d.storeDiscountPct, 30);
  assert.equal(d.isAllTimeLow, true);
});

test('inflated store badge alone is not a big discount', () => {
  // Store says -60% but the real price barely moved (5%)
  const d = detectDeal({ ...base, price: 20_899_00, previousPrice: 21_999_00, listPrice: 52_000_00, lowestBefore: 19_000_00 });
  assert.equal(d, null);
});

test('70%+ sudden drop -> price_error with high score', () => {
  const d = detectDeal({ ...base, price: 2_199_00, previousPrice: 7_899_00, median30: 7_899_00, listPrice: 8_999_00 })!;
  assert.equal(d.type, 'price_error');
  assert.ok(d.score >= 90);
});

test('15% drop without big discount -> price_drop', () => {
  const d = detectDeal({ ...base, price: 18_499_00, previousPrice: 21_999_00, median30: 21_999_00, listPrice: null, lowestBefore: 17_000_00 })!;
  assert.equal(d.type, 'price_drop');
  assert.equal(d.dropPct, 16);
});

test('all-time low needs enough history', () => {
  const ctx = { ...base, price: 20_000_00, previousPrice: 21_999_00, median30: 21_999_00, listPrice: null, lowestBefore: 20_500_00 };
  assert.equal(detectDeal({ ...ctx, historyDays: 60 })?.type, 'all_time_low');
  assert.equal(detectDeal({ ...ctx, historyDays: 3 }), null);
});

test('ignores out of stock, first sighting and cheap items', () => {
  assert.equal(detectDeal({ ...base, stock: 'out_of_stock' }), null);
  assert.equal(detectDeal({ ...base, previousPrice: null, median30: null }), null);
  assert.equal(detectDeal({ ...base, price: 20_00, previousPrice: 90_00, median30: 90_00 }), null);
});

test('category threshold is respected', () => {
  const ctx = { ...base, price: 7_500_00, previousPrice: 10_000_00, median30: 10_000_00, listPrice: null, lowestBefore: 7_000_00 };
  assert.equal(detectDeal(ctx, { ...defaultRules(), hotDiscountPct: 25 })?.type, 'big_discount');
  assert.equal(detectDeal(ctx, { ...defaultRules(), hotDiscountPct: 40 })?.type, 'price_drop');
});

test('deal expiry', () => {
  assert.equal(shouldExpire(1000, 1040, 'in_stock'), false);
  assert.equal(shouldExpire(1000, 1100, 'in_stock'), true);
  assert.equal(shouldExpire(1000, 900, 'out_of_stock'), true);
});

import { DEFAULT_RULES } from '../src/engine/detector.ts';
function defaultRules() { return { ...DEFAULT_RULES }; }

test('45% real discount -> big_discount', () => {
  const d = detectDeal({ ...base, price: 12_000_00 })!;
  assert.equal(d.type, 'big_discount');
  assert.equal(d.realDiscountPct, 45);
});
