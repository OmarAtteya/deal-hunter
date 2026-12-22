import { config } from './config.ts';
import { pool } from './lib/db.ts';
import { log } from './lib/log.ts';
import { adapters } from './adapters/index.ts';
import { runCrawlerLoop } from './engine/crawler.ts';
import { runDiscoveryLoop } from './engine/discover.ts';
import { runSenderLoop } from './telegram/sender.ts';
import { createTelegramClient } from './telegram/client.ts';
import { createBot } from './telegram/bot.ts';
import { startHttpServer } from './http.ts';
import { ensureSchema } from './migrate.ts';
import { STORES } from './stores.ts';
import { syncStores } from './engine/syncStores.ts';
import { runtime } from './status.ts';

/**
 * Usage:  npm start [all|crawler|sender|bot|web]   (default: all)
 * "all" runs everything in one process: the simplest setup for one Railway service.
 * At larger scale run each role as its own service so they scale independently.
 */
const role = process.argv[2] ?? 'all';
const has = (r: string) => role === 'all' || role === r;
const ac = new AbortController();

async function ensureChannel() {
  const id = config.telegram.channelId;
  if (!id || !/^-?\d+$/.test(id)) return;
  await pool.query(
    `INSERT INTO telegram_channels (chat_id, title) VALUES ($1, 'Deal Hunter | صفقات مصر') ON CONFLICT (chat_id) DO NOTHING`, [Number(id)]);
}

async function main() {
  await ensureSchema();
  await syncStores();
  await ensureChannel();
  // Store affiliate tags from env -> stores table (used by /go)
  for (const [code, tag] of Object.entries(config.affiliate)) {
    if (tag) await pool.query(`UPDATE stores SET affiliate_tag = $2 WHERE code = $1`, [code, tag]);
  }
  log.info('starting', { role, siteUrl: config.siteUrl, dryRun: config.telegram.dryRun });
  runtime.role = role;

  const tasks: Promise<unknown>[] = [];
  if (has('web')) startHttpServer(config.port);
  if (has('crawler')) {
    // Browser-rendered stores get their own loop so their slower scans never delay the fast ones
    const paths = (render: boolean) => Object.fromEntries(STORES.filter((s) => s.enabled && !!s.render === render).map((s) => [s.code, s.discover]));
    tasks.push(runDiscoveryLoop(adapters, paths(false), config.discover.everyMinutes, ac.signal, 'discovery'));
    tasks.push(runDiscoveryLoop(adapters, paths(true), config.discover.everyMinutes, ac.signal, 'discoveryBrowser'));
    const crawlCodes = config.crawl.stores.length ? config.crawl.stores : STORES.filter((s) => s.enabled && s.adapter === 'schema' && !s.render && !s.listingOnly).map((s) => s.code);
    const crawlAdapters = Object.fromEntries(Object.entries(adapters).filter(([code]) => crawlCodes.includes(code)));
    if (Object.keys(crawlAdapters).length) {
      tasks.push(runCrawlerLoop(crawlAdapters, config.crawl.intervalSeconds, config.crawl.batchSize, ac.signal));
    }
  }
  if (has('sender')) {
    if (config.telegram.dryRun) log.warn('TELEGRAM_PAUSE=true: messages are printed in the logs, not sent');
    runtime.sender = config.telegram.dryRun || !config.telegram.token ? 'dry run (messages only in logs)' : 'live';
    tasks.push(runSenderLoop(createTelegramClient(), ac.signal));
  }
  if (has('bot')) {
    if (!config.telegram.token) { runtime.bot = 'no token'; log.warn('TELEGRAM_BOT_TOKEN missing: interactive bot not started'); }
    else {
      const bot = createBot(config.telegram.token);
      ac.signal.addEventListener('abort', () => bot.stop());
      tasks.push(bot.start({ drop_pending_updates: true, onStart: (me) => { runtime.bot = `running as @${me.username}`; log.info('bot started', { username: me.username }); } })
        .catch((e) => { runtime.bot = `error: ${String(e?.description ?? e?.message ?? e).slice(0, 120)}`; log.error('bot failed', { error: String(e) }); }));
    }
  }
  await Promise.all(tasks);
}

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => { log.info('shutting down'); ac.abort(); setTimeout(() => process.exit(0), 3000).unref(); });
}

main().catch((e) => { log.error('fatal', { error: e instanceof Error ? e.stack : String(e) }); process.exit(1); });
