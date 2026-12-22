export type StoreCode = string;
export type StockStatus = 'in_stock' | 'low_stock' | 'out_of_stock' | 'unknown';

/** A normalized snapshot of one store listing, produced by any adapter. */
export interface OfferSnapshot {
  storeSku: string;              // ASIN / Jumia SKU / Noon N-code
  url: string;                   // clean product URL, no tracking params
  title: string;
  imageUrl?: string;
  pricePiasters: number;
  listPricePiasters?: number;    // store's "was" price
  shippingPiasters?: number;     // undefined = unknown, 0 = free
  stock: StockStatus;
  rating?: number;
  reviewsCount?: number;
  brand?: string;
  storeCategoryKey?: string;     // mapped via store_category_map
  flashEndsAt?: Date;
  gtin?: string;                 // EAN/UPC when the store exposes it (best key for matching)
}

/**
 * One adapter per store. Prefer official APIs / affiliate feeds; scraping is a fallback.
 * - fetchOffers: refresh known listings (by SKU or URL) — used by the scheduler.
 * - discover:    pull listing/deal pages to find NEW products (optional).
 */
export interface StoreAdapter {
  code: StoreCode;
  /** Max requests per minute this adapter may make (enforced by the crawler). */
  ratePerMinute: number;
  fetchOffers(refs: { storeSku: string; url: string }[]): Promise<Map<string, OfferSnapshot | null>>;
  discover?(categoryKey: string): Promise<OfferSnapshot[]>;
}

export class AdapterBlockedError extends Error {
  constructor(store: string, status: number, public reason?: string) {
    super(`${store} blocked the request (HTTP ${status}${reason ? `, ${reason}` : ''})`);
  }
}
