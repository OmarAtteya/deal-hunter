import { pool } from '../lib/db.ts';
import { log } from '../lib/log.ts';
import { sleep } from '../adapters/http.ts';
import { AdapterBlockedError, type StoreAdapter } from '../adapters/types.ts';
import { ingestSnapshot } from './ingest.ts';

/**
 * Scheduler + crawler in one: offers carry `next_check_at`, so "what to crawl now" is a query.
 * Claiming with FOR UPDATE SKIP LOCKED lets several crawler processes share the work.
 * (At larger scale swap this for BullMQ queues per store; the adapters stay the same.)
 *
 * Circuit breaker: if a store fails > 30% of its last 10 minutes of requests,
 * it is paused for 15 minutes so we stop hammering it (and stop burning proxies).
 */
const pausedUntil = new Map<string, number>();

export async function crawlOnce(adapters: Record<string, StoreAdapter>, batchSize = 25): Promise<{ checked: number; changed: number; deals: number; failed: number }> {
  const totals = { checked: 0, changed: 0, deals: 0, failed: 0 };
  const { rows: stores } = await pool.query<{ id: number; code: string }>(`SELECT id, code FROM stores WHERE is_active`);

  for (const store of stores) {
    const adapter = adapters[store.code];
    if (!adapter) continue;
    if ((pausedUntil.get(store.code) ?? 0) > Date.now()) continue;

    // Claim due offers: push next_check_at forward immediately so no other worker takes them
    const { rows: due } = await pool.query<{ id: number; store_sku: string; url: string }>(
      `UPDATE offers SET next_check_at = now() + interval '10 minutes'
        WHERE id IN (
          SELECT id FROM offers
           WHERE store_id = $1 AND is_active AND next_check_at <= now()
           ORDER BY crawl_priority, next_check_at
           LIMIT $2 FOR UPDATE SKIP LOCKED)
        RETURNING id, store_sku, url`, [store.id, batchSize]);
    if (!due.length) continue;

    const { rows: [run] } = await pool.query<{ id: number }>(
      `INSERT INTO crawl_runs (store_id, job_type) VALUES ($1, 'offer') RETURNING id`, [store.id]);
    let ok = 0, failed = 0, changed = 0, blocked = false, errorSample: string | null = null;

    try {
      const snaps = await adapter.fetchOffers(due.map((d) => ({ storeSku: d.store_sku, url: d.url })));
      for (const d of due) {
        const snap = snaps.get(d.store_sku);
        if (!snap) {
          failed++;
          await pool.query(
            `UPDATE offers SET consecutive_failures = consecutive_failures + 1,
                    is_active = consecutive_failures < 10,  -- listing gone for good
                    next_check_at = now() + interval '1 hour' WHERE id = $1`, [d.id]);
          continue;
        }
        const r = await ingestSnapshot(d.id, snap);
        ok++;
        if (r.changed) changed++;
        if (r.dealId) totals.deals++;
      }
    } catch (e) {
      blocked = e instanceof AdapterBlockedError;
      errorSample = e instanceof Error ? e.message : String(e);
      failed += due.length - ok;
      log.warn('adapter error', { store: store.code, error: errorSample });
    }

    await pool.query(
      `UPDATE crawl_runs SET finished_at = now(), items_ok = $2, items_failed = $3, items_changed = $4, blocked = $5, error_sample = $6 WHERE id = $1`,
      [run!.id, ok, failed, changed, blocked, errorSample]);
    totals.checked += ok;
    totals.changed += changed;
    totals.failed += failed;

    await checkCircuit(store.id, store.code);
  }
  return totals;
}

async function checkCircuit(storeId: number, code: string) {
  const { rows: [h] } = await pool.query<{ ok: number; failed: number }>(
    `SELECT COALESCE(sum(items_ok),0)::int AS ok, COALESCE(sum(items_failed),0)::int AS failed
       FROM crawl_runs WHERE store_id = $1 AND started_at > now() - interval '10 minutes'`, [storeId]);
  const total = (h?.ok ?? 0) + (h?.failed ?? 0);
  if (total >= 10 && (h!.failed / total) > 0.3) {
    pausedUntil.set(code, Date.now() + 15 * 60_000);
    log.error('circuit open: store paused for 15 minutes', { store: code, ok: h!.ok, failed: h!.failed });
    // TODO: notify the admin chat (e.g. enqueue a DM to ADMIN_CHAT_ID)
  }
}

export async function runCrawlerLoop(adapters: Record<string, StoreAdapter>, intervalSeconds: number, batchSize: number, signal?: AbortSignal) {
  log.info('crawler started', { stores: Object.keys(adapters), intervalSeconds });
  while (!signal?.aborted) {
    try {
      const r = await crawlOnce(adapters, batchSize);
      if (r.checked || r.failed) log.info('crawl tick', r);
    } catch (e) {
      log.error('crawl tick crashed', { error: e instanceof Error ? e.message : String(e) });
    }
    await sleep(intervalSeconds * 1000);
  }
}
