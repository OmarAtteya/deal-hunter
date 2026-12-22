import { Search, Send, Languages, Heart, Crosshair, X, Scale, Crown, Flame } from 'lucide-react';
import { CATEGORIES } from '../data/mockData';
import { useLang, money, fmt, goLink } from '../lib/i18n';
import { Icon, ProductThumb, StoreBadge } from './ui';

export function Header({ query, setQuery, onToggleLang, watchCount }) {
  const { t, lang } = useLang();
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/90 backdrop-blur-lg">
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3">
        <a href="#" className="flex shrink-0 items-center gap-2">
          <span className="grid h-10 w-10 place-items-center rounded-2xl bg-gradient-to-br from-brand-500 to-rose-700 text-white shadow-lg shadow-brand-500/30">
            <Crosshair size={22} strokeWidth={2.5} />
          </span>
          <span className="hidden leading-tight sm:block">
            <b className="block text-lg font-black text-slate-900">{t.brand}</b>
            <span className="block text-[10px] font-semibold text-slate-400">{lang === 'ar' ? 'Deal Hunter' : 'صياد العروض'}</span>
          </span>
        </a>

        <div className="relative flex-1">
          <Search size={18} className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full rounded-2xl border border-slate-200 bg-slate-100/70 py-2.5 pe-9 ps-10 text-sm outline-none transition focus:border-brand-500 focus:bg-white focus:ring-4 focus:ring-brand-500/10"
          />
          {query && (
            <button onClick={() => setQuery('')} className="absolute end-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-200" aria-label="clear">
              <X size={15} />
            </button>
          )}
        </div>

        <button className="relative hidden h-10 w-10 place-items-center rounded-xl text-slate-600 hover:bg-slate-100 sm:grid" aria-label={t.watch}>
          <Heart size={20} />
          {watchCount > 0 && (
            <span className="num absolute -top-0.5 -end-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-brand-600 px-1 text-[10px] font-black text-white">{watchCount}</span>
          )}
        </button>
        <button onClick={onToggleLang} className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50">
          <Languages size={16} /> {lang === 'ar' ? 'EN' : 'ع'}
        </button>
        <a href="https://t.me/DealsHunterEG_bot" target="_blank" rel="noopener" className="hidden h-10 items-center gap-1.5 rounded-xl bg-[#229ED9] px-3.5 text-xs font-bold text-white shadow-md shadow-sky-500/20 hover:bg-[#1b8cc2] md:inline-flex">
          <Send size={15} /> {t.telegramCta}
        </a>
      </div>
    </header>
  );
}

export function CategoryBar({ active, setActive, counts }) {
  const { lang } = useLang();
  return (
    <nav className="sticky top-[65px] z-20 border-b border-slate-200/70 bg-white/90 backdrop-blur-lg">
      <div className="no-scrollbar mx-auto flex max-w-7xl gap-2 overflow-x-auto px-4 py-2.5">
        {CATEGORIES.map((c) => {
          const on = active === c.slug;
          return (
            <button
              key={c.slug}
              onClick={() => setActive(c.slug)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-xs font-bold transition sm:text-sm ${on ? 'bg-slate-900 text-white shadow-md' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
            >
              <Icon name={c.icon} size={16} />
              {c.name[lang]}
              <span className={`num rounded-full px-1.5 text-[10px] ${on ? 'bg-white/20' : 'bg-white text-slate-400'}`}>{counts[c.slug] ?? 0}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

export function Hero({ storeCodes, productCount }) {
  const { t } = useLang();
  const stats = [[fmt(productCount), t.statProducts], [String(storeCodes.length), t.statStores], ['15', t.statUpdate]];
  return (
    <section className="grid items-center gap-4 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-7 md:grid-cols-[1fr_auto]">
      <div>
        <h1 className="text-2xl font-black leading-tight text-slate-900 sm:text-3xl">{t.heroTitle}</h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-slate-500">{t.heroSub}</p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {storeCodes.map((s) => <StoreBadge key={s} store={s} />)}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 md:w-80">
        {stats.map(([v, l]) => (
          <div key={l} className="rounded-2xl bg-slate-50 p-3 text-center">
            <div className="num text-xl font-black text-brand-600 sm:text-2xl">{v}</div>
            <div className="mt-0.5 text-[11px] font-semibold leading-4 text-slate-500">{l}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Shown when the user searches: top match, all stores side by side. */
export function SmartCompareStrip({ product: p, onOpen }) {
  const { t, lang } = useLang();
  const total = (o) => o.price + (o.shipping || 0);
  return (
    <section className="fade-up overflow-hidden rounded-3xl border-2 border-emerald-500/30 bg-gradient-to-br from-emerald-50 to-white p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-600 text-white"><Scale size={17} /></span>
          <div>
            <h2 className="text-sm font-black text-slate-900">{t.smartCompare}</h2>
            <p className="text-[11px] text-slate-500">{t.smartCompareSub}</p>
          </div>
        </div>
        <button onClick={() => onOpen(p)} className="text-xs font-bold text-emerald-700 hover:underline">{t.compare}</button>
      </div>
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="flex items-center gap-3 md:w-72">
          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl"><ProductThumb product={p} size="sm" /></div>
          <h3 className="line-clamp-2 text-sm font-bold text-slate-800">{p.title[lang]}</h3>
        </div>
        <div className="grid flex-1 gap-2 sm:grid-cols-3">
          {p.offersSorted.map((o, i) => (
            <a
              key={o.store}
              href={goLink(p.id, o.store, o.offerId)}
              className={`group flex items-center justify-between rounded-2xl border bg-white px-3 py-2.5 transition hover:shadow-md ${i === 0 ? 'border-emerald-500 ring-2 ring-emerald-500/15' : 'border-slate-200'}`}
            >
              <div className="space-y-1">
                <StoreBadge store={o.store} />
                <div className="text-[10px] text-slate-500">{o.shipping ? `+${fmt(o.shipping)} ${t.shipping}` : `${t.shipping} ${t.free}`}</div>
              </div>
              <div className="text-end">
                {i === 0 && <Crown size={14} className="ms-auto text-amber-500" />}
                <div className={`num text-base font-black ${i === 0 ? 'text-emerald-600' : 'text-slate-800'}`}>{money(total(o), t)}</div>
              </div>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}

export function TelegramBanner() {
  const { lang } = useLang();
  const ar = lang === 'ar';
  return (
    <section id="telegram" className="relative overflow-hidden rounded-3xl bg-[#229ED9] p-5 text-white sm:p-7">
      <div className="pointer-events-none absolute -bottom-16 -end-10 h-56 w-56 rounded-full bg-white/10" />
      <div className="relative grid items-center gap-5 md:grid-cols-[1fr_auto]">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-black sm:text-2xl"><Send size={22} /> {ar ? 'الصفقات توصلك قبل ما تخلص' : 'Get deals before they sell out'}</h2>
          <p className="mt-2 max-w-xl text-sm leading-6 text-sky-50">
            {ar
              ? 'انضم لقناتنا على تيليجرام وهنبعتلك كل صفقة لقطة وأي خطأ تسعير لحظة اكتشافه، مع صورة المنتج والسعر قبل وبعد وزر شراء مباشر.'
              : 'Join our Telegram channel for every flash deal and pricing error the moment we spot it, with photo, before/after price and a direct buy button.'}
          </p>
          <a href="https://t.me/DealsHunterEG_bot" target="_blank" rel="noopener" className="mt-4 inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-black text-[#229ED9] shadow-lg hover:bg-sky-50">
            <Send size={16} /> @DealsHunterEG_bot
          </a>
        </div>
        {/* Sample message preview — mirrors the bot's message format */}
        <div className="w-full max-w-xs rounded-2xl bg-white p-3 text-slate-800 shadow-2xl md:w-72" dir="rtl">
          <div className="mb-2 flex items-center gap-2 text-xs font-bold text-slate-500">
            <span className="grid h-6 w-6 place-items-center rounded-full bg-brand-600 text-white"><Crosshair size={13} /></span>
            Deal Hunter | صفقات مصر
          </div>
          <div className="space-y-1 text-[12px] leading-5">
            <div className="font-black text-brand-600"><Flame size={13} className="inline fill-amber-400 text-amber-500" /> صفقة لقطة -42%</div>
            <div className="font-semibold">سماعة سوني WH-1000XM5</div>
            <div>❌ <s className="num">22,999</s> ج.م</div>
            <div>✅ <b className="num">15,999</b> ج.م · وفّر <span className="num">7,000</span></div>
            <div>📉 أقل سعر على الإطلاق · 🛒 أمازون</div>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1.5 text-center text-[11px] font-bold text-[#229ED9]">
            <span className="rounded-lg bg-sky-50 py-1.5">🛒 اشترِ الآن</span>
            <span className="rounded-lg bg-sky-50 py-1.5">📊 قارن الأسعار</span>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Footer() {
  const { t } = useLang();
  return (
    <footer className="mt-10 border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-7xl space-y-2 px-4 py-6 text-center text-xs text-slate-400">
        <p className="mx-auto max-w-3xl leading-5">{t.disclaimer}</p>
        <p>© 2026 {t.brand} · {t.footerRights}</p>
      </div>
    </footer>
  );
}

