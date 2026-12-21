import { parsePrice } from '../lib/money.ts';
import { fetchHtml, sleep, jitter } from './http.ts';
import type { OfferSnapshot, StoreAdapter } from './types.ts';

/**
 * Noon Egypt — Noon is a Next.js app: product data ships as JSON inside
 * <script id="__NEXT_DATA__">. Parsing that JSON is far more stable than CSS selectors.
 * The exact JSON path changes between Noon releases, so we search the tree for the
 * first object that looks like a product (has sku + price) instead of hard-coding a path.
 * Prefer an affiliate-network product feed when available.
 */
function findProduct(node: unknown, sku: string, depth = 0): Record<string, any> | null {
  if (!node || typeof node !== 'object' || depth > 12) return null;
  const o = node as Record<string, any>;
  if ((o.sku === sku || o.sku_config === sku) && (o.price != null || o.sale_price != null)) return o;
  for (const v of Object.values(o)) {
    const hit = findProduct(v, sku, depth + 1);
    if (hit) return hit;
  }
  return null;
}

const toPiasters = (v: unknown) => (typeof v === 'number' ? Math.round(v * 100) : parsePrice(String(v ?? '')));

export const noonAdapter: StoreAdapter = {
  code: 'noon',
  ratePerMinute: 20,

  async fetchOffers(refs) {
    const out = new Map<string, OfferSnapshot | null>();
    for (const ref of refs) {
      const html = await fetchHtml('noon', ref.url);
      const json = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
      const p = json ? findProduct(JSON.parse(json), ref.storeSku) : null;
      const sale = p ? toPiasters(p.sale_price ?? p.price) : null;
      if (!p || !sale) { out.set(ref.storeSku, null); await sleep(jitter(3000)); continue; }
      out.set(ref.storeSku, {
        storeSku: ref.storeSku,
        url: ref.url,
        title: String(p.name ?? p.product_title ?? ''),
        imageUrl: p.image_key ? `https://f.nooncdn.com/p/${p.image_key}.jpg` : undefined,
        pricePiasters: sale,
        listPricePiasters: p.sale_price != null ? toPiasters(p.price) ?? undefined : undefined,
        shippingPiasters: p.is_express || p.free_delivery ? 0 : undefined,
        stock: p.is_buyable === false ? 'out_of_stock' : 'in_stock',
        rating: p.product_rating?.value ?? undefined,
        reviewsCount: p.product_rating?.count ?? undefined,
        brand: p.brand ?? undefined,
      });
      await sleep(jitter(3000));
    }
    return out;
  },
};
