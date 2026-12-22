import * as cheerio from 'cheerio';
import { parsePrice } from '../lib/money.ts';
import type { OfferSnapshot } from './types.ts';

/**
 * Fallback extractors for pages without schema.org data:
 * - parseEmbeddedProducts: product objects inside page JSON (__NEXT_DATA__, application/json)
 * - parseCardProducts:     product cards on a (rendered) listing page: link + title + EGP price
 * - parseDomProduct:       a (rendered) product page: <h1> + the EGP price next to it
 */

type Json = Record<string, any>;
const MIN = 100;               // 1 EGP
const MAX = 50_000_000 * 100;  // 50M EGP
const sane = (p: number | null | undefined): p is number => p != null && p >= MIN && p <= MAX;

const NAME_KEYS = ['name', 'title', 'productName', 'product_title', 'displayName', 'product_name'];
const PRICE_KEYS = ['salePrice', 'sale_price', 'finalPrice', 'final_price', 'specialPrice', 'discountedPrice', 'discountPrice', 'currentPrice', 'offerPrice', 'price', 'priceValue'];
const OLD_KEYS = ['oldPrice', 'old_price', 'originalPrice', 'original_price', 'wasPrice', 'listPrice', 'regularPrice', 'strikePrice', 'strikethroughPrice', 'compareAtPrice'];
const ID_KEYS = ['sku', 'sku_config', 'productId', 'product_id', 'id', 'code', 'itemId'];
const IMG_KEYS = ['image', 'imageUrl', 'image_url', 'thumbnail', 'thumbnailUrl', 'image_key', 'images'];

function num(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v === 'number') return Math.round(v * 100);
  if (typeof v === 'string') return /\d/.test(v) && v.length < 30 ? parsePrice(v) : null;
  if (typeof v === 'object') {
    const o = v as Json;
    return num(o.value ?? o.amount ?? o.price ?? o.current ?? o.final ?? null);
  }
  return null;
}
const first = (o: Json, keys: string[]) => keys.map((k) => o[k]).find((v) => v != null && v !== '');

function asProduct(o: Json, pageUrl: string): OfferSnapshot | null {
  const title = first(o, NAME_KEYS);
  if (typeof title !== 'string' || title.length < 3 || title.length > 300) return null;
  const currency = String(o.currency ?? o.priceCurrency ?? o.currencyCode ?? 'EGP').toUpperCase();
  if (!/EGP|EGY|جنيه|ج\.م|LE/.test(currency)) return null;
  // Pick the lowest sane "current" price among the price keys present
  const prices = PRICE_KEYS.map((k) => num(o[k])).filter(sane);
  if (!prices.length) return null;
  const price = Math.min(...prices);
  const olds = [...OLD_KEYS.map((k) => num(o[k])), ...prices].filter(sane).filter((p) => p > price);
  const id = first(o, ID_KEYS);
  if (id == null || typeof id === 'object') return null;
  let img = first(o, IMG_KEYS);
  if (Array.isArray(img)) img = img[0];
  if (img && typeof img === 'object') img = img.url ?? img.src;
  const link = o.url ?? o.link ?? o.href ?? o.productUrl;
  let url = pageUrl.split('#')[0]!;
  try { if (typeof link === 'string' && link.length > 1) url = new URL(link, pageUrl).toString().split('?')[0]!; } catch { /* keep page url */ }
  const out: OfferSnapshot = {
    storeSku: String(id).slice(0, 120),
    url,
    title: title.trim(),
    pricePiasters: price,
    listPricePiasters: olds.length ? Math.max(...olds) : undefined,
    stock: o.inStock === false || o.is_buyable === false || o.isAvailable === false || o.stock === 0 ? 'out_of_stock' : 'in_stock',
    brand: typeof o.brand === 'string' ? o.brand : o.brand?.name,
  };
  if (typeof img === 'string' && img) {
    try { out.imageUrl = /^[\w-]+$/.test(img) && o.image_key ? `https://f.nooncdn.com/p/${img}.jpg` : new URL(img, pageUrl).toString(); } catch { /* no image */ }
  }
  return out;
}

function* walk(node: unknown, depth = 0): Generator<Json> {
  if (depth > 25 || !node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const n of node) yield* walk(n, depth + 1); return; }
  yield node as Json;
  for (const v of Object.values(node as Json)) yield* walk(v, depth + 1);
}

/** Product-like objects found in embedded page JSON. Products without their own URL get the page URL. */
export function parseEmbeddedProducts(html: string, pageUrl: string): OfferSnapshot[] {
  const $ = cheerio.load(html);
  const blobs: unknown[] = [];
  $('script#__NEXT_DATA__, script[type="application/json"], script#__NUXT_DATA__').each((_, el) => {
    const t = $(el).contents().text().trim();
    if (t.length > 50) { try { blobs.push(JSON.parse(t)); } catch { /* not JSON */ } }
  });
  const seen = new Map<string, OfferSnapshot>();
  for (const b of blobs) for (const o of walk(b)) {
    const p = asProduct(o, pageUrl);
    if (p && !seen.has(p.storeSku)) seen.set(p.storeSku, p);
  }
  return [...seen.values()];
}

const CUR = String.raw`(?:EGP|E£|L\.?E\.?|ج\.?\s?م\.?|جنيه|جم)`;
const PRICE_RE = new RegExp(String.raw`${CUR}[\s|:]*([\d٠-٩][\d٠-٩,٬.]*)|([\d٠-٩][\d٠-٩,٬.]*)\s*${CUR}`, 'gi');
const SAVING = /(save|saving|off|وفر|توفير|خصم|قسط|month|شهري|شهر|\/mo)\s*$/i;

/** EGP amounts in a text, skipping "save EGP 200" and installment amounts. */
export function pricesIn(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(PRICE_RE)) {
    const before = text.slice(Math.max(0, m.index! - 14), m.index);
    const after = text.slice(m.index! + m[0].length, m.index! + m[0].length + 10);
    if (SAVING.test(before) || /^\s*(\/|per|شهري|month|x)/i.test(after)) continue;
    const p = parsePrice(m[1] ?? m[2]);
    if (sane(p)) out.push(p);
  }
  return out;
}

const textsOf = ($: cheerio.CheerioAPI, el: cheerio.Cheerio<any>) =>
  el.find('*').addBack().contents().toArray()
    .filter((n: any) => n.type === 'text' && !['script', 'style'].includes(n.parent?.name))
    .map((n: any) => String(n.data ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean);

function skuFromUrl(url: string): string {
  const parts = new URL(url).pathname.split('/').filter(Boolean);
  const i = parts.lastIndexOf('p');
  const s = i > 0 && i === parts.length - 1 ? parts[i - 1]! : i >= 0 && parts[i + 1] ? parts[i + 1]! : parts.pop() ?? url;
  return s.replace(/\.html?$/, '').slice(0, 120);
}

/** Product cards on a listing page: each product link with a title and an EGP price inside its card. */
export function parseCardProducts(html: string, pageUrl: string, pattern?: RegExp): OfferSnapshot[] {
  const $ = cheerio.load(html);
  const isProduct = (href: string) => (pattern ? pattern.test(href) : /\/p\/|\/product|\.html$/.test(href));
  const found = new Map<string, OfferSnapshot>();
  $('a[href]').each((_, a) => {
    let href: string;
    try { const u = new URL($(a).attr('href')!, pageUrl); u.hash = ''; u.search = ''; href = u.toString(); } catch { return; }
    if (!isProduct(href) || found.has(href)) return;
    // Smallest ancestor that has a price and links to this product only
    let card = $(a);
    let prices: number[] = [];
    for (let i = 0; i < 6; i++) {
      prices = pricesIn(textsOf($, card).join(' | '));
      if (prices.length) break;
      const parent = card.parent();
      if (!parent.length) break;
      const links = new Set(parent.find('a[href]').toArray().map((x) => {
        try { const u = new URL($(x).attr('href')!, pageUrl); u.hash = ''; u.search = ''; return u.toString(); } catch { return ''; }
      }).filter(isProduct));
      if (links.size > 1) break;
      card = parent;
    }
    if (!prices.length) return;
    const texts = textsOf($, card);
    const img = card.find('img').first();
    const title = (img.attr('alt') || $(a).attr('title') || $(a).attr('aria-label')
      || texts.filter((t) => t.length >= 8 && !pricesIn(t).length && !/^\d/.test(t)).sort((x, y) => y.length - x.length)[0] || '').trim();
    if (title.length < 4) return;
    const price = Math.min(...prices);
    const list = Math.max(...prices);
    const src = img.attr('src') || img.attr('data-src') || img.attr('srcset')?.split(' ')[0];
    found.set(href, {
      storeSku: skuFromUrl(href),
      url: href,
      title: title.slice(0, 300),
      pricePiasters: price,
      listPricePiasters: list > price && list <= price * 10 ? list : undefined,
      imageUrl: src && !src.startsWith('data:') ? new URL(src, pageUrl).toString() : undefined,
      stock: /out of stock|sold out|غير متوفر|نفذت/i.test(texts.join(' ')) ? 'out_of_stock' : 'in_stock',
    });
  });
  return [...found.values()];
}

/** A product page without structured data: <h1> title and the first EGP price near it. */
export function parseDomProduct(html: string, pageUrl: string): OfferSnapshot | null {
  const $ = cheerio.load(html);
  const h1 = $('h1').first();
  const title = h1.text().replace(/\s+/g, ' ').trim() || $('meta[property="og:title"]').attr('content')?.trim();
  if (!h1.length || !title || title.length < 4) return null;
  let box = h1;
  let prices: number[] = [];
  for (let i = 0; i < 6 && box.length; i++) {
    prices = pricesIn(textsOf($, box).join(' | '));
    if (prices.length) break;
    box = box.parent();
  }
  if (!prices.length) return null;
  const price = Math.min(...prices.slice(0, 3));
  const higher = prices.slice(0, 3).filter((p) => p > price && p <= price * 10);
  return {
    storeSku: skuFromUrl(pageUrl),
    url: pageUrl.split('?')[0]!,
    title: title.slice(0, 300),
    pricePiasters: price,
    listPricePiasters: higher.length ? Math.max(...higher) : undefined,
    imageUrl: $('meta[property="og:image"]').attr('content'),
    stock: /out of stock|sold out|غير متوفر|نفذت الكمية/i.test(textsOf($, box).join(' ')) ? 'out_of_stock' : 'in_stock',
  };
}
