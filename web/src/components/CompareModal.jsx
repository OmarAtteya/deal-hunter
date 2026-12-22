import { useEffect, useState } from 'react';
import { X, Truck, Crown, Bell, BellRing, ExternalLink, Info, PackageCheck, PackageX, Package } from 'lucide-react';
import { storeInfo } from '../data/mockData';
import { useLang, money, fmt, goLink } from '../lib/i18n';
import { ProductThumb, StoreBadge, Rating, PriceStatus, Countdown } from './ui';

function StockLabel({ stock }) {
  const { t } = useLang();
  if (stock === 'low_stock') return <span className="inline-flex items-center gap-1 text-amber-600"><Package size={14} />{t.lowStock}</span>;
  if (stock === 'out_of_stock') return <span className="inline-flex items-center gap-1 text-slate-400"><PackageX size={14} />{t.outOfStock}</span>;
  return <span className="inline-flex items-center gap-1 text-emerald-600"><PackageCheck size={14} />{t.inStock}</span>;
}

function PriceChart({ product: p }) {
  const { t } = useLang();
  const data = p.history;
  const W = 320, H = 110, P = 8;
  const min = Math.min(...data, p.lowestEver) * 0.97;
  const max = Math.max(...data, p.median30) * 1.01;
  const x = (i) => P + (i / (data.length - 1)) * (W - P * 2);
  const y = (v) => H - P - ((v - min) / (max - min)) * (H - P * 2);
  const line = data.map((v, i) => `${x(i)},${y(v)}`).join(' ');
  const area = `${x(0)},${H - P} ${line} ${x(data.length - 1)},${H - P}`;
  return (
    <div className="rounded-2xl border border-slate-200 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <b className="text-slate-700">{t.priceHistory}</b>
        <div className="flex gap-3 text-slate-500">
          <span className="inline-flex items-center gap-1"><i className="h-0.5 w-3 border-t-2 border-dashed border-slate-400" />{t.median30}: <b className="num text-slate-700">{fmt(p.median30)}</b></span>
          <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-emerald-500" />{t.lowest}: <b className="num text-slate-700">{fmt(p.lowestEver)}</b></span>
        </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-28 w-full" preserveAspectRatio="none" dir="ltr">
        <defs>
          <linearGradient id="g" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#e11d48" stopOpacity=".25" />
            <stop offset="1" stopColor="#e11d48" stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1={P} x2={W - P} y1={y(p.median30)} y2={y(p.median30)} stroke="#94a3b8" strokeDasharray="4 4" />
        <line x1={P} x2={W - P} y1={y(p.lowestEver)} y2={y(p.lowestEver)} stroke="#10b981" strokeOpacity=".5" />
        <polygon points={area} fill="url(#g)" />
        <polyline points={line} fill="none" stroke="#e11d48" strokeWidth="2.2" strokeLinejoin="round" />
        <circle cx={x(data.length - 1)} cy={y(data[data.length - 1])} r="4" fill="#e11d48" stroke="white" strokeWidth="2" />
      </svg>
    </div>
  );
}

export default function CompareModal({ product: p, onClose }) {
  const { t, lang } = useLang();
  const [alertSet, setAlertSet] = useState(false);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [onClose]);

  const offers = p.offersSorted;
  const total = (o) => o.price + (o.shipping || 0);
  const cheapest = offers[0];
  const priciest = offers[offers.length - 1];
  const diff = total(priciest) - total(cheapest);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t.compareTitle}
        onClick={(e) => e.stopPropagation()}
        className="fade-up max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white/95 px-4 py-3 backdrop-blur sm:px-6">
          <h2 className="text-base font-black text-slate-900">{t.compareTitle}</h2>
          <button onClick={onClose} aria-label={t.close} className="grid h-9 w-9 place-items-center rounded-full hover:bg-slate-100"><X size={20} /></button>
        </div>

        <div className="space-y-4 p-4 sm:p-6">
          {/* Product summary */}
          <div className="flex gap-4">
            <div className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl sm:h-28 sm:w-28"><ProductThumb product={p} size="sm" /></div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{p.brand}</span>
                <PriceStatus product={p} />
                {p.flashEndsAt && <Countdown endsAt={p.flashEndsAt} />}
              </div>
              <h3 className="text-sm font-bold leading-6 text-slate-900 sm:text-base">{p.title[lang]}</h3>
              <Rating value={p.rating} count={p.reviews} />
            </div>
          </div>

          {/* Real vs store discount */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-brand-50 p-3">
              <div className="text-[11px] font-bold text-brand-700">{t.storeDiscount}</div>
              <div className="num text-2xl font-black text-brand-600"><span dir="ltr">-{p.storeDiscount}%</span></div>
            </div>
            <div className="rounded-2xl bg-emerald-50 p-3">
              <div className="flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                {t.realDiscount}
                <span title={t.realDiscountHint}><Info size={12} /></span>
              </div>
              <div className="num text-2xl font-black text-emerald-600"><span dir="ltr">-{p.realDiscount}%</span></div>
            </div>
          </div>

          {/* Savings banner */}
          {offers.length > 1 && diff > 0 && (
            <div className="flex items-center gap-2 rounded-2xl bg-slate-900 px-4 py-3 text-sm text-white">
              <Crown size={18} className="shrink-0 text-amber-300" />
              <span>{t.youSave(money(diff, t), storeInfo(cheapest.store).name[lang])}</span>
            </div>
          )}

          {/* Offers */}
          <div className="space-y-2.5">
            {offers.map((o, i) => {
              const isBest = i === 0;
              return (
                <div
                  key={o.store}
                  className={`relative grid grid-cols-2 items-center gap-3 rounded-2xl border p-3 sm:grid-cols-[110px_1fr_1fr_1fr_auto] sm:p-4 ${isBest ? 'border-emerald-500 bg-emerald-50/50 ring-2 ring-emerald-500/20' : 'border-slate-200'}`}
                >
                  {isBest && (
                    <span className="absolute -top-2.5 start-4 rounded-full bg-emerald-500 px-2.5 py-0.5 text-[10px] font-black text-white shadow">
                      {t.cheapest}
                    </span>
                  )}
                  <div className="flex flex-col items-start gap-1.5">
                    <StoreBadge store={o.store} size="lg" />
                    <Rating value={o.rating} count={o.reviews} compact />
                  </div>

                  <div className="text-end sm:text-start">
                    <div className="text-[11px] text-slate-500">{t.price}</div>
                    <div className="num text-lg font-black text-slate-900">{money(o.price, t)}</div>
                    {o.listPrice > o.price && <s className="num text-xs text-slate-400">{fmt(o.listPrice)}</s>}
                  </div>

                  <div className="text-xs">
                    <div className="text-[11px] text-slate-500">{t.shipping}</div>
                    <div className="inline-flex items-center gap-1 font-bold">
                      <Truck size={14} className={o.shipping ? 'text-slate-500' : 'text-emerald-600'} />
                      {o.shipping ? <span className="num">{money(o.shipping, t)}</span> : <span className="text-emerald-600">{t.free}</span>}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">{storeInfo(o.store).delivery[lang]}</div>
                  </div>

                  <div className="text-end text-xs sm:text-start">
                    <div className="text-[11px] text-slate-500">{t.total}</div>
                    <div className={`num text-base font-black ${isBest ? 'text-emerald-600' : 'text-slate-800'}`}>{money(total(o), t)}</div>
                    <div className="mt-0.5 text-[11px]"><StockLabel stock={o.stock} /></div>
                  </div>

                  <a
                    href={goLink(p.id, o.store, o.offerId)}
                    className={`col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-bold transition sm:col-span-1 ${isBest ? 'bg-emerald-600 text-white hover:bg-emerald-700' : 'bg-slate-100 text-slate-800 hover:bg-slate-200'}`}
                  >
                    {t.buyNow} <ExternalLink size={14} />
                  </a>
                </div>
              );
            })}
          </div>

          <PriceChart product={p} />

          <button
            onClick={() => setAlertSet(true)}
            className={`flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-bold transition ${alertSet ? 'bg-emerald-100 text-emerald-700' : 'bg-[#229ED9] text-white hover:bg-[#1b8cc2]'}`}
          >
            {alertSet ? <BellRing size={18} /> : <Bell size={18} />}
            {alertSet ? t.alertSet : t.alertMe}
          </button>

          <p className="text-center text-[11px] text-slate-400">{t.lastUpdated} · {t.disclaimer}</p>
        </div>
      </div>
    </div>
  );
}
