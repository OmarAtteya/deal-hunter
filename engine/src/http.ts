import http from 'node:http';
import crypto from 'node:crypto';
import { pool } from './lib/db.ts';
import { buildAffiliateUrl } from './lib/affiliate.ts';
import { log } from './lib/log.ts';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { listProducts, newDeals, storeStats } from './api.ts';
import { runtime } from './status.ts';
import { browserAllowed, chromiumPath, memoryMb, renderStats } from './adapters/render.ts';
import { config } from './config.ts';

// Built website (web/dist). Served at "/" so one Railway service = site + API + bot.
const WEB_DIST = [process.env.WEB_DIST, '../../web/dist', '../web/dist']
  .filter(Boolean)
  .map((p) => (p!.startsWith('/') ? p! : fileURLToPath(new URL(p!, import.meta.url))))
  .find((p) => existsSync(`${p}/index.html`));

const json = (res: http.ServerResponse, body: unknown, maxAge = 10) =>
  res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${maxAge}`, 'access-control-allow-origin': '*' })
     .end(JSON.stringify(body));

/**
 * Tiny HTTP server so Telegram buy buttons work before the website exists:
 *   GET /go/:offerId?src=tg_channel&deal=12  -> logs the click, 302 to the store with affiliate tag
 *   GET /health                               -> "ok" (Railway health check)
 * Later the Next.js site can serve /go itself using the same buildAffiliateUrl().
 */
const SOURCES = new Set(['web', 'pwa', 'app', 'tg_channel', 'tg_alert']);

export function startHttpServer(port: number) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    try {
      if (url.pathname === '/health') {
        res.writeHead(200, { 'content-type': 'text/plain' }).end('ok');
        return;
      }
      if (url.pathname === '/api/products') return json(res, { products: await listProducts(Number(url.searchParams.get('limit')) || 200) }, 30);
      if (url.pathname === '/api/new-deals') {
        const since = url.searchParams.get('since');
        return json(res, { now: new Date().toISOString(), deals: await newDeals(since ? new Date(since) : undefined) }, 5);
      }
      if (url.pathname === '/api/status') {
        const { rows: [c] } = await pool.query(`SELECT (SELECT count(*)::int FROM telegram_channels WHERE is_active) AS channels,
            (SELECT count(*)::int FROM offers WHERE is_active) AS offers, (SELECT count(*)::int FROM deals WHERE status = 'active') AS deals,
            (SELECT count(*)::int FROM telegram_alerts WHERE status = 'sent') AS sent, (SELECT count(*)::int FROM telegram_alerts WHERE status = 'failed') AS failed`);
        return json(res, { now: new Date().toISOString(), ...runtime, browser: { installed: !!chromiumPath, allowed: browserAllowed, memoryMb, ...renderStats }, telegram: { tokenSet: !!config.telegram.token, dryRun: config.telegram.dryRun, ...c } }, 0);
      }
      if (url.pathname === '/api/stores') return json(res, { now: new Date().toISOString(), stores: await storeStats() }, 0);
      const m = url.pathname.match(/^\/go\/(\d+)\/?$/);
      if (m) {
        const offerId = Number(m[1]);
        const { rows: [o] } = await pool.query<{ url: string; store_sku: string; code: string; affiliate_url_template: string | null; affiliate_tag: string | null; current_price_piasters: number }>(
          `SELECT o.url, o.store_sku, s.code, s.affiliate_url_template, s.affiliate_tag, o.current_price_piasters
             FROM offers o JOIN stores s ON s.id = o.store_id WHERE o.id = $1`, [offerId]);
        if (!o) {
          res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('العرض غير موجود');
          return;
        }
        const src = SOURCES.has(url.searchParams.get('src') ?? '') ? url.searchParams.get('src')! : 'web';
        const dealId = Number(url.searchParams.get('deal')) || null;
        const ip = (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ?? req.socket.remoteAddress ?? '';
        // Never store raw IPs
        const ipHash = crypto.createHash('sha256').update(ip + new Date().toISOString().slice(0, 10)).digest('hex').slice(0, 32);
        pool.query(
          `INSERT INTO click_events (offer_id, deal_id, source, sub_id, price_piasters, ip_hash, user_agent)
           VALUES ($1, (SELECT id FROM deals WHERE id = $2), $3, $4, $5, $6, $7)`,
          [offerId, dealId, src, `${src}-${dealId ?? 0}`, o.current_price_piasters, ipHash, req.headers['user-agent']?.slice(0, 300) ?? null],
        ).catch((e) => log.warn('click log failed', { error: String(e) }));

        const target = buildAffiliateUrl({
          storeCode: o.code, template: o.affiliate_url_template, url: o.url, sku: o.store_sku,
          tag: o.affiliate_tag, subId: `${src}-${dealId ?? 0}`,
        });
        res.writeHead(302, { location: target, 'cache-control': 'no-store' }).end();
        return;
      }
      if (WEB_DIST && (url.pathname === '/' || url.pathname === '/index.html')) {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' })
          .end(await readFile(`${WEB_DIST}/index.html`));
        return;
      }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        .end('<!doctype html><meta charset="utf-8"><title>Deal Hunter</title><h1 style="font-family:sans-serif">صياد العروض 🎯 شغال</h1>');
    } catch (e) {
      log.error('http error', { error: e instanceof Error ? e.message : String(e) });
      res.writeHead(500).end();
    }
  });
  server.listen(port, () => log.info('http server listening', { port }));
  return server;
}
