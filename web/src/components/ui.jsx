import { useEffect, useState } from 'react';
import {
  LayoutGrid, Smartphone, Gamepad2, Refrigerator, Shirt, Sparkles, ShoppingBasket, Baby,
  Headphones, BatteryCharging, Watch, Laptop, AirVent, Wind, WashingMachine, Zap, Footprints,
  Droplet, Milk, Coffee, Star, TrendingDown, AlertTriangle, Timer, Dumbbell, Tag,
} from 'lucide-react';
import { storeInfo } from '../data/mockData';
import { useLang, fmt } from '../lib/i18n';

const ICONS = {
  LayoutGrid, Smartphone, Gamepad2, Refrigerator, Shirt, Sparkles, ShoppingBasket, Baby,
  Headphones, BatteryCharging, Watch, Laptop, AirVent, Wind, WashingMachine, Zap, Footprints,
  Droplet, Milk, Coffee, Dumbbell, Tag,
};

export function Icon({ name, ...props }) {
  const C = ICONS[name] || LayoutGrid;
  return <C {...props} />;
}

/** Product visual placeholder (prod: CDN image). Gradient + category icon keeps the prototype offline-safe. */
export function ProductThumb({ product, size = 'md', hideBrand = false }) {
  const [imgOk, setImgOk] = useState(true);
  const [a, b] = product.tint || ['#1e293b', '#64748b'];
  if (product.image && imgOk) {
    return (
      <div className="relative flex h-full w-full items-center justify-center bg-white p-2">
        <img src={product.image} alt="" loading="lazy" onError={() => setImgOk(false)} className="h-full w-full object-contain" />
        {size !== 'sm' && !hideBrand && product.brand && (
          <span className="absolute bottom-2 start-2 rounded-md bg-black/50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">{product.brand}</span>
        )}
      </div>
    );
  }
  const iconSize = size === 'lg' ? 72 : size === 'sm' ? 28 : 56;
  return (
    <div
      className="relative flex h-full w-full items-center justify-center overflow-hidden"
      style={{ background: `radial-gradient(120% 120% at 30% 20%, ${b} 0%, ${a} 70%)` }}
    >
      <div className="absolute inset-0 opacity-20" style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, white 1px, transparent 0)', backgroundSize: '14px 14px' }} />
      <Icon name={product.icon} size={iconSize} strokeWidth={1.4} className="relative text-white drop-shadow-lg" />
      {size !== 'sm' && !hideBrand && (
        <span className="absolute bottom-2 start-2 rounded-md bg-black/35 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur-sm">
          {product.brand}
        </span>
      )}
    </div>
  );
}

export function StoreBadge({ store, size = 'sm' }) {
  const { lang } = useLang();
  const s = storeInfo(store);
  const cls = size === 'lg' ? 'px-3 py-1 text-sm' : 'px-2 py-0.5 text-[11px]';
  return (
    <span className={`inline-flex items-center gap-1 rounded-full font-extrabold shadow-sm ${cls}`} style={{ background: s.bg, color: s.fg }}>
      {s.name[lang]}
    </span>
  );
}

export function Rating({ value, count, compact }) {
  const { t } = useLang();
  return (
    <span className="inline-flex items-center gap-1 text-xs text-slate-600">
      <Star size={13} className="fill-amber-400 text-amber-400" />
      <b className="num text-slate-800">{value.toFixed(1)}</b>
      {count != null && <span className="num text-slate-400">({fmt(count)}{compact ? '' : ` ${t.reviews}`})</span>}
    </span>
  );
}

export function DiscountPill({ pct, big }) {
  const { t } = useLang();
  return (
    <span className={`inline-flex items-center rounded-lg bg-brand-600 font-black text-white shadow-md ${big ? 'px-2.5 py-1 text-base' : 'px-2 py-0.5 text-xs'}`}>
      <span className="num" dir="ltr">-{pct}%</span>
      {big && <span className="ms-1 text-[11px] font-bold opacity-90">{t.off}</span>}
    </span>
  );
}

export function PriceStatus({ product }) {
  const { t } = useLang();
  if (product.priceError)
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-amber-800">
        <AlertTriangle size={12} /> {t.priceError}
      </span>
    );
  if (product.isATL)
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-1.5 py-0.5 text-[11px] font-bold text-emerald-700">
        <TrendingDown size={12} /> {t.atl}
      </span>
    );
  if (product.best.price <= product.lowestEver * 1.05)
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-sky-100 px-1.5 py-0.5 text-[11px] font-bold text-sky-700">
        <TrendingDown size={12} /> {t.nearLow}
      </span>
    );
  return null;
}

/** Tiny price trend line. Last point highlighted. */
export function Sparkline({ data, width = 80, height = 24, stroke = '#e11d48' }) {
  if (!data || data.length < 2) return <span style={{ width }} />;
  const min = Math.min(...data), max = Math.max(...data);
  const span = max - min || 1;
  const pts = data.map((v, i) => [(i / (data.length - 1)) * width, height - 2 - ((v - min) / span) * (height - 4)]);
  const last = pts[pts.length - 1];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible" aria-hidden>
      <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r="2.6" fill={stroke} />
    </svg>
  );
}

export function useCountdown(endsAt) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!endsAt) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [endsAt]);
  if (!endsAt) return null;
  const diff = Math.max(0, endsAt - now);
  return { h: Math.floor(diff / 3.6e6), m: Math.floor((diff % 3.6e6) / 6e4), s: Math.floor((diff % 6e4) / 1000) };
}

export function Countdown({ endsAt, dark }) {
  const { t } = useLang();
  const c = useCountdown(endsAt);
  if (!c) return null;
  const pad = (n) => String(n).padStart(2, '0');
  const box = dark ? 'bg-white/15 text-white' : 'bg-slate-900 text-white';
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-bold" dir="ltr">
      <Timer size={13} className={dark ? 'text-rose-300' : 'text-brand-600'} />
      {[[c.h, t.hours], [c.m, t.minutes], [c.s, t.seconds]].map(([v, u], i) => (
        <span key={i} className={`num rounded px-1 py-0.5 ${box}`}>{pad(v)}{u}</span>
      ))}
    </span>
  );
}
