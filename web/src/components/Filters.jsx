import { Star, RotateCcw, X } from 'lucide-react';
import { useLang } from '../lib/i18n';
import { StoreBadge } from './ui';

export const DEFAULT_FILTERS = { stores: [], minDiscount: 0, minPrice: '', maxPrice: '', minRating: 0, inStockOnly: false };

export const SORTS = ['score', 'discount', 'priceAsc', 'priceDesc', 'rating', 'bestseller'];

function Section({ title, children }) {
  return (
    <div className="border-b border-slate-100 py-4 last:border-0">
      <h4 className="mb-2.5 text-xs font-black uppercase tracking-wide text-slate-500">{title}</h4>
      {children}
    </div>
  );
}

function Chip({ active, onClick, children }) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${active ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'}`}
    >
      {children}
    </button>
  );
}

export function FiltersPanel({ filters, setFilters, counts }) {
  const { t } = useLang();
  const set = (patch) => setFilters((f) => ({ ...f, ...patch }));
  const toggleStore = (code) =>
    set({ stores: filters.stores.includes(code) ? filters.stores.filter((s) => s !== code) : [...filters.stores, code] });

  return (
    <div>
      <Section title={t.store}>
        <div className="max-h-72 space-y-1 overflow-y-auto pe-1">
          {Object.keys(counts).sort((a, b) => counts[b] - counts[a]).map((code) => (
            <label key={code} className="flex cursor-pointer items-center justify-between rounded-xl px-2 py-1.5 hover:bg-slate-50">
              <span className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={filters.stores.includes(code)}
                  onChange={() => toggleStore(code)}
                  className="h-4 w-4 rounded accent-brand-600"
                />
                <StoreBadge store={code} />
              </span>
              <span className="num text-xs text-slate-400">{counts[code] ?? 0}</span>
            </label>
          ))}
        </div>
      </Section>

      <Section title={t.discount}>
        <div className="flex flex-wrap gap-2">
          {[0, 20, 30, 40, 60].map((d) => (
            <Chip key={d} active={filters.minDiscount === d} onClick={() => set({ minDiscount: d })}>
              {d === 0 ? t.any : <span className="num">+{d}%</span>}
            </Chip>
          ))}
        </div>
      </Section>

      <Section title={t.priceRange}>
        <div className="flex items-center gap-2">
          <input
            type="number" inputMode="numeric" min="0" placeholder={t.from} value={filters.minPrice}
            onChange={(e) => set({ minPrice: e.target.value })}
            className="num w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-500"
          />
          <span className="text-slate-300">—</span>
          <input
            type="number" inputMode="numeric" min="0" placeholder={t.to} value={filters.maxPrice}
            onChange={(e) => set({ maxPrice: e.target.value })}
            className="num w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-500"
          />
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {[[0, 1000], [1000, 5000], [5000, 20000], [20000, '']].map(([a, b]) => (
            <button
              key={a}
              onClick={() => set({ minPrice: a || '', maxPrice: b })}
              className="num rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-200"
            >
              {b ? `${a.toLocaleString('en')}–${b.toLocaleString('en')}` : `${a.toLocaleString('en')}+`}
            </button>
          ))}
        </div>
      </Section>

      <Section title={t.rating}>
        <div className="flex flex-wrap gap-2">
          {[0, 4.5, 4, 3].map((r) => (
            <Chip key={r} active={filters.minRating === r} onClick={() => set({ minRating: r })}>
              {r === 0 ? t.any : (
                <span className="inline-flex items-center gap-1"><Star size={12} className="fill-current" /><span className="num">{r}</span> {t.andUp}</span>
              )}
            </Chip>
          ))}
        </div>
      </Section>

      <Section title={t.inStockOnly}>
        <label className="flex cursor-pointer items-center justify-between">
          <span className="text-sm text-slate-700">{t.inStockOnly}</span>
          <button
            role="switch" aria-checked={filters.inStockOnly}
            onClick={() => set({ inStockOnly: !filters.inStockOnly })}
            className={`relative h-6 w-11 rounded-full transition ${filters.inStockOnly ? 'bg-brand-600' : 'bg-slate-300'}`}
          >
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${filters.inStockOnly ? 'start-[22px]' : 'start-0.5'}`} />
          </button>
        </label>
      </Section>

      <button
        onClick={() => setFilters(DEFAULT_FILTERS)}
        className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
      >
        <RotateCcw size={14} /> {t.reset}
      </button>
    </div>
  );
}

export function FiltersDrawer({ open, onClose, resultsCount, ...props }) {
  const { t } = useLang();
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="fade-up absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-3xl bg-white p-4 pb-24">
        <div className="mb-1 flex items-center justify-between">
          <h3 className="text-lg font-black">{t.filters}</h3>
          <button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full hover:bg-slate-100" aria-label={t.close}><X size={20} /></button>
        </div>
        <FiltersPanel {...props} />
        <div className="fixed inset-x-0 bottom-0 border-t border-slate-100 bg-white p-3">
          <button onClick={onClose} className="w-full rounded-xl bg-slate-900 py-3 text-sm font-bold text-white">
            {t.apply} (<span className="num">{resultsCount}</span>)
          </button>
        </div>
      </div>
    </div>
  );
}
