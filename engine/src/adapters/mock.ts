import type { OfferSnapshot, StoreAdapter, StoreCode } from './types.ts';

/**
 * In-memory adapter for local demos and tests. Call `setPrice` to simulate a store
 * changing a price; the next crawl picks it up exactly like a real adapter.
 */
export function createMockAdapter(code: StoreCode) {
  const catalog = new Map<string, OfferSnapshot>();
  const adapter: StoreAdapter & {
    upsert(s: OfferSnapshot): void;
    setPrice(sku: string, price: number, extra?: Partial<OfferSnapshot>): void;
  } = {
    code,
    ratePerMinute: 10_000,
    async fetchOffers(refs) {
      return new Map(refs.map((r) => [r.storeSku, catalog.get(r.storeSku) ?? null]));
    },
    async discover() {
      return [...catalog.values()];
    },
    upsert(s) { catalog.set(s.storeSku, { ...s }); },
    setPrice(sku, price, extra) {
      const cur = catalog.get(sku);
      if (!cur) throw new Error(`mock: unknown sku ${sku}`);
      catalog.set(sku, { ...cur, ...extra, pricePiasters: price });
    },
  };
  return adapter;
}
