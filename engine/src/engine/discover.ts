import { pool } from '../lib/db.ts';
import { log } from '../lib/log.ts';
import { sleep } from '../adapters/http.ts';
import type { StoreAdapter } from '../adapters/types.ts';
import { ingestSnapshot, upsertOffer } from './ingest.ts';
import { runtime } from '../status.ts';

/**
 * Discovery: read category / flash-sale LISTING pages (one request = ~40 prices).
 *  - new listing      -> create the offer (price history starts now)
 *  - known listing    -> feed the fresh price into the normal ingest pipeline (deal detection etc.)
 * Paths come from env, e.g. JUMIA_DISCOVER_PATHS="flash-sales,mobile-phones,home-office-appliances"
 */
export async function discoverOnce(adapters: Record<string, StoreAdapter>, pathsByStore: Record<string, string[]>) {
  const { rows: stores } = await pool.query<{ id: number; code: string }>(`SELECT id, code FROM stores WHERE is_active`);
  const totals = { seen: 0, created: 0, updated: 0, deals: 0, failedPages: 0 };

  // Stores run in parallel (each one stays polite internally: one page at a time with pauses)
  await Promise.all(stores.map(async (store) => {
    const adapter = adapters[store.code];
    const paths = pathsByStore[store.code] ?? [];
    if (!adapter?.discover || !paths.length) return;

    for (const path of paths) {
      try {
        const snaps = await adapter.discover(path);
        if (!snaps.length) log.warn('discovery page returned 0 products: selectors/URL may need updating', { store: store.code, path });
        for (const s of snaps) {
          totals.seen++;
          const { rows: [existing] } = await pool.query<{ id: number }>(
            `SELECT id FROM offers WHERE store_id = $1 AND store_sku = $2`, [store.id, s.storeSku]);
          if (existing) {
            const r = await ingestSnapshot(existing.id, s);
            if (r.changed) totals.updated++;
            if (r.dealId) totals.deals++;
          } else {
            await upsertOffer(store.id, s);
            totals.created++;
          }
        }
        await pool.query(`INSERT INTO crawl_runs (store_id, job_type, finished_at, items_ok) VALUES ($1, 'listing', now(), $2)`, [store.id, snaps.length]);
        log.info('discovery page done', { store: store.code, path, products: snaps.length });
      } catch (e) {
        totals.failedPages++;
        await pool.query(`INSERT INTO crawl_runs (store_id, job_type, finished_at, items_failed, error_sample) VALUES ($1, 'listing', now(), 1, $2)`,
          [store.id, e instanceof Error ? e.message.slice(0, 300) : String(e)]).catch(() => {});
        log.warn('discovery page failed', { store: store.code, path, error: e instanceof Error ? e.message : String(e) });
      }
      await sleep(5_000 + Math.random() * 5_000); // be gentle between listing pages
    }
  }));
  return totals;
}

export async function runDiscoveryLoop(adapters: Record<string, StoreAdapter>, pathsByStore: Record<string, string[]>, everyMinutes: number, signal?: AbortSignal, name: 'discovery' | 'discoveryBrowser' = 'discovery') {
  log.info('discovery started', { name, pathsByStore, everyMinutes });
  while (!signal?.aborted) {
    try {
      const r = await discoverOnce(adapters, pathsByStore);
      runtime[name] = { ticks: runtime[name].ticks + 1, lastTickAt: new Date().toISOString(), last: r };
      log.info('discovery tick', { name, ...r });
    } catch (e) {
      log.error('discovery crashed', { error: e instanceof Error ? e.message : String(e) });
    }
    await sleep(everyMinutes * 60_000);
  }
}
