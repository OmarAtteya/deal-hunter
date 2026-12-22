import * as cheerio from 'cheerio';
import { parsePrice } from '../lib/money.ts';
import { fetchHtml, sleep, jitter } from './http.ts';
import type { OfferSnapshot, StockStatus, StoreAdapter } from './types.ts';
import type { StoreDef } from '../stores.ts';

/**
 * Generic adapter for any store that publishes schema.org Product data (JSON-LD or microdata).
 * Stores add this markup so Google Shopping can show their prices, which makes it far more
 * stable than site-specific CSS selectors.
 */

type Json = Record<string, any>;

function* walkJsonLd(node: unknown): Generator<Json> {
  if (Array.isArray(node)) for (const n of node) yield* walkJsonLd(n);
  else if (node && typeof node === 'object') {
    const o = node as Json;
    yield o;
    if (o['@graph']) yield* walkJsonLd(o['@graph']);
    if (o.itemListElement) yield* walkJsonLd(o.itemListElement);
    if (o.item) yield* walkJsonLd(o.item);
  }
}

const isType = (o: Json, t: string) => [o['@type']].flat().some((x) => String(x).toLowerCase() === t.toLowerCase());

const toPiasters = (v: unknown): number | null =>
  typeof v === 'number' ? Math.round(v * 100) : parsePrice(v == null ? null : String(v));

function availability(v: unknown): StockStatus {
  const s = String(v ?? '').toLowerCase();
  if (!s) return 'unknown';
  if (s.includes('outofstock') || s.includes('soldout') || s.includes('discontinued')) return 'out_of_stock';
  if (s.includes('limited')) return 'low_stock';
  return 'in_stock';
}

/** Parse every Product found in a page (a product page has one, some listing pages have many). */
export function parseSchemaProducts(html: string, pageUrl: string): OfferSnapshot[] {
  const $ = cheerio.load(html);
  const out: OfferSnapshot[] = [];

  $('script[type="application/ld+json"]').each((_, el) => {
    let data: unknown;
    try { data = JSON.parse($(el).contents().text().trim()); } catch { return; }
    for (const o of walkJsonLd(data)) {
      if (!isType(o, 'Product') && !isType(o, 'ProductGroup')) continue;
      const offerNode = [o.offers].flat().find(Boolean) as Json | undefined;
      const offers = offerNode && isType(offerNode, 'AggregateOffer') ? offerNode : offerNode;
      if (!offers) continue;
      const currency = String(offers.priceCurrency ?? 'EGP').toUpperCase();
      if (currency !== 'EGP') continue;
      const price = toPiasters(offers.price ?? offers.lowPrice ?? offers.priceSpecification?.price);
      if (!price) continue;
      // "Was" price: StrikethroughPrice spec or highPrice of an AggregateOffer
      const specs = [offers.priceSpecification].flat().filter(Boolean) as Json[];
      const strike = specs.find((p) => String(p.priceType ?? '').toLowerCase().includes('strikethrough'));
      const list = toPiasters(strike?.price ?? (offers.highPrice !== offers.lowPrice ? offers.highPrice : null));
      const url = new URL(String(offers.url ?? o.url ?? pageUrl), pageUrl).toString().split('#')[0]!;
      const image = [o.image].flat().map((i: any) => (typeof i === 'string' ? i : i?.url)).find(Boolean);
      const sku = String(o.sku ?? o.productID ?? o.mpn ?? offers.sku ?? url.replace(/[?#].*$/, '').split('/').filter(Boolean).pop() ?? '');
      if (!sku) continue;
      out.push({
        storeSku: sku.slice(0, 120),
        url: url.split('?')[0]!,
        title: String(o.name ?? '').trim(),
        imageUrl: image ? new URL(image, pageUrl).toString() : undefined,
        pricePiasters: price,
        listPricePiasters: list && list > price ? list : undefined,
        stock: availability(offers.availability),
        rating: o.aggregateRating?.ratingValue != null ? Number(o.aggregateRating.ratingValue) : undefined,
        reviewsCount: o.aggregateRating?.reviewCount != null ? Number(o.aggregateRating.reviewCount)
          : o.aggregateRating?.ratingCount != null ? Number(o.aggregateRating.ratingCount) : undefined,
        brand: typeof o.brand === 'string' ? o.brand : o.brand?.name,
        gtin: o.gtin13 ?? o.gtin ?? o.gtin12 ?? o.gtin14 ?? undefined,
      });
    }
  });

  // Fallback: Open Graph product meta tags (common on Shopify/Magento/SFCC)
  if (!out.length) {
    const amount = $('meta[property="product:price:amount"], meta[property="og:price:amount"]').attr('content');
    const currency = ($('meta[property="product:price:currency"], meta[property="og:price:currency"]').attr('content') ?? 'EGP').toUpperCase();
    const price = toPiasters(amount);
    const title = $('meta[property="og:title"]').attr('content') ?? $('h1').first().text().trim();
    if (price && currency === 'EGP' && title) {
      out.push({
        storeSku: ($('meta[property="product:retailer_item_id"]').attr('content') ?? pageUrl.split('?')[0]!.split('/').filter(Boolean).pop() ?? '').slice(0, 120),
        url: pageUrl.split('?')[0]!,
        title,
        imageUrl: $('meta[property="og:image"]').attr('content'),
        pricePiasters: price,
        stock: availability($('meta[property="product:availability"], meta[property="og:availability"]').attr('content')),
      });
    }
  }
  return out.filter((p) => p.title && p.storeSku);
}

/** Product links on a listing page that match the store's product URL pattern. */
export function extractProductLinks(html: string, pageUrl: string, pattern?: RegExp): string[] {
  const $ = cheerio.load(html);
  const links = new Set<string>();
  $('a[href]').each((_, a) => {
    try {
      const u = new URL($(a).attr('href')!, pageUrl);
      u.hash = '';
      u.search = '';
      const href = u.toString();
      if (pattern ? pattern.test(href) : /\/p\/|\/product|\.html$/.test(href)) links.add(href);
    } catch { /* ignore bad hrefs */ }
  });
  return [...links];
}

function sitemapUrls(xml: string): string[] {
  return [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1]!.replace(/&amp;/g, '&'));
}

export function createSchemaAdapter(store: StoreDef, opts: { maxProductPagesPerListing?: number } = {}): StoreAdapter {
  const maxPages = opts.maxProductPagesPerListing ?? 30;
  const origin = new URL(store.baseUrl).origin;
  const sitemapCursor = { i: 0 };

  async function readProductPages(urls: string[]): Promise<OfferSnapshot[]> {
    const out: OfferSnapshot[] = [];
    for (const u of urls.slice(0, maxPages)) {
      const html = await fetchHtml(store.code, u);
      const p = parseSchemaProducts(html, u)[0];
      if (p) out.push({ ...p, url: u });
      await sleep(jitter(2500));
    }
    return out;
  }

  return {
    code: store.code,
    ratePerMinute: 20,

    async fetchOffers(refs) {
      const out = new Map<string, OfferSnapshot | null>();
      for (const ref of refs) {
        const html = await fetchHtml(store.code, ref.url);
        const p = html ? parseSchemaProducts(html, ref.url)[0] : undefined;
        out.set(ref.storeSku, p ? { ...p, storeSku: ref.storeSku, url: ref.url } : null);
        await sleep(jitter(2500));
      }
      return out;
    },

    async discover(path) {
      if (path === 'sitemap') {
        // Walk the sitemap index, take the next slice of product URLs each run (round-robin)
        const index = sitemapUrls(await fetchHtml(store.code, `${origin}/sitemap.xml`));
        const productMaps = index.filter((u) => /product/i.test(u) && u.endsWith('.xml'));
        const all: string[] = [];
        for (const m of productMaps.slice(0, 5)) all.push(...sitemapUrls(await fetchHtml(store.code, m)));
        const urls = all.filter((u) => !store.productUrl || store.productUrl.test(u));
        const start = sitemapCursor.i % Math.max(1, urls.length);
        sitemapCursor.i += maxPages;
        return readProductPages(urls.slice(start, start + maxPages));
      }
      const pageUrl = path.startsWith('http') ? path : origin + path;
      const html = await fetchHtml(store.code, pageUrl);
      // Some listing pages embed an ItemList of full Products: use them directly (1 request)
      const inline = parseSchemaProducts(html, pageUrl);
      if (inline.length >= 3) return inline;
      return readProductPages(extractProductLinks(html, pageUrl, store.productUrl));
    },
  };
}
