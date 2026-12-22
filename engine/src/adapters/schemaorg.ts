import * as cheerio from 'cheerio';
import { parsePrice } from '../lib/money.ts';
import { fetchHtml, sleep, jitter } from './http.ts';
import { AdapterBlockedError, type OfferSnapshot, type StockStatus, type StoreAdapter } from './types.ts';
import type { StoreDef } from '../stores.ts';
import { renderHtml } from './render.ts';
import { parseCardProducts, parseDomProduct, parseEmbeddedProducts } from './extract.ts';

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

  // Fallback: schema.org microdata (itemprop attributes, common on older Magento/WooCommerce themes)
  if (!out.length) {
    const scope = $('[itemtype*="schema.org/Product"]').first();
    if (scope.length) {
      const prop = (n: string) => {
        const el = scope.find(`[itemprop="${n}"]`).first();
        return el.attr('content') ?? el.attr('href') ?? el.attr('src') ?? el.text().trim();
      };
      const price = toPiasters(prop('price') || prop('lowPrice'));
      const currency = (prop('priceCurrency') || 'EGP').toUpperCase();
      const name = prop('name');
      if (price && currency === 'EGP' && name) {
        out.push({
          storeSku: (prop('sku') || prop('productID') || pageUrl.split('?')[0]!.split('/').filter(Boolean).pop() || '').slice(0, 120),
          url: pageUrl.split('?')[0]!,
          title: name,
          imageUrl: prop('image') ? new URL(prop('image')!, pageUrl).toString() : undefined,
          pricePiasters: price,
          stock: availability(prop('availability')),
          brand: prop('brand') || undefined,
        });
      }
    }
  }

  // Fallback: Magento 2 product page (price boxes carry data-price-amount; guarded to product pages only)
  if (!out.length && ($('body.catalog-product-view').length || $('.product-info-main').length)) {
    const box = $('.product-info-main').first().length ? $('.product-info-main').first() : $('body');
    const final = box.find('[data-price-type="finalPrice"][data-price-amount]').first().attr('data-price-amount');
    const old = box.find('[data-price-type="oldPrice"][data-price-amount]').first().attr('data-price-amount');
    const price = toPiasters(final ? Number(final) : null);
    const title = box.find('h1, .page-title').first().text().trim() || $('meta[property="og:title"]').attr('content');
    if (price && title) {
      const list = toPiasters(old ? Number(old) : null);
      const sku = box.find('[itemprop="sku"]').first().text().trim() || $('[data-product-id]').first().attr('data-product-id')
        || $('input[name="product"]').first().attr('value') || pageUrl.split('?')[0]!.split('/').filter(Boolean).pop()!;
      out.push({
        storeSku: String(sku).slice(0, 120),
        url: pageUrl.split('?')[0]!,
        title,
        imageUrl: $('meta[property="og:image"]').attr('content'),
        pricePiasters: price,
        listPricePiasters: list && list > price ? list : undefined,
        stock: box.find('.stock.unavailable, .out-of-stock').length ? 'out_of_stock' : 'in_stock',
      });
    }
  }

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

/** Best product on a single product page: schema.org, then embedded JSON, then the DOM. */
export function parseProductPage(html: string, url: string): OfferSnapshot | undefined {
  const schema = parseSchemaProducts(html, url)[0];
  if (schema) return schema;
  const embedded = parseEmbeddedProducts(html, url);
  // On a product page the main product is usually the first; ignore pages that are really listings
  if (embedded.length >= 1 && embedded.length <= 3) return { ...embedded[0]!, url };
  return parseDomProduct(html, url) ?? undefined;
}

export function createSchemaAdapter(store: StoreDef, opts: { maxProductPagesPerListing?: number } = {}): StoreAdapter {
  // Rendering a page costs far more than a plain request: read fewer product pages per run
  const maxPages = opts.maxProductPagesPerListing ?? (store.render ? 8 : 30);
  const page = (url: string) => (store.render ? renderHtml(store.code, url) : fetchHtml(store.code, url));
  const origin = new URL(store.baseUrl).origin;
  const sitemapCursor = { i: 0 };

  async function readProductPages(urls: string[]): Promise<OfferSnapshot[]> {
    const out: OfferSnapshot[] = [];
    let failures = 0;
    let lastErr: unknown;
    for (const u of urls.slice(0, maxPages)) {
      try {
        const html = await page(u);
        const p = html ? parseProductPage(html, u) : undefined;
        if (p) out.push({ ...p, url: u });
      } catch (e) {
        lastErr = e;
        if (e instanceof AdapterBlockedError || ++failures >= 5) break; // blocked: stop hammering
      }
      await sleep(jitter(2500));
    }
    if (!out.length && lastErr) throw lastErr; // surface the real reason in crawl_runs
    if (!out.length && !urls.length) throw new Error('listing page has no product links matching the store pattern');
    if (!out.length) throw new Error(`${Math.min(urls.length, maxPages)} product pages ${store.render ? 'rendered' : 'fetched'} but no price found on them`);
    return out;
  }

  return {
    code: store.code,
    ratePerMinute: 20,

    async fetchOffers(refs) {
      const out = new Map<string, OfferSnapshot | null>();
      for (const ref of refs) {
        const html = await page(ref.url);
        const p = html ? parseProductPage(html, ref.url) : undefined;
        out.set(ref.storeSku, p ? { ...p, storeSku: ref.storeSku, url: ref.url } : null);
        await sleep(jitter(2500));
      }
      return out;
    },

    async discover(path) {
      if (path === 'sitemap') {
        // Walk the sitemap index, take the next slice of product URLs each run (round-robin)
        // Sitemap locations: robots.txt "Sitemap:" lines, else /sitemap.xml
        const robots = await fetchHtml(store.code, `${origin}/robots.txt`).catch(() => '');
        const roots = [...robots.matchAll(/^sitemap:\s*(\S+)/gim)].map((m) => m[1]!);
        if (!roots.length) roots.push(`${origin}/sitemap.xml`);
        // Walk nested sitemap indexes (e.g. index -> per-language index -> product-N.xml), preferring product maps
        const all: string[] = [];
        let fetched = 0;
        const walk = async (url: string, depth: number): Promise<void> => {
          if (depth > 3 || fetched >= 10 || url.endsWith('.gz')) return;
          fetched++;
          const locs = sitemapUrls(await fetchHtml(store.code, url));
          const nested = locs.filter((u) => /\.xml(\.gz)?$/i.test(u));
          if (!nested.length) { all.push(...locs); return; }
          const productMaps = nested.filter((u) => /product|prod|item|catalog/i.test(u));
          const preferArabic = (xs: string[]) => [...xs.filter((u) => /\/ar|ar-/i.test(u)), ...xs.filter((u) => !/\/ar|ar-/i.test(u))];
          for (const m of preferArabic(productMaps.length ? productMaps : nested).slice(0, 4)) await walk(m, depth + 1);
        };
        for (const root of roots.slice(0, 3)) await walk(root, 0);
        const urls = all.filter((u) => (store.productUrl ? store.productUrl.test(u) : !/\.xml/i.test(u)));
        if (!urls.length) throw new Error(`sitemap: no product URLs found (${roots.join(', ')})`);
        const start = sitemapCursor.i % Math.max(1, urls.length);
        sitemapCursor.i += maxPages;
        return readProductPages(urls.slice(start, start + maxPages));
      }
      const pageUrl = path.startsWith('http') ? path : origin + path;
      const html = await page(pageUrl);
      // Listing pages often carry every product already (1 request instead of 30):
      // schema.org ItemList, then embedded JSON, then product cards with prices
      const inline = parseSchemaProducts(html, pageUrl);
      if (inline.length >= 3) return inline;
      const embedded = parseEmbeddedProducts(html, pageUrl);
      if (embedded.length >= 3) return embedded;
      const cards = parseCardProducts(html, pageUrl, store.productUrl);
      if (cards.length >= 3) return cards;
      const links = extractProductLinks(html, pageUrl, store.productUrl);
      if (!links.length) {
        const kb = Math.round(html.length / 1024);
        throw new Error(`listing page has no products or product links (${kb} KB${store.render ? ', rendered' : ''}${/__NEXT_DATA__/.test(html) ? ', has __NEXT_DATA__' : ''})`);
      }
      return readProductPages(links);
    },
  };
}
