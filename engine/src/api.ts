import { pool } from './lib/db.ts';

/** JSON API consumed by the website (same origin). Prices are returned in EGP. */

const CAT_MAP: Record<string, string> = {
  'mobiles-electronics': 'mobiles', 'computers-gaming': 'computers', 'home-appliances': 'appliances',
  'beauty-fragrance': 'beauty', 'baby-kids': 'baby', fashion: 'fashion', supermarket: 'supermarket', sports: 'sports',
};
const CAT_ICON: Record<string, string> = {
  mobiles: 'Smartphone', computers: 'Laptop', appliances: 'Refrigerator', beauty: 'Sparkles',
  baby: 'Baby', fashion: 'Shirt', supermarket: 'ShoppingBasket', sports: 'Dumbbell', other: 'Tag',
};
const TINTS: [string, string][] = [['#1e293b', '#64748b'], ['#7c2d12', '#fdba74'], ['#14532d', '#4ade80'], ['#1e3a8a', '#93c5fd'],
  ['#4c1d95', '#c4b5fd'], ['#831843', '#f9a8d4'], ['#134e4a', '#5eead4'], ['#422006', '#fbbf24']];
const egp = (p: number | null | undefined) => (p == null ? null : Math.round(p) / 100);

interface Row {
  id: number; slug: string; title_ar: string; title_en: string | null; image_url: string | null; cat: string | null;
  brand: string | null; lowest: number | null; clicks: number;
  deal_type: string | null; deal_score: number | null; deal_at: Date | null; price_error: boolean | null; flash_ends_at: Date | null;
  offers: { offerId: number; store: string; price: number; listPrice: number | null; shipping: number | null; rating: number | null; reviews: number; stock: string; url: string }[];
  history: number[] | null; median30: number | null;
}

function toProduct(r: Row) {
  const cat = CAT_MAP[r.cat ?? ''] ?? 'other';
  return {
    id: r.id,
    slug: r.slug,
    category: cat,
    icon: CAT_ICON[cat],
    tint: TINTS[r.id % TINTS.length],
    brand: r.brand ?? '',
    image: r.image_url,
    title: { ar: r.title_ar, en: r.title_en ?? r.title_ar },
    median30: egp(r.median30) ?? egp(r.offers[0]?.price)!,
    lowestEver: egp(r.lowest) ?? egp(r.offers[0]?.price)!,
    sold: r.clicks,
    history: (r.history?.length ? r.history : [r.offers[0]?.price ?? 0]).map((x) => egp(x)!),
    priceError: !!r.price_error,
    dealType: r.deal_type,
    dealScore: r.deal_score,
    detectedAt: r.deal_at,
    flashEndsAt: r.flash_ends_at ? new Date(r.flash_ends_at).getTime() : undefined,
    offers: r.offers.map((o) => ({
      offerId: o.offerId, store: o.store, price: egp(o.price)!, listPrice: egp(o.listPrice) ?? egp(o.price)!,
      shipping: egp(o.shipping) ?? 0, rating: o.rating ?? 0, reviews: o.reviews ?? 0, stock: o.stock,
    })),
  };
}

const PRODUCT_SQL = `
  SELECT p.id, p.slug, p.title_ar, p.title_en, p.image_url, c.slug AS cat, b.name_en AS brand,
         p.lowest_price_ever_piasters AS lowest,
         (SELECT count(*)::int FROM click_events ce JOIN offers o2 ON o2.id = ce.offer_id WHERE o2.product_id = p.id) AS clicks,
         d.type AS deal_type, d.score AS deal_score, d.detected_at AS deal_at, d.is_price_error_suspected AS price_error, d.expires_at AS flash_ends_at,
         (SELECT json_agg(json_build_object('offerId', o.id, 'store', s.code, 'price', o.current_price_piasters,
                   'listPrice', o.list_price_piasters, 'shipping', o.shipping_piasters, 'rating', o.rating,
                   'reviews', o.reviews_count, 'stock', o.stock, 'url', o.url) ORDER BY o.total_cost_piasters)
            FROM offers o JOIN stores s ON s.id = o.store_id
           WHERE o.product_id = p.id AND o.is_active) AS offers,
         (SELECT array_agg(h.price_piasters ORDER BY h.recorded_at)
            FROM (SELECT price_piasters, recorded_at FROM price_history
                   WHERE offer_id = p.best_offer_id ORDER BY recorded_at DESC LIMIT 12) h) AS history,
         (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY price_piasters)::int FROM price_history
           WHERE offer_id = p.best_offer_id AND recorded_at > now() - interval '30 days') AS median30
    FROM products p
    LEFT JOIN categories c ON c.id = p.category_id
    LEFT JOIN brands b ON b.id = p.brand_id
    LEFT JOIN LATERAL (
      SELECT type, score, detected_at, is_price_error_suspected, expires_at FROM deals
       WHERE product_id = p.id AND status = 'active' AND confirmed_at IS NOT NULL
       ORDER BY score DESC LIMIT 1) d ON true`;

export async function listProducts(limit = 200) {
  const { rows } = await pool.query<Row>(
    `${PRODUCT_SQL}
      WHERE p.is_active AND p.best_price_piasters IS NOT NULL
      ORDER BY d.score DESC NULLS LAST, p.updated_at DESC
      LIMIT $1`, [Math.min(limit, 500)]);
  return rows.filter((r) => r.offers?.length).map(toProduct);
}

/** "نزل دلوقتي": deals confirmed after `since`, newest first. */
export async function newDeals(since?: Date, limit = 30) {
  const { rows } = await pool.query<Row & { deal_id: number }>(
    `${PRODUCT_SQL}
      WHERE p.id IN (SELECT product_id FROM deals
                      WHERE status = 'active' AND confirmed_at IS NOT NULL AND confirmed_at > $1)
      ORDER BY d.detected_at DESC NULLS LAST
      LIMIT $2`, [since ?? new Date(Date.now() - 24 * 3600_000), Math.min(limit, 100)]);
  return rows.filter((r) => r.offers?.length).map(toProduct);
}

export async function storeStats() {
  const { rows } = await pool.query(
    `SELECT s.code, s.name_ar, s.name_en, s.brand_color AS color, s.is_active,
            (SELECT count(*)::int FROM offers o WHERE o.store_id = s.id AND o.is_active) AS offers,
            (SELECT max(finished_at) FROM crawl_runs r WHERE r.store_id = s.id AND r.items_ok > 0) AS last_ok,
            (SELECT count(*)::int FROM crawl_runs r WHERE r.store_id = s.id AND r.started_at > now() - interval '1 hour') AS runs_1h,
            (SELECT count(*)::int FROM crawl_runs r WHERE r.store_id = s.id AND r.started_at > now() - interval '1 hour' AND r.items_failed > 0) AS failed_1h,
            (SELECT r.error_sample FROM crawl_runs r WHERE r.store_id = s.id AND r.error_sample IS NOT NULL ORDER BY r.id DESC LIMIT 1) AS last_error,
            (SELECT max(r.started_at) FROM crawl_runs r WHERE r.store_id = s.id) AS last_attempt
       FROM stores s ORDER BY s.id`);
  return rows;
}
