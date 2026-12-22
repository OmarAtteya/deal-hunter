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
  { code: 'noon', nameAr: 'نون', nameEn: 'Noon', color: '#FEEE00', fg: '#1F2937', baseUrl: 'https://www.noon.com/egypt-ar',
    adapter: 'official', discover: [], enabled: true },
  { code: 'btech', nameAr: 'بي تك', nameEn: 'B.TECH', color: '#E30613', fg: '#FFFFFF', baseUrl: 'https://btech.com/ar',
    adapter: 'schema', discover: ['/ar/offers', '/ar/mobiles', '/ar/home-appliances'], productUrl: /btech\.com\/ar\/[^/?#]+(\.html)?$/, enabled: true },
  { code: '2b', nameAr: 'تو بي', nameEn: '2B', color: '#0A3D91', fg: '#FFFFFF', baseUrl: 'https://2b.com.eg/ar',
    adapter: 'schema', discover: ['/ar/offers.html', '/ar/mobile-and-tablet.html'], productUrl: /2b\.com\.eg\/ar\/[^/?#]+\.html$/, enabled: true },
  { code: 'carrefour', nameAr: 'كارفور', nameEn: 'Carrefour', color: '#004E9F', fg: '#FFFFFF', baseUrl: 'https://www.carrefouregypt.com/mafegy/ar',
    adapter: 'schema', discover: ['/mafegy/ar/c/carrefour-deals', '/mafegy/ar/online-deals/c/deals'], productUrl: /carrefouregypt\.com\/mafegy\/ar\/.+\/p\/\d+/, enabled: true },
  { code: 'adidas', nameAr: 'أديداس', nameEn: 'adidas', color: '#000000', fg: '#FFFFFF', baseUrl: 'https://adidas.com.eg',
    adapter: 'schema', discover: ['/ar/sale', '/en/sale'], productUrl: /adidas\.com\.eg\/(ar|en)\/[^/]+\/[A-Z0-9]{6}\.html/, enabled: true },
  { code: 'defacto', nameAr: 'ديفاكتو', nameEn: 'DeFacto', color: '#1A1A1A', fg: '#FFFFFF', baseUrl: 'https://www.defacto.com.eg',
    adapter: 'schema', discover: ['/ar-eg/indirim', '/ar-eg/statik/sale'], productUrl: /defacto\.com\.eg\/.+-\d{6,}/, enabled: true },
  { code: 'lcw', nameAr: 'إل سي وايكيكي', nameEn: 'LC Waikiki', color: '#1C3F94', fg: '#FFFFFF', baseUrl: 'https://www.lcwaikiki.eg',
    adapter: 'schema', discover: ['/ar-EG/EG/kampanya/indirim', '/ar-EG/EG/etiket/outlet'], productUrl: /lcwaikiki\.eg\/.+\/urun\//, enabled: true },
  // --- Additional Egyptian online stores (unverified from the build sandbox; the circuit breaker
  //     pauses any store whose pages don't parse, so a wrong guess costs nothing) ---
  { code: 'raya', nameAr: 'راية شوب', nameEn: 'Raya Shop', color: '#00A3E0', fg: '#FFFFFF', baseUrl: 'https://www.rayashop.com',
    adapter: 'schema', discover: ['/ar/offers', 'sitemap'], enabled: true },
  { code: 'dream2000', nameAr: 'دريم 2000', nameEn: 'Dream 2000', color: '#D71920', fg: '#FFFFFF', baseUrl: 'https://dream2000.com',
    adapter: 'schema', discover: ['/ar/offers', 'sitemap'], enabled: true },
  { code: 'elaraby', nameAr: 'العربي', nameEn: 'El Araby', color: '#003DA5', fg: '#FFFFFF', baseUrl: 'https://www.elarabygroup.com',
    adapter: 'schema', discover: ['sitemap'], enabled: true },
  { code: 'max', nameAr: 'ماكس فاشون', nameEn: 'Max Fashion', color: '#1D1D1B', fg: '#FFFFFF', baseUrl: 'https://www.maxfashion.com/eg/ar',
    adapter: 'schema', discover: ['/eg/ar/sale'], enabled: true },
  { code: 'centrepoint', nameAr: 'سنتربوينت', nameEn: 'Centrepoint', color: '#00A88F', fg: '#FFFFFF', baseUrl: 'https://www.centrepointstores.com/eg/ar',
    adapter: 'schema', discover: ['/eg/ar/sale'], enabled: true },
  { code: 'spinneys', nameAr: 'سبينيس', nameEn: 'Spinneys', color: '#00703C', fg: '#FFFFFF', baseUrl: 'https://www.spinneys-egypt.com',
    adapter: 'schema', discover: ['sitemap'], enabled: true },
  { code: 'seoudi', nameAr: 'سعودي ماركت', nameEn: 'Seoudi', color: '#C8102E', fg: '#FFFFFF', baseUrl: 'https://seoudisupermarket.com',
    adapter: 'schema', discover: ['/ar/offers', 'sitemap'], enabled: true },
  { code: 'sharaf', nameAr: 'شرف دي جي', nameEn: 'Sharaf DG', color: '#E2001A', fg: '#FFFFFF', baseUrl: 'https://egypt.sharafdg.com',
    adapter: 'schema', discover: ['sitemap'], enabled: true },
  { code: 'nike', nameAr: 'نايكي', nameEn: 'Nike', color: '#111111', fg: '#FFFFFF', baseUrl: 'https://www.nike.com/eg',
    adapter: 'schema', discover: [], enabled: false, note: 'nike.com/eg mostly redirects to partners; kept for later.' },
  { code: 'talabat', nameAr: 'طلبات مارت', nameEn: 'talabat mart', color: '#FF5A00', fg: '#FFFFFF', baseUrl: 'https://www.talabat.com/egypt',
    adapter: 'schema', discover: [], enabled: false,
    note: 'Prices depend on the branch/area. Add a talabat mart branch URL to discover once you pick an area.' },
  { code: 'breadfast', nameAr: 'بريدفاست', nameEn: 'Breadfast', color: '#E4003B', fg: '#FFFFFF', baseUrl: 'https://www.breadfast.com',
    adapter: 'none', discover: [], enabled: false,
    note: 'App-only catalog, no public web product pages. Needs a partner/affiliate feed.' },
];

export const storeByCode = (code: string) => STORES.find((s) => s.code === code);
