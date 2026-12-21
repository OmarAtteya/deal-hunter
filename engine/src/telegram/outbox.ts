import type pg from 'pg';
import { config } from '../config.ts';
import { goLink } from '../lib/affiliate.ts';
import { log } from '../lib/log.ts';
import { formatDealMessage, formatWatchAlert, type TelegramPayload } from './format.ts';

/**
 * Transactional outbox: alerts are rows in telegram_alerts written in the SAME transaction
 * as the deal. The sender (sender.ts) delivers them. No message is lost if Telegram is down,
 * and `dedupe_key` guarantees a deal is never posted twice to the same chat.
 */

interface DealRow {
  deal_id: number; offer_id: number; product_id: number | null; type: any; score: number;
  price_piasters: number; previous_price_piasters: number; reference_price_piasters: number;
  store_list_price_piasters: number | null; real_discount_pct: number; store_discount_pct: number | null;
  is_all_time_low: boolean; is_price_error_suspected: boolean; expires_at: Date | null;
  title: string; image_url: string | null; shipping_piasters: number | null;
  store_code: string; store_name_ar: string; category_id: number | null; category_name_ar: string | null;
  product_slug: string | null;
}

async function loadDeal(c: pg.PoolClient, dealId: number): Promise<DealRow | undefined> {
  const { rows } = await c.query<DealRow>(
    `SELECT d.id AS deal_id, d.offer_id, d.product_id, d.type, d.score, d.price_piasters, d.previous_price_piasters,
            d.reference_price_piasters, d.store_list_price_piasters, d.real_discount_pct, d.store_discount_pct,
            d.is_all_time_low, d.is_price_error_suspected, d.expires_at,
            COALESCE(p.title_ar, o.title_raw) AS title, COALESCE(p.image_url, o.image_url_raw) AS image_url,
            o.shipping_piasters, s.code AS store_code, s.name_ar AS store_name_ar,
            p.category_id, cat.name_ar AS category_name_ar, p.slug AS product_slug
       FROM deals d
       JOIN offers o ON o.id = d.offer_id
       JOIN stores s ON s.id = o.store_id
       LEFT JOIN products p ON p.id = d.product_id
       LEFT JOIN categories cat ON cat.id = p.category_id
      WHERE d.id = $1`,
    [dealId],
  );
  return rows[0];
}

/** Cairo local hour, for quiet hours. */
function cairoHour(d = new Date()): number {
  return Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: config.timezone }).format(d));
}

export async function enqueueChannelPosts(c: pg.PoolClient, dealId: number): Promise<number> {
  const deal = await loadDeal(c, dealId);
  if (!deal) return 0;

  const { rows: channels } = await c.query<{
    id: number; chat_id: number; category_ids: number[] | null; min_score: number; min_discount_pct: number;
    max_posts_per_hour: number; quiet_start: number | null; quiet_end: number | null;
  }>(
    `SELECT id, chat_id, category_ids, min_score, min_discount_pct, max_posts_per_hour,
            lower(quiet_hours) AS quiet_start, upper(quiet_hours) AS quiet_end
       FROM telegram_channels WHERE is_active`,
  );

  const payload = formatDealMessage({
    title: deal.title,
    storeCode: deal.store_code,
    storeNameAr: deal.store_name_ar,
    categoryTag: deal.category_name_ar?.split(' ')[0] ?? null,
    imageUrl: deal.image_url,
    price: deal.price_piasters,
    listPrice: deal.store_list_price_piasters,
    referencePrice: deal.reference_price_piasters,
    previousPrice: deal.previous_price_piasters,
    realDiscountPct: deal.real_discount_pct,
    storeDiscountPct: deal.store_discount_pct ?? 0,
    isAllTimeLow: deal.is_all_time_low,
    isPriceErrorSuspected: deal.is_price_error_suspected,
    type: deal.type,
    shipping: deal.shipping_piasters,
    flashEndsAt: deal.expires_at,
    buyUrl: goLink(deal.offer_id, 'tg_channel', deal.deal_id),
    compareUrl: deal.product_slug && config.webUrl ? `${config.webUrl}/p/${deal.product_slug}` : undefined,
    watchUrl: process.env.TELEGRAM_BOT_USERNAME && deal.product_id
      ? `https://t.me/${process.env.TELEGRAM_BOT_USERNAME}?start=watch_${deal.product_id}` : undefined,
  });

  let queued = 0;
  for (const ch of channels) {
    const discount = Math.max(deal.real_discount_pct, deal.store_discount_pct ?? 0);
    const categoryOk = !ch.category_ids?.length || (deal.category_id != null && ch.category_ids.includes(deal.category_id));
    const qualifies = categoryOk && (deal.is_price_error_suspected || (deal.score >= ch.min_score && discount >= ch.min_discount_pct));
    if (!qualifies) continue;

    // Hourly cap (exceptional deals, score >= 90, bypass it)
    const { rows: [{ n } = { n: 0 }] } = await c.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM telegram_alerts
        WHERE channel_id = $1 AND status IN ('queued','sent') AND created_at > now() - interval '1 hour'`, [ch.id]);
    const overCap = n >= ch.max_posts_per_hour && deal.score < 90;

    // Quiet hours: hold until the window ends (price errors still go out immediately)
    let scheduledFor = new Date();
    const h = cairoHour();
    if (ch.quiet_start != null && ch.quiet_end != null && h >= ch.quiet_start && h < ch.quiet_end && !deal.is_price_error_suspected) {
      scheduledFor = new Date(Date.now() + (ch.quiet_end - h) * 3600_000);
    }

    const { rowCount } = await c.query(
      `INSERT INTO telegram_alerts (kind, status, channel_id, chat_id, deal_id, offer_id, payload, dedupe_key, scheduled_for)
       VALUES ('channel_post', $1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (dedupe_key) DO NOTHING`,
      [overCap ? 'skipped' : 'queued', ch.id, ch.chat_id, deal.deal_id, deal.offer_id, payload,
        `channel:${ch.id}:deal:${deal.deal_id}`, scheduledFor],
    );
    if (rowCount && !overCap) queued++;
    if (overCap) log.info('channel hourly cap reached, deal skipped', { channelId: ch.id, dealId });
  }
  return queued;
}

/**
 * After a product's price changed: DM every watcher whose condition is met.
 *  - target price reached, or
 *  - dropped >= min_drop_pct since the last price we told them about, or
 *  - back in stock (if they asked)
 */
export async function enqueueWatchAlerts(c: pg.PoolClient, productId: number, previousBest: number | null, backInStock: boolean): Promise<number> {
  const { rows: [best] } = await c.query<{
    offer_id: number; price: number; store_id: number; store_name_ar: string; title: string; image_url: string | null;
  }>(
    `SELECT o.id AS offer_id, o.current_price_piasters AS price, o.store_id, s.name_ar AS store_name_ar,
            COALESCE(p.title_ar, o.title_raw) AS title, COALESCE(p.image_url, o.image_url_raw) AS image_url
       FROM products p JOIN offers o ON o.id = p.best_offer_id JOIN stores s ON s.id = o.store_id
      WHERE p.id = $1`, [productId]);
  if (!best) return 0;

  const { rows: watchers } = await c.query<{
    id: number; user_id: number; chat_id: number; target: number | null; min_drop_pct: number | null;
    last_price: number | null; store_ids: number[] | null; notify_back_in_stock: boolean;
  }>(
    `SELECT w.id, w.user_id, u.telegram_chat_id AS chat_id, w.target_price_piasters AS target, w.min_drop_pct,
            w.last_notified_price_piasters AS last_price, w.store_ids, w.notify_back_in_stock
       FROM watchlist_items w JOIN users u ON u.id = w.user_id
      WHERE w.product_id = $1 AND u.telegram_chat_id IS NOT NULL`, [productId]);

  let queued = 0;
  for (const w of watchers) {
    if (w.store_ids?.length && !w.store_ids.includes(best.store_id)) continue;
    const baseline = w.last_price ?? previousBest ?? best.price;
    const dropPct = baseline > 0 ? ((baseline - best.price) / baseline) * 100 : 0;

    let reason: 'target' | 'drop' | 'back_in_stock' | null = null;
    if (w.target != null && best.price <= w.target && (w.last_price == null || w.last_price > w.target)) reason = 'target';
    else if (w.target == null && w.min_drop_pct != null && dropPct >= w.min_drop_pct) reason = 'drop';
    else if (backInStock && w.notify_back_in_stock) reason = 'back_in_stock';
    if (!reason) continue;

    const payload: TelegramPayload = formatWatchAlert({
      title: best.title, storeNameAr: best.store_name_ar, oldPrice: baseline, newPrice: best.price,
      targetPrice: w.target, reason, buyUrl: goLink(best.offer_id, 'tg_alert'), imageUrl: best.image_url,
    });
    const kind = reason === 'target' ? 'target_price_dm' : reason === 'back_in_stock' ? 'back_in_stock_dm' : 'price_drop_dm';
    const { rowCount } = await c.query(
      `INSERT INTO telegram_alerts (kind, user_id, chat_id, offer_id, watchlist_item_id, payload, dedupe_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (dedupe_key) DO NOTHING`,
      [kind, w.user_id, w.chat_id, best.offer_id, w.id, payload, `watch:${w.id}:price:${best.price}`],
    );
    if (rowCount) {
      queued++;
      await c.query(
        `UPDATE watchlist_items SET last_notified_price_piasters = $2, last_notified_at = now() WHERE id = $1`, [w.id, best.price]);
    }
  }
  return queued;
}

/** Deal ended: un-send queued posts, and flag sent ones so the sender edits them ("انتهى العرض"). */
export async function markDealPostsExpired(c: pg.PoolClient, dealId: number) {
  await c.query(`UPDATE telegram_alerts SET status = 'skipped' WHERE deal_id = $1 AND status = 'queued'`, [dealId]);
  await c.query(
    `UPDATE telegram_alerts SET needs_edit = true
      WHERE deal_id = $1 AND status = 'sent' AND kind = 'channel_post' AND telegram_message_id IS NOT NULL`, [dealId]);
}
