import * as cheerio from 'cheerio';
import { parsePrice } from '../lib/money.ts';
import { fetchHtml, sleep, jitter } from './http.ts';
import type { OfferSnapshot, StoreAdapter } from './types.ts';
import { parseSchemaProducts } from './schemaorg.ts';

const BASE = 'https://www.jumia.com.eg';

/**
 * Jumia Egypt — scraper fallback (use the Jumia affiliate/KOL feed when you have access).
 * Selectors reflect Jumia's catalog markup at time of writing; they WILL drift.
 * Keep them in one place and alert on parse-failure rate (crawl_runs.items_failed).
 */
const SEL = {
  listCard: 'article.prd',
  listLink: 'a.core',
  listName: '.name',
  listPrice: '.prc',
  listOld: '.old',
  listImg: 'img.img',
  pdpTitle: 'h1',
  pdpPrice: '.-b.-ubpt.-tal.-fs24, span[dir="ltr"].-b',
  pdpOld: 'span.-tal.-gy5.-lthr',
  pdpStars: '.stars._m',
  pdpReviews: 'a.-plxs._more',
  pdpOutOfStock: '.-df.-i-ctr.-fs14.-pbs:contains("out of stock"), .-mtxs.-fs14:contains("نفدت")',
};

function parseCard($: cheerio.CheerioAPI, el: Parameters<cheerio.CheerioAPI>[0]): OfferSnapshot | null {
  const a = $(el).find(SEL.listLink);
  const href = a.attr('href');
  const sku = a.attr('data-id') || $(el).attr('data-sku') || href?.match(/-(\d+)\.html/)?.[1];
  const price = parsePrice($(el).find(SEL.listPrice).first().text());
  if (!href || !sku || !price) return null;
  return {
    storeSku: sku,
    url: new URL(href, BASE).toString().split('?')[0]!,
    title: $(el).find(SEL.listName).text().trim(),
    imageUrl: $(el).find(SEL.listImg).attr('data-src') || $(el).find(SEL.listImg).attr('src'),
    pricePiasters: price,
    listPricePiasters: parsePrice($(el).find(SEL.listOld).first().text()) ?? undefined,
    stock: 'in_stock',
  };
}

export const jumiaAdapter: StoreAdapter = {
  code: 'jumia',
  ratePerMinute: 30,

  async fetchOffers(refs) {
    const out = new Map<string, OfferSnapshot | null>();
    for (const ref of refs) {
      const html = await fetchHtml('jumia', ref.url);
      if (!html) { out.set(ref.storeSku, null); continue; }
      const $ = cheerio.load(html);
      const price = parsePrice($(SEL.pdpPrice).first().text());
      if (!price) { out.set(ref.storeSku, null); continue; }
      const stars = $(SEL.pdpStars).first().text().match(/[\d.]+/)?.[0];
      out.set(ref.storeSku, {
        storeSku: ref.storeSku,
        url: ref.url,
        title: $(SEL.pdpTitle).first().text().trim(),
        imageUrl: $('meta[property="og:image"]').attr('content'),
        pricePiasters: price,
        listPricePiasters: parsePrice($(SEL.pdpOld).first().text()) ?? undefined,
        stock: $(SEL.pdpOutOfStock).length ? 'out_of_stock' : 'in_stock',
        rating: stars ? Number(stars) : undefined,
        reviewsCount: Number($(SEL.pdpReviews).text().replace(/\D/g, '')) || undefined,
      });
      await sleep(jitter(2000)); // ~30 req/min
    }
    return out;
  },

  /** categoryKey = Jumia path, e.g. "smartphones" or "flash-sales". One page = ~40 prices. */
  async discover(categoryKey) {
    const html = await fetchHtml('jumia', `${BASE}/${categoryKey}/?sort=discount`);
    const $ = cheerio.load(html);
    let items = $(SEL.listCard).toArray().map((el) => parseCard($, el)).filter((x): x is OfferSnapshot => !!x);
    if (!items.length) items = parseSchemaProducts(html, `${BASE}/${categoryKey}/`);
    if (!items.length) throw new Error(`no products parsed (page ${html.length} bytes, ${$(SEL.listCard).length} cards)`);
    return items.map((x) => ({ ...x, storeCategoryKey: categoryKey }));
  },
};
