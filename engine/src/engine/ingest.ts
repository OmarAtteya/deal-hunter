import type pg from 'pg';
import { tx } from '../lib/db.ts';
import { log } from '../lib/log.ts';
import type { OfferSnapshot } from '../adapters/types.ts';
import { detectDeal, shouldExpire, DEFAULT_RULES, type DetectorRules } from './detector.ts';
import { enqueueChannelPosts, enqueueWatchAlerts, markDealPostsExpired } from '../telegram/outbox.ts';
import { matchOrCreateProduct } from './match.ts';

/** How often to re-check an offer, by crawl_priority (1 = hot … 4 = stale). */
const PRIORITY_INTERVAL: Record<number, string> = { 1: '15 minutes', 2: '1 hour', 3: '6 hours', 4: '24 hours' };

export interface IngestResult {
  offerId: number;
  changed: boolean;
  dealId?: number;
  dealType?: string;
  expiredDealId?: number;
}

interface OfferRow {
  id: number;
  product_id: number | null;
  store_id: number;
  current_price_piasters: number;
  stock: string;
  crawl_priority: number;
  category_id: number | null;
  hot_deal_threshold_pct: number | null;
}

/**
 * Record one fresh snapshot of an existing offer:
 *  1. update offer, append price_history if the price/stock changed
 *  2. expire the active deal if the price went back up
 *  3. run the Deal Detector and create/confirm a deal
 *  4. refresh product aggregates and queue Telegram posts + watchlist DMs
 * Everything runs in one transaction so a crash never leaves half a deal.
 */
export async function ingestSnapshot(offerId: number, snap: OfferSnapshot, rules: Partial<DetectorRules> = {}): Promise<IngestResult> {
  return tx(async (c) => {
    const { rows } = await c.query<OfferRow>(
      `SELECT o.id, o.product_id, o.store_id, o.current_price_piasters, o.stock, o.crawl_priority,
              p.category_id, cat.hot_deal_threshold_pct
         FROM offers o
         LEFT JOIN products p ON p.id = o.product_id
         LEFT JOIN categories cat ON cat.id = p.category_id
        WHERE o.id = $1 FOR UPDATE OF o`,
      [offerId],
    );
    const prev = rows[0];
    if (!prev) throw new Error(`offer ${offerId} not found`);

    const changed = prev.current_price_piasters !== snap.pricePiasters || prev.stock !== snap.stock;
    const result: IngestResult = { offerId, changed };

    // Stats from history BEFORE this change (honest baseline for the detector)
    const stats = await historyStats(c, offerId);

    await c.query(
      `UPDATE offers SET
          current_price_piasters = $2, list_price_piasters = $3, shipping_piasters = $4, stock = $5,
          rating = COALESCE($6, rating), reviews_count = COALESCE($7, reviews_count),
          image_url_raw = COALESCE($8, image_url_raw), flash_ends_at = $9,
          last_checked_at = now(), consecutive_failures = 0,
          last_changed_at = CASE WHEN $10 THEN now() ELSE last_changed_at END,
          updated_at = now()
        WHERE id = $1`,
      [offerId, snap.pricePiasters, snap.listPricePiasters ?? null, snap.shippingPiasters ?? null, snap.stock,
        snap.rating ?? null, snap.reviewsCount ?? null, snap.imageUrl ?? null, snap.flashEndsAt ?? null, changed],
    );

    if (changed) {
      await c.query(
        `INSERT INTO price_history (offer_id, price_piasters, list_price_piasters, shipping_piasters, stock)
         VALUES ($1, $2, $3, $4, $5)`,
        [offerId, snap.pricePiasters, snap.listPricePiasters ?? null, snap.shippingPiasters ?? null, snap.stock],
      );
    }

    // --- 2. Existing active deal: expire, confirm (price errors) or keep ---
    const active = (await c.query<{ id: number; price_piasters: number; confirmed_at: Date | null; type: string }>(
      `SELECT id, price_piasters, confirmed_at, type FROM deals WHERE offer_id = $1 AND status = 'active'`, [offerId],
    )).rows[0];

    if (active && shouldExpire(active.price_piasters, snap.pricePiasters, snap.stock)) {
      await c.query(`UPDATE deals SET status = 'expired', ended_at = now() WHERE id = $1`, [active.id]);
      await markDealPostsExpired(c, active.id);
      result.expiredDealId = active.id;
      log.info('deal expired', { dealId: active.id, offerId });
    } else if (active && !active.confirmed_at) {
      // Second read still shows the error price -> confirm and post
      await c.query(`UPDATE deals SET confirmed_at = now() WHERE id = $1`, [active.id]);
      await enqueueChannelPosts(c, active.id);
      result.dealId = active.id;
      result.dealType = active.type;
      log.info('price error confirmed by second read', { dealId: active.id });
    }

    // --- 3. Detect a new deal (only when the price actually moved) ---
    const stillActive = active && result.expiredDealId === undefined;
    if (changed && !stillActive) {
      const det = detectDeal(
        {
          price: snap.pricePiasters,
          previousPrice: prev.current_price_piasters,
          listPrice: snap.listPricePiasters,
          median30: stats.median30,
          lowestBefore: stats.lowest90,
          historyDays: stats.historyDays,
          stock: snap.stock,
          rating: snap.rating,
          reviewsCount: snap.reviewsCount,
          flashEndsAt: snap.flashEndsAt,
        },
        { ...DEFAULT_RULES, hotDiscountPct: prev.hot_deal_threshold_pct ?? DEFAULT_RULES.hotDiscountPct, ...rules },
      );

      if (det) {
        // Price errors wait for a confirming second read in ~2 minutes before going public
        const needsConfirm = det.type === 'price_error';
        const { rows: [deal] } = await c.query<{ id: number }>(
          `INSERT INTO deals (offer_id, product_id, type, price_piasters, previous_price_piasters,
                              reference_price_piasters, store_list_price_piasters, real_discount_pct,
                              store_discount_pct, is_all_time_low, is_price_error_suspected, score,
                              expires_at, confirmed_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13, CASE WHEN $14 THEN NULL ELSE now() END)
           RETURNING id`,
          [offerId, prev.product_id, det.type, snap.pricePiasters, prev.current_price_piasters, det.referencePrice,
            snap.listPricePiasters ?? null, det.realDiscountPct, det.storeDiscountPct, det.isAllTimeLow,
            det.isPriceErrorSuspected, det.score, snap.flashEndsAt ?? null, needsConfirm],
        );
        result.dealId = deal!.id;
        result.dealType = det.type;
        log.info('deal detected', { dealId: deal!.id, offerId, type: det.type, score: det.score, realDiscount: det.realDiscountPct });

        if (needsConfirm) {
          await c.query(`UPDATE offers SET crawl_priority = 1, next_check_at = now() + interval '2 minutes' WHERE id = $1`, [offerId]);
        } else {
          await enqueueChannelPosts(c, deal!.id);
        }
      }
    }

    // --- 4. Product aggregates + watchlists + scheduling ---
    if (prev.product_id) {
      const before = await refreshProduct(c, prev.product_id);
      if (changed) await enqueueWatchAlerts(c, prev.product_id, before, prev.stock === 'out_of_stock' && snap.stock !== 'out_of_stock');
    }

    // Offers with an active deal are re-checked often; others by their priority
    const hasDeal = (await c.query(`SELECT 1 FROM deals WHERE offer_id = $1 AND status = 'active'`, [offerId])).rowCount;
    const pendingConfirm = result.dealType === 'price_error' && !active;
    if (!pendingConfirm) {
      const priority = hasDeal ? 1 : Math.max(2, prev.crawl_priority);
      await c.query(
        `UPDATE offers SET crawl_priority = $2, next_check_at = now() + $3::interval WHERE id = $1`,
        [offerId, priority, PRIORITY_INTERVAL[priority]],
      );
    }

    return result;
  });
}

async function historyStats(c: pg.PoolClient, offerId: number) {
  const { rows: [s] } = await c.query<{ median30: number | null; lowest90: number | null; days: number | null }>(
    `SELECT
        (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY price_piasters)
           FROM price_history WHERE offer_id = $1 AND recorded_at > now() - interval '30 days')::int AS median30,
        (SELECT min(price_piasters) FROM price_history
          WHERE offer_id = $1 AND recorded_at > now() - interval '90 days' AND stock <> 'out_of_stock') AS lowest90,
        (SELECT extract(day FROM now() - min(recorded_at))::int FROM price_history WHERE offer_id = $1) AS days`,
    [offerId],
  );
  return { median30: s?.median30 ?? null, lowest90: s?.lowest90 ?? null, historyDays: s?.days ?? 0 };
}

/** Recompute best price etc. Returns the best price BEFORE the refresh (for watchlist drop logic). */
async function refreshProduct(c: pg.PoolClient, productId: number): Promise<number | null> {
  const { rows: [p] } = await c.query<{ best_price_piasters: number | null }>(
    `SELECT best_price_piasters FROM products WHERE id = $1`, [productId]);
  await c.query(
    `WITH best AS (
        SELECT id, current_price_piasters FROM offers
         WHERE product_id = $1 AND is_active AND stock <> 'out_of_stock'
         ORDER BY total_cost_piasters LIMIT 1)
     UPDATE products p SET
        best_price_piasters = best.current_price_piasters,
        best_offer_id = best.id,
        lowest_price_ever_piasters = LEAST(COALESCE(p.lowest_price_ever_piasters, best.current_price_piasters), best.current_price_piasters),
        lowest_price_ever_at = CASE WHEN best.current_price_piasters < COALESCE(p.lowest_price_ever_piasters, 2147483647)
                                    THEN now() ELSE p.lowest_price_ever_at END,
        offers_count = (SELECT count(*) FROM offers WHERE product_id = $1 AND is_active),
        updated_at = now()
       FROM best WHERE p.id = $1`,
    [productId],
  );
  return p?.best_price_piasters ?? null;
}

/** Create an offer the first time a store listing is seen (from discover()). */
export async function upsertOffer(storeId: number, snap: OfferSnapshot, productId: number | null = null): Promise<{ id: number; created: boolean }> {
  return tx(async (c) => {
    // New listing from discovery: attach it to the same product sold by other stores (or create one)
    let matchMethod: string | null = null, matchConfidence: number | null = null;
    if (productId === null && snap.title) {
      const exists = (await c.query(`SELECT 1 FROM offers WHERE store_id = $1 AND store_sku = $2`, [storeId, snap.storeSku])).rowCount;
      if (!exists) {
        const m = await matchOrCreateProduct(c, storeId, snap);
        productId = m.productId; matchMethod = m.method; matchConfidence = m.confidence;
      }
    }
    const { rows: [r] } = await c.query<{ id: number; created: boolean }>(
      `INSERT INTO offers (store_id, store_sku, url, title_raw, image_url_raw, product_id,
                           current_price_piasters, list_price_piasters, shipping_piasters, stock,
                           rating, reviews_count, match_method, match_confidence, last_checked_at, last_changed_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14, now(), now())
       ON CONFLICT (store_id, store_sku) DO UPDATE SET title_raw = EXCLUDED.title_raw
       RETURNING id, (xmax = 0) AS created`,
      [storeId, snap.storeSku, snap.url, snap.title, snap.imageUrl ?? null, productId, snap.pricePiasters,
        snap.listPricePiasters ?? null, snap.shippingPiasters ?? null, snap.stock, snap.rating ?? null, snap.reviewsCount ?? 0,
        matchMethod, matchConfidence],
    );
    if (r!.created) {
      await c.query(
        `INSERT INTO price_history (offer_id, price_piasters, list_price_piasters, shipping_piasters, stock) VALUES ($1,$2,$3,$4,$5)`,
        [r!.id, snap.pricePiasters, snap.listPricePiasters ?? null, snap.shippingPiasters ?? null, snap.stock],
      );
      if (productId) await refreshProduct(c, productId);
    }
    return r!;
  });
}
