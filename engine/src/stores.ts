/**
 * Every store Deal Hunter knows about. Adding a store = one entry here.
 * Synced into the `stores` table on boot (see syncStores in index.ts).
 *
 * adapter:
 *   'official'  -> dedicated adapter (amazon via Creators API, jumia, noon)
 *   'schema'    -> generic adapter: reads schema.org Product JSON-LD that almost every
 *                  e-commerce site embeds for Google Shopping. No per-site CSS selectors.
 *   'none'      -> listed but no public web catalog (app-only); needs a partner feed.
 *
 * discover: listing pages (deals/category pages, or 'sitemap') scanned for product links.
 * productUrl: regex a product-page URL must match (keeps us off category/blog pages).
 * enabled: crawl by default. Stores we could not verify yet start enabled but are
 *          auto-paused by the circuit breaker if their pages do not parse.
 */
export interface StoreDef {
  code: string;
  nameAr: string;
  nameEn: string;
  color: string;
  fg: string;
  baseUrl: string;
  adapter: 'official' | 'schema' | 'none';
  discover: string[];
  productUrl?: RegExp;
  /** Prices only appear after JavaScript runs: open pages in the headless browser. */
  render?: boolean;
  /** Products have no page of their own (prices come from category pages): skip per-product refresh. */
  listingOnly?: boolean;
  affiliateTemplate?: string;
  freeShippingFrom?: number; // EGP
  enabled: boolean;
  note?: string;
}

export const STORES: StoreDef[] = [
  { code: 'amazon', nameAr: 'أمازون', nameEn: 'Amazon', color: '#232F3E', fg: '#FF9900', baseUrl: 'https://www.amazon.eg',
    adapter: 'official', discover: [], affiliateTemplate: 'https://www.amazon.eg/dp/{sku}?tag={tag}', enabled: true,
    note: 'Official Creators API only (needs Associates approval). Scraping Amazon breaks the Associates agreement.' },
  { code: 'jumia', nameAr: 'جوميا', nameEn: 'Jumia', color: '#F68B1E', fg: '#FFFFFF', baseUrl: 'https://www.jumia.com.eg',
    adapter: 'official', discover: ['flash-sales', 'mobile-phones', 'home-office-appliances', 'health-beauty', 'groceries'], enabled: true },
  { code: 'noon', nameAr: 'نون', nameEn: 'Noon', color: '#FEEE00', fg: '#1F2937', baseUrl: 'https://www.noon.com/egypt-en',
    // Noon draws its product grids with JavaScript: rendered in the headless browser
    adapter: 'schema', render: true, productUrl: /noon\.com\/egypt-(en|ar)\/.+\/p\/?$/,
    discover: ['/egypt-en/eg-dm-offers-2024/', '/egypt-en/search/?q=iphone', '/egypt-en/search/?q=samsung', '/egypt-en/search/?q=laptop', '/egypt-en/search/?q=air%20fryer'], enabled: true },
  { code: 'btech', nameAr: 'بي تك', nameEn: 'B.TECH', color: '#E30613', fg: '#FFFFFF', baseUrl: 'https://btech.com/ar',
    adapter: 'schema', discover: ['/ar/offers', '/en/offers', 'sitemap'], productUrl: /btech\.com\/(ar|en)\/p\/[^/?#]+$/, enabled: true },
  { code: '2b', nameAr: 'تو بي', nameEn: '2B', color: '#0A3D91', fg: '#FFFFFF', baseUrl: 'https://2b.com.eg/ar',
    adapter: 'schema', discover: ['/ar/offer.html', '/en/offer.html', '/en/mobile-and-tablet/mobiles/apple.html'], productUrl: /2b\.com\.eg\/(ar|en)\/[^/?#]+\.html$/, enabled: true },
  { code: 'carrefour', nameAr: 'كارفور', nameEn: 'Carrefour', color: '#004E9F', fg: '#FFFFFF', baseUrl: 'https://www.carrefouregypt.com/mafegy/ar',
    adapter: 'schema', render: true, discover: ['/mafegy/en/c/carrefour-deals', '/mafegy/ar/c/carrefour-deals'], productUrl: /carrefouregypt\.com\/mafegy\/(ar|en)\/.+\/p\/\d+/, enabled: true },
  { code: 'adidas', nameAr: 'أديداس', nameEn: 'adidas', color: '#000000', fg: '#FFFFFF', baseUrl: 'https://adidas.com.eg',
    adapter: 'schema', discover: ['/ar/sale', '/en/sale', 'sitemap'], productUrl: /adidas\.com\.eg\/(ar|en)\/[^/]+\/[A-Z0-9]{6}\.html/, enabled: true },
  { code: 'defacto', nameAr: 'ديفاكتو', nameEn: 'DeFacto', color: '#1A1A1A', fg: '#FFFFFF', baseUrl: 'https://www.defacto.com.eg',
    adapter: 'schema', discover: ['sitemap'], productUrl: /defacto\.com\.eg\/.+-\d{6,}/, enabled: true },
  { code: 'lcw', nameAr: 'إل سي وايكيكي', nameEn: 'LC Waikiki', color: '#1C3F94', fg: '#FFFFFF', baseUrl: 'https://www.lcwaikiki.eg',
    adapter: 'schema', discover: ['sitemap'], enabled: true },
  // --- Additional Egyptian online stores (unverified from the build sandbox; the circuit breaker
  //     pauses any store whose pages don't parse, so a wrong guess costs nothing) ---
  { code: 'raya', nameAr: 'راية شوب', nameEn: 'Raya Shop', color: '#00A3E0', fg: '#FFFFFF', baseUrl: 'https://www.rayashop.com',
    adapter: 'schema', render: true, discover: ['sitemap'], enabled: true },
  { code: 'dream2000', nameAr: 'دريم 2000', nameEn: 'Dream 2000', color: '#D71920', fg: '#FFFFFF', baseUrl: 'https://dream2000.com',
    adapter: 'schema', render: true, discover: ['sitemap'], enabled: true },
  { code: 'elaraby', nameAr: 'العربي', nameEn: 'El Araby', color: '#003DA5', fg: '#FFFFFF', baseUrl: 'https://www.elarabygroup.com',
    adapter: 'schema', render: true, discover: ['sitemap'], enabled: true },
  { code: 'max', nameAr: 'ماكس فاشون', nameEn: 'Max Fashion', color: '#1D1D1B', fg: '#FFFFFF', baseUrl: 'https://www.maxfashion.com/eg/ar',
    adapter: 'schema', discover: ['/eg/ar/sale'], enabled: true },
  { code: 'centrepoint', nameAr: 'سنتربوينت', nameEn: 'Centrepoint', color: '#00A88F', fg: '#FFFFFF', baseUrl: 'https://www.centrepointstores.com/eg/ar',
    adapter: 'schema', discover: ['/eg/ar/sale'], enabled: true },
  { code: 'spinneys', nameAr: 'سبينيس', nameEn: 'Spinneys', color: '#00703C', fg: '#FFFFFF', baseUrl: 'https://www.spinneys-egypt.com',
    adapter: 'schema', render: true, discover: ['sitemap'], enabled: true },
  { code: 'seoudi', nameAr: 'سعودي ماركت', nameEn: 'Seoudi', color: '#C8102E', fg: '#FFFFFF', baseUrl: 'https://seoudisupermarket.com',
    adapter: 'schema', discover: ['/ar/offers', 'sitemap'], enabled: true },
  { code: 'sharaf', nameAr: 'شرف دي جي', nameEn: 'Sharaf DG', color: '#E2001A', fg: '#FFFFFF', baseUrl: 'https://egypt.sharafdg.com',
    adapter: 'schema', discover: ['sitemap'], enabled: true },
  { code: 'nike', nameAr: 'نايكي', nameEn: 'Nike', color: '#111111', fg: '#FFFFFF', baseUrl: 'https://www.nike.com/eg',
    adapter: 'schema', discover: [], enabled: false, note: 'nike.com/eg mostly redirects to partners; kept for later.' },
  { code: 'talabat', nameAr: 'طلبات مارت', nameEn: 'talabat mart', color: '#FF5A00', fg: '#FFFFFF', baseUrl: 'https://www.talabat.com/egypt',
    // Prices depend on the branch. Default branch: talabat mart Dokki (Giza). Category pages are server-rendered.
    adapter: 'schema', listingOnly: true, enabled: true,
    discover: ['fruit-veg/fresh-fruit', 'dairy-eggs/eggs', 'cold-cuts-deli/cheese-labneh', 'beverages/water', 'snacks-chocolate/chocolate',
      'household-essentials/kitchen-dining', 'personal-care/hair-care'].map((c) => `/egypt/grocery/613174/talabat-mart-dokki-mosaddak/${c}?aid=8202`),
    note: 'Branch: talabat mart Dokki (613174, area 8202).' },
  { code: 'breadfast', nameAr: 'بريدفاست', nameEn: 'Breadfast', color: '#E4003B', fg: '#FFFFFF', baseUrl: 'https://www.breadfast.com',
    adapter: 'none', discover: [], enabled: false,
    note: 'App-only catalog, no public web product pages. Needs a partner/affiliate feed.' },
];

export const storeByCode = (code: string) => STORES.find((s) => s.code === code);
