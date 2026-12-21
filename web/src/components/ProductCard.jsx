import { Heart, Scale, ExternalLink, Flame, ChevronLeft, ChevronRight } from 'lucide-react';
import { useLang, money, fmt, goLink } from '../lib/i18n';
import { ProductThumb, StoreBadge, Rating, DiscountPill, PriceStatus, Sparkline, Countdown } from './ui';

export function ProductCard({ product: p, onCompare, watched, onWatch }) {
  const { t, lang } = useLang();
  const others = p.offers.length - 1;

  return (
    <article className="group fade-up flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-xl">
      <div className="relative aspect-[4/3] cursor-pointer" onClick={() => onCompare(p)}>
        <ProductThumb product={p} />
        <div className="absolute top-2 start-2 flex flex-col items-start gap-1">
          {p.storeDiscount > 0 && <DiscountPill pct={p.storeDiscount} big />}
        </div>
        <div className="absolute top-2 end-2 flex flex-col items-end gap-1">
          <StoreBadge store={p.best.store} />
          {others > 0 && (
            <span className="rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-bold text-slate-700 shadow-sm">{t.moreStores(others)}</span>
          )}
        </div>
        <button
          onClick={(e) => { e.stopPropagation(); onWatch(p.id); }}
          aria-label={t.watch}
          className="absolute bottom-2 end-2 grid h-9 w-9 place-items-center rounded-full bg-white/95 shadow-md transition hover:scale-110"
        >
          <Heart size={18} className={watched ? 'fill-brand-600 text-brand-600' : 'text-slate-500'} />
        </button>
      </div>

      <div className="flex flex-1 flex-col gap-2 p-3">
        <div className="flex min-h-5 flex-wrap items-center gap-1.5">
          <PriceStatus product={p} />
          {p.flashEndsAt && <Countdown endsAt={p.flashEndsAt} />}
        </div>

        <h3 className="line-clamp-2 min-h-10 text-sm font-semibold leading-5 text-slate-800" title={p.title[lang]}>
          {p.title[lang]}
        </h3>

        <div className="flex items-center justify-between">
          <Rating value={p.rating} count={p.reviews} compact />
          <span className="num text-[11px] text-slate-400">{fmt(p.sold)} {t.sold}</span>
        </div>

        <div className="mt-auto flex items-end justify-between gap-2 pt-1">
          <div>
            <div className="num text-lg font-black leading-none text-slate-900 sm:text-xl">{money(p.best.price, t)}</div>
            {p.best.listPrice > p.best.price && (
              <div className="mt-1 flex items-center gap-1.5 text-xs">
                <s className="num text-slate-400">{fmt(p.best.listPrice)}</s>
                <span className="num font-bold text-emerald-600">{t.save} {fmt(p.savings)}</span>
              </div>
            )}
          </div>
          <Sparkline data={p.history} width={64} height={26} />
        </div>

        <div className="grid grid-cols-[1fr_auto] gap-2 pt-1">
          <a
            href={goLink(p.id, p.best.store, p.best.offerId)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2 text-xs font-bold text-white transition hover:bg-slate-700"
          >
            {t.buyNow} <ExternalLink size={13} />
          </a>
          <button
            onClick={() => onCompare(p)}
            title={t.compare}
            className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 px-3 text-xs font-bold text-slate-700 transition hover:border-brand-500 hover:text-brand-600"
          >
            <Scale size={15} />
            <span className="hidden sm:inline">{t.compare}</span>
          </button>
        </div>
      </div>
    </article>
  );
}

export function HotDealCard({ product: p, onCompare }) {
  const { t, lang } = useLang();
  return (
    <button
      onClick={() => onCompare(p)}
      className="group relative flex w-60 shrink-0 snap-start flex-col overflow-hidden rounded-2xl bg-white text-start shadow-lg ring-1 ring-white/10 transition hover:-translate-y-1 sm:w-64"
    >
      <div className="relative h-36">
        <ProductThumb product={p} hideBrand={!!p.flashEndsAt} />
        <div className="absolute top-2 start-2"><DiscountPill pct={p.storeDiscount} big /></div>
        <div className="absolute top-2 end-2"><StoreBadge store={p.best.store} /></div>
        {p.flashEndsAt && (
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/80 to-transparent px-2 pb-1.5 pt-5">
            <span className="text-[10px] font-bold text-white/80">{t.endsIn}</span>
            <Countdown endsAt={p.flashEndsAt} dark />
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <PriceStatus product={p} />
        <h3 className="line-clamp-2 text-[13px] font-semibold leading-5 text-slate-800">{p.title[lang]}</h3>
        <div className="mt-auto flex items-baseline gap-2">
          <span className="num text-lg font-black text-brand-600">{money(p.best.price, t)}</span>
          <s className="num text-xs text-slate-400">{fmt(p.best.listPrice)}</s>
        </div>
        <div className="num rounded-lg bg-emerald-50 px-2 py-1 text-center text-xs font-bold text-emerald-700">
          {t.save} {money(p.savings, t)}
        </div>
      </div>
    </button>
  );
}

export function HotDealsSection({ products, onCompare }) {
  const { t, lang } = useLang();
  const Prev = lang === 'ar' ? ChevronRight : ChevronLeft;
  const Next = lang === 'ar' ? ChevronLeft : ChevronRight;
  const scroll = (dir) => {
    const el = document.getElementById('hot-rail');
    const sign = lang === 'ar' ? -1 : 1;
    el?.scrollBy({ left: dir * sign * 280, behavior: 'smooth' });
  };
  if (!products.length) return null;

  return (
    <section id="hot-deals" className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-rose-950 to-brand-700 p-4 sm:p-6">
      <div className="pointer-events-none absolute -top-20 end-0 h-64 w-64 rounded-full bg-brand-500/30 blur-3xl" />
      <div className="relative mb-4 flex items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-black text-white sm:text-2xl">
            <span className="pulse-ring grid h-9 w-9 place-items-center rounded-full bg-brand-600">
              <Flame size={20} className="fill-amber-300 text-amber-300" />
            </span>
            {t.hotDeals}
          </h2>
          <p className="mt-1 text-xs text-rose-100/80 sm:text-sm">{t.hotDealsSub}</p>
        </div>
        <div className="hidden gap-2 sm:flex">
          <button onClick={() => scroll(-1)} className="grid h-9 w-9 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20" aria-label="prev"><Prev size={18} /></button>
          <button onClick={() => scroll(1)} className="grid h-9 w-9 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20" aria-label="next"><Next size={18} /></button>
        </div>
      </div>
      <div id="hot-rail" className="no-scrollbar relative -mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-1">
        {products.map((p) => <HotDealCard key={p.id} product={p} onCompare={onCompare} />)}
      </div>
    </section>
  );
}
