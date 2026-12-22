import { useEffect, useState } from 'react';
import { Radio, BellRing, TrendingDown } from 'lucide-react';
import { useLang, money, fmt } from '../lib/i18n';
import { ProductThumb, StoreBadge } from './ui';

function useNow(ms = 5000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(id); }, [ms]);
  return now;
}

export default function JustDropped({ drops, onOpen, browserAlerts, onToggleBrowserAlerts }) {
  const { t, lang } = useLang();
  const now = useNow();
  return (
    <section id="just-dropped" className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-black text-slate-900 sm:text-xl">
            <span className="relative flex h-3 w-3">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-500 opacity-75" />
              <span className="relative inline-flex h-3 w-3 rounded-full bg-rose-600" />
            </span>
            {t.justDropped}
            <span className="rounded-md bg-rose-600 px-1.5 py-0.5 text-[10px] font-black tracking-wider text-white">{t.live}</span>
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">{t.justDroppedSub}</p>
        </div>
        <button
          onClick={onToggleBrowserAlerts}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${browserAlerts ? 'border-emerald-500 bg-emerald-50 text-emerald-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
        >
          <BellRing size={14} /> {t.browserAlerts}
        </button>
      </div>

      {drops.length ? (
        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {drops.map(({ product: p, at }) => {
            const secs = Math.max(1, Math.round((now - at) / 1000));
            const pct = Math.max(p.storeDiscount, p.realDiscount);
            return (
              <li key={p.id} className="fade-up">
                <button
                  onClick={() => onOpen(p)}
                  className={`flex w-full items-center gap-3 rounded-2xl border p-2 text-start transition hover:border-rose-300 hover:shadow-md ${secs < 20 ? 'border-rose-400 bg-rose-50/60' : 'border-slate-200'}`}
                >
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl"><ProductThumb product={p} size="sm" /></div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <StoreBadge store={p.best.store} />
                      <span className="text-[10px] font-semibold text-slate-400">{t.ago(secs)}</span>
                    </div>
                    <div className="mt-0.5 truncate text-xs font-bold text-slate-800">{p.title[lang]}</div>
                    <div className="mt-0.5 flex items-baseline gap-1.5">
                      <span className="num text-sm font-black text-rose-600">{money(p.best.price, t)}</span>
                      {p.best.listPrice > p.best.price && <s className="num text-[11px] text-slate-400">{fmt(p.best.listPrice)}</s>}
                    </div>
                  </div>
                  {pct > 0 && (
                    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-lg bg-emerald-100 px-1.5 py-1 text-xs font-black text-emerald-700">
                      <TrendingDown size={12} /><span className="num" dir="ltr">-{pct}%</span>
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="flex items-center gap-2 rounded-2xl border border-dashed border-slate-200 p-4 text-sm text-slate-500">
          <Radio size={16} /> {t.noDropsYet}
        </div>
      )}
    </section>
  );
}
