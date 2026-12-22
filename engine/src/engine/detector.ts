import { pct } from '../lib/money.ts';

/**
 * Deal Detector — PURE function (no DB, no I/O) so it is easy to unit-test and tune.
 * Evaluated every time an offer's price changes.
 */

export type DealType = 'big_discount' | 'price_drop' | 'all_time_low' | 'price_error' | 'flash';

export interface PriceContext {
  price: number;                 // new price (piasters)
  previousPrice: number | null;  // last recorded price before this change
  listPrice?: number | null;     // store's "was" price (often inflated)
  median30?: number | null;      // median of price_history over 30 days (BEFORE this change)
  lowestBefore?: number | null;  // lowest recorded price before this change (90 days)
  historyDays: number;           // how many days of history we have for this offer
  stock: 'in_stock' | 'low_stock' | 'out_of_stock' | 'unknown';
  rating?: number | null;
  reviewsCount?: number | null;
  flashEndsAt?: Date | null;
}

export interface DetectorRules {
  hotDiscountPct: number;      // category threshold (deal_rules / categories.hot_deal_threshold_pct)
  minDropPct: number;          // sudden drop vs previous price
  priceErrorDropPct: number;   // drop that smells like a pricing mistake
  priceErrorOfMedian: number;  // price below this fraction of median -> suspect error
  minAtlDropPct: number;       // an all-time low must still be a real move
  minAtlHistoryDays: number;   // need enough history before claiming "lowest ever"
  minPricePiasters: number;    // ignore cheap items (noise)
}

export const DEFAULT_RULES: DetectorRules = {
  hotDiscountPct: 40,
  minDropPct: 15,
  priceErrorDropPct: 70,
  priceErrorOfMedian: 0.3,
  minAtlDropPct: 5,
  minAtlHistoryDays: 14,
  minPricePiasters: 50_00,
};

export interface Detection {
  type: DealType;
  referencePrice: number;     // honest baseline (30-day median, else previous price)
  realDiscountPct: number;    // vs referencePrice
  storeDiscountPct: number;   // vs store list price
  dropPct: number;            // vs previous price
  isAllTimeLow: boolean;
  isPriceErrorSuspected: boolean;
  score: number;              // 0–100, used for ranking + channel auto-post threshold
}

export function detectDeal(ctx: PriceContext, rules: DetectorRules = DEFAULT_RULES): Detection | null {
  const { price, previousPrice } = ctx;
  if (price <= 0 || price < rules.minPricePiasters) return null;
  if (ctx.stock === 'out_of_stock') return null;

  const referencePrice = Math.max(ctx.median30 ?? 0, 0) || previousPrice || 0;
  if (!referencePrice) return null; // first sighting: nothing to compare against yet

  const realDiscountPct = Math.max(0, pct(referencePrice, price));
  const storeDiscountPct = ctx.listPrice && ctx.listPrice > price ? pct(ctx.listPrice, price) : 0;
  const dropPct = previousPrice ? Math.max(0, pct(previousPrice, price)) : 0;

  const isAllTimeLow =
    ctx.lowestBefore != null &&
    price < ctx.lowestBefore &&
    ctx.historyDays >= rules.minAtlHistoryDays &&
    dropPct >= rules.minAtlDropPct;

  const isPriceErrorSuspected =
    dropPct >= rules.priceErrorDropPct ||
    (ctx.median30 != null && ctx.historyDays >= 7 && price < ctx.median30 * rules.priceErrorOfMedian);

  // A store "-60%" badge alone is not trusted: it must be backed by at least half that as real discount.
  const isBigDiscount =
    realDiscountPct >= rules.hotDiscountPct ||
    (storeDiscountPct >= rules.hotDiscountPct && realDiscountPct >= rules.hotDiscountPct / 2);

  const isDrop = dropPct >= rules.minDropPct;
  const isFlash = !!ctx.flashEndsAt && ctx.flashEndsAt.getTime() > Date.now() && realDiscountPct >= rules.minDropPct;

  let type: DealType | null = null;
  if (isPriceErrorSuspected) type = 'price_error';
  else if (isBigDiscount) type = 'big_discount';
  else if (isAllTimeLow) type = 'all_time_low';
  else if (isFlash) type = 'flash';
  else if (isDrop) type = 'price_drop';
  if (!type) return null;

  return {
    type,
    referencePrice,
    realDiscountPct,
    storeDiscountPct,
    dropPct,
    isAllTimeLow,
    isPriceErrorSuspected,
    score: scoreDeal({ realDiscountPct, isAllTimeLow, isPriceErrorSuspected, rating: ctx.rating, reviews: ctx.reviewsCount }),
  };
}

export function scoreDeal(d: {
  realDiscountPct: number; isAllTimeLow: boolean; isPriceErrorSuspected: boolean;
  rating?: number | null; reviews?: number | null;
}): number {
  const discount = Math.min(d.realDiscountPct, 80) / 80;              // 0..1
  const rating = d.rating ? Math.max(0, (d.rating - 3) / 2) : 0.5;    // 3★ -> 0, 5★ -> 1, unknown -> .5
  const popularity = Math.min(1, (d.reviews ?? 0) / 2000);
  let s = 55 * discount + 20 * (d.isAllTimeLow ? 1 : 0) + 15 * rating + 10 * popularity;
  if (d.isPriceErrorSuspected) s = Math.max(s, 90);                     // always surface likely errors
  return Math.round(Math.min(100, s));
}

/** A deal ends when the price climbs back above the deal price (+5% tolerance) or stock runs out. */
export function shouldExpire(dealPrice: number, newPrice: number, stock: PriceContext['stock']): boolean {
  return stock === 'out_of_stock' || newPrice > dealPrice * 1.05;
}
