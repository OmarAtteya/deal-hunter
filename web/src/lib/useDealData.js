import { useEffect, useRef, useState } from 'react';
import { PRODUCTS, enrich } from '../data/mockData';

const DROPS_EVERY_MS = 15_000;     // "نزل دلوقتي" poll: cheap (hits our API, not the stores)
const PRODUCTS_EVERY_MS = 60_000;  // full catalog refresh
const MAX_DROPS = 12;

async function getJson(url, ms = 5000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { accept: 'application/json' } });
    if (!r.ok || !(r.headers.get('content-type') || '').includes('json')) throw new Error(String(r.status));
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

/**
 * Live mode when the page is served by the engine (same origin /api/*).
 * Falls back to sample data (e.g. inside the artifact preview) and simulates new drops
 * so the "Just dropped" feed can still be seen working.
 */
export function useDealData(onNewDrop) {
  const [mode, setMode] = useState('loading');
  const [products, setProducts] = useState([]);
  const [drops, setDrops] = useState([]);
  const since = useRef(null);
  const cb = useRef(onNewDrop);
  cb.current = onNewDrop;

  useEffect(() => {
    let alive = true;
    const timers = [];

    const pushDrops = (items, notify) => {
      if (!items.length) return;
      setDrops((prev) => {
        const seen = new Set(prev.map((d) => d.product.id));
        const fresh = items.filter((d) => !seen.has(d.product.id));
        if (notify && fresh.length) cb.current?.(fresh[0].product);
        return [...fresh, ...prev.filter((d) => !items.some((n) => n.product.id === d.product.id))].slice(0, MAX_DROPS);
      });
    };

    (async () => {
      try {
        const { products: live } = await getJson('api/products');
        if (!alive) return;
        if (!live?.length) throw new Error('empty');
        setProducts(live.map(enrich));
        setMode('live');
        const first = await getJson('api/new-deals');
        since.current = first.now;
        pushDrops(first.deals.map((p) => ({ product: enrich(p), at: new Date(p.detectedAt || first.now).getTime() })), false);

        timers.push(setInterval(async () => {
          try {
            const r = await getJson(`api/new-deals?since=${encodeURIComponent(since.current)}`);
            since.current = r.now;
            pushDrops(r.deals.map((p) => ({ product: enrich(p), at: Date.now() })), true);
          } catch { /* keep last state */ }
        }, DROPS_EVERY_MS));
        timers.push(setInterval(async () => {
          try { const r = await getJson('api/products'); if (r.products?.length) setProducts(r.products.map(enrich)); } catch { /* ignore */ }
        }, PRODUCTS_EVERY_MS));
      } catch {
        if (!alive) return;
        const all = PRODUCTS.map(enrich);
        setProducts(all);
        setMode('sample');
        const hot = [...all].sort((a, b) => b.realDiscount - a.realDiscount);
        const mins = [1, 4, 9, 17, 26, 41];
        setDrops(hot.slice(0, 6).map((p, i) => ({ product: p, at: Date.now() - mins[i] * 60_000 })));
        let i = 6;
        timers.push(setInterval(() => {
          const p = hot[i++ % hot.length];
          pushDrops([{ product: p, at: Date.now() }], true);
        }, DROPS_EVERY_MS));
      }
    })();

    return () => { alive = false; timers.forEach(clearInterval); };
  }, []);

  return { mode, products, drops };
}
