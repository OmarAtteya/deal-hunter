import { useEffect, useMemo, useState, useCallback } from 'react';
import { SlidersHorizontal, ArrowUpDown, SearchX, Clock, FlaskConical, Flame } from 'lucide-react';
import { CATEGORIES } from './data/mockData';
import { useDealData } from './lib/useDealData';
import JustDropped from './components/JustDropped';
import { DICT, LangContext } from './lib/i18n';
import { Header, CategoryBar, Hero, SmartCompareStrip, TelegramBanner, Footer } from './components/Layout';
import { ProductCard, HotDealsSection } from './components/ProductCard';
import { FiltersPanel, FiltersDrawer, DEFAULT_FILTERS, SORTS } from './components/Filters';
import CompareModal from './components/CompareModal';

// Arabic-friendly normalization: unify alef/yaa/taa-marbuta forms, strip diacritics
const norm = (s) =>
  s.toLowerCase()
    .replace(/[ً-ْ]/g, '')
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .trim();

const SORTERS = {
  score: (a, b) => b.score - a.score,
  discount: (a, b) => b.storeDiscount - a.storeDiscount,
  priceAsc: (a, b) => a.best.price - b.best.price,
  priceDesc: (a, b) => b.best.price - a.best.price,
  rating: (a, b) => b.rating - a.rating,
  bestseller: (a, b) => b.sold - a.sold,
};

export default function App() {
  const [lang, setLang] = useState('ar');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [sort, setSort] = useState('score');
  const [drawer, setDrawer] = useState(false);
  const [comparing, setComparing] = useState(null);
  const [watched, setWatched] = useState(() => new Set());

  const t = DICT[lang];
  const [toast, setToast] = useState(null);
  const [browserAlerts, setBrowserAlerts] = useState(false);

  const onNewDrop = useCallback((p) => {
    setToast(p);
    setTimeout(() => setToast((cur) => (cur === p ? null : cur)), 6000);
    try {
      if (browserAlerts && 'Notification' in window && Notification.permission === 'granted') {
        new Notification(`🔥 ${DICT.ar.newDealToast}`, { body: `${p.title.ar} · ${p.best.price.toLocaleString('en')} ج.م` });
      }
    } catch { /* not allowed in this frame */ }
  }, [browserAlerts]);

  const { mode, products: ALL, drops } = useDealData(onNewDrop);

  const toggleBrowserAlerts = async () => {
    if (browserAlerts) return setBrowserAlerts(false);
    try {
      const perm = 'Notification' in window ? await Notification.requestPermission() : 'denied';
      setBrowserAlerts(perm === 'granted');
    } catch { setBrowserAlerts(false); }
  };

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  const toggleWatch = useCallback((id) => {
    setWatched((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }, []);

  // Search: match Arabic + English titles and brand, every word must hit
  const searched = useMemo(() => {
    const words = norm(query).split(/\s+/).filter(Boolean);
    if (!words.length) return ALL;
    return ALL.filter((p) => {
      const hay = norm(`${p.title.ar} ${p.title.en} ${p.brand}`);
      return words.every((w) => hay.includes(w));
    });
  }, [query, ALL]);

  const inCategory = useMemo(
    () => (category === 'all' ? searched : searched.filter((p) => p.category === category)),
    [searched, category]
  );

  const results = useMemo(() => {
    const { stores, minDiscount, minPrice, maxPrice, minRating, inStockOnly } = filters;
    return inCategory
      .filter((p) => {
        const offers = p.offersSorted.filter((o) =>
          (!stores.length || stores.includes(o.store)) && (!inStockOnly || o.stock !== 'out_of_stock'));
        if (!offers.length) return false;
        const price = offers[0].price;
        if (minPrice !== '' && price < Number(minPrice)) return false;
        if (maxPrice !== '' && price > Number(maxPrice)) return false;
        if (p.storeDiscount < minDiscount) return false;
        if (p.rating < minRating) return false;
        return true;
      })
      .sort(SORTERS[sort]);
  }, [inCategory, filters, sort]);

  const hotDeals = useMemo(
    () => ALL.filter((p) => p.storeDiscount >= 40 || p.priceError || p.realDiscount >= 25)
      .sort((a, b) => (!!b.priceError - !!a.priceError) || (b.score - a.score)),
    [ALL]
  );

  const storeCodes = useMemo(() => {
    const c = {};
    ALL.forEach((p) => p.offers.forEach((o) => (c[o.store] = (c[o.store] || 0) + 1)));
    return Object.keys(c).sort((a, b) => c[b] - c[a]);
  }, [ALL]);

  const categoryCounts = useMemo(() => {
    const c = { all: searched.length };
    CATEGORIES.forEach(({ slug }) => slug !== 'all' && (c[slug] = searched.filter((p) => p.category === slug).length));
    return c;
  }, [searched]);

  const storeCounts = useMemo(() => {
    const c = {};
    inCategory.forEach((p) => p.offers.forEach((o) => (c[o.store] = (c[o.store] || 0) + 1)));
    return c;
  }, [inCategory]);

  const activeFilterCount =
    filters.stores.length + (filters.minDiscount ? 1 : 0) + (filters.minPrice !== '' || filters.maxPrice !== '' ? 1 : 0) +
    (filters.minRating ? 1 : 0) + (filters.inStockOnly ? 1 : 0);

  const isSearching = query.trim().length > 0;
  const topMatch = isSearching && results[0]?.offers.length > 1 ? results[0] : null;
  const catName = CATEGORIES.find((c) => c.slug === category)?.name[lang];

  return (
    <LangContext.Provider value={{ lang, t }}>
      <div className="min-h-screen bg-slate-50 text-slate-900">
        <Header query={query} setQuery={setQuery} onToggleLang={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))} watchCount={watched.size} />
        <CategoryBar active={category} setActive={setCategory} counts={categoryCounts} />

        <main className="mx-auto max-w-7xl space-y-6 px-4 py-5">
          {mode === 'sample' && (
            <div className="flex items-center gap-2 rounded-2xl bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
              <FlaskConical size={15} className="shrink-0" /> <b>{t.sampleData}:</b> {t.sampleHint}
            </div>
          )}
          {!isSearching && category === 'all' && <Hero storeCodes={storeCodes} productCount={ALL.length} />}
          {!isSearching && (
            <JustDropped drops={drops} onOpen={setComparing} browserAlerts={browserAlerts} onToggleBrowserAlerts={toggleBrowserAlerts} />
          )}
          {topMatch && <SmartCompareStrip product={topMatch} onOpen={setComparing} />}
          {!isSearching && <HotDealsSection products={hotDeals} onCompare={setComparing} />}

          <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
            {/* Desktop filters */}
            <aside className="hidden lg:block">
              <div className="sticky top-[130px] rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
                <h3 className="flex items-center gap-2 text-base font-black"><SlidersHorizontal size={18} /> {t.filters}</h3>
                <FiltersPanel filters={filters} setFilters={setFilters} counts={storeCounts} />
              </div>
            </aside>

            <section>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-black text-slate-900 sm:text-xl">{category === 'all' ? t.allProducts : catName}</h2>
                  <p className="flex items-center gap-1 text-xs text-slate-500">
                    <span className="num font-bold text-slate-700">{results.length}</span> {t.results}
                    <span className="mx-1 text-slate-300">•</span>
                    <Clock size={12} /> {t.lastUpdated}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setDrawer(true)}
                    className="relative inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 lg:hidden"
                  >
                    <SlidersHorizontal size={15} /> {t.filters}
                    {activeFilterCount > 0 && (
                      <span className="num grid h-5 w-5 place-items-center rounded-full bg-brand-600 text-[10px] text-white">{activeFilterCount}</span>
                    )}
                  </button>
                  <label className="relative inline-flex items-center">
                    <ArrowUpDown size={15} className="pointer-events-none absolute start-3 text-slate-500" />
                    <select
                      value={sort}
                      onChange={(e) => setSort(e.target.value)}
                      aria-label={t.sortBy}
                      className="appearance-none rounded-xl border border-slate-200 bg-white py-2 pe-4 ps-9 text-xs font-bold text-slate-700 outline-none focus:border-brand-500"
                    >
                      {SORTS.map((s) => <option key={s} value={s}>{t[`sort_${s}`]}</option>)}
                    </select>
                  </label>
                </div>
              </div>

              {mode === 'loading' ? (
                <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
                  {Array.from({ length: 8 }, (_, i) => <div key={i} className="h-80 animate-pulse rounded-2xl bg-slate-200/70" />)}
                </div>
              ) : results.length ? (
                <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
                  {results.map((p) => (
                    <ProductCard key={p.id} product={p} onCompare={setComparing} watched={watched.has(p.id)} onWatch={toggleWatch} />
                  ))}
                </div>
              ) : (
                <div className="grid place-items-center rounded-3xl border-2 border-dashed border-slate-200 bg-white py-16 text-center">
                  <SearchX size={40} className="text-slate-300" />
                  <p className="mt-3 max-w-xs text-sm text-slate-500">{t.noResults}</p>
                </div>
              )}
            </section>
          </div>

          <TelegramBanner />
        </main>

        <Footer />

        <FiltersDrawer
          open={drawer} onClose={() => setDrawer(false)} resultsCount={results.length}
          filters={filters} setFilters={setFilters} counts={storeCounts}
        />
        {comparing && <CompareModal product={comparing} onClose={() => setComparing(null)} />}
        {toast && (
          <button
            onClick={() => { setComparing(toast); setToast(null); }}
            className="fade-up fixed bottom-4 start-4 end-4 z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-slate-900 p-3 text-start text-white shadow-2xl sm:end-auto"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rose-600"><Flame size={20} className="fill-amber-300 text-amber-300" /></span>
            <span className="min-w-0">
              <b className="block text-sm">{t.newDealToast}</b>
              <span className="block truncate text-xs text-slate-300">{toast.title[lang]} · {toast.best.price.toLocaleString('en')} {t.currency}</span>
            </span>
          </button>
        )}
      </div>
    </LangContext.Provider>
  );
}
