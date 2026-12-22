import { existsSync, readFileSync } from 'node:fs';
import type { Browser } from 'playwright-core';
import { log } from '../lib/log.ts';
import { AdapterBlockedError } from './types.ts';

/**
 * Headless Chromium for stores whose prices only appear after JavaScript runs.
 * Kept deliberately small for a single Railway service:
 * - one shared browser, one page at a time (calls are queued),
 * - images, fonts and media are not downloaded,
 * - the browser closes after 60s idle, so it only uses memory during a scan.
 * It does not hide that it is a headless browser and never tries to pass anti-bot checks:
 * a 403/429/503 or a challenge page is reported as a block, same as plain HTTP.
 */
const CANDIDATES = [process.env.CHROMIUM_PATH, '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/chromium', '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'];
export const chromiumPath = CANDIDATES.find((p) => p && existsSync(p));

/** Container memory limit in MB (cgroup v2/v1), if any. */
function memoryLimitMb(): number | null {
  for (const f of ['/sys/fs/cgroup/memory.max', '/sys/fs/cgroup/memory/memory.limit_in_bytes']) {
    try {
      const v = readFileSync(f, 'utf8').trim();
      const n = Number(v);
      if (v !== 'max' && Number.isFinite(n) && n < 1e15) return Math.round(n / 1048576);
    } catch { /* not there */ }
  }
  return null;
}
export const memoryMb = memoryLimitMb();
// Below this the browser would risk crashing the whole service (website + bot), so it stays off
const MIN_MB = Number(process.env.BROWSER_MIN_MEMORY_MB ?? 450);
export const browserAllowed = process.env.BROWSER_DISABLED !== 'true' && (memoryMb == null || memoryMb >= MIN_MB);

let browserP: Promise<Browser> | null = null;
let idleTimer: NodeJS.Timeout | null = null;
let queue: Promise<unknown> = Promise.resolve();
export const renderStats = { renders: 0, failures: 0, lastError: '' as string, lastAt: '' as string };

async function getBrowser(): Promise<Browser> {
  if (!chromiumPath) throw new Error('headless browser not installed on this server (no chromium found)');
  if (!browserAllowed) throw new Error(`headless browser off: server memory ${memoryMb} MB is below ${MIN_MB} MB`);
  if (!browserP) {
    const { chromium } = await import('playwright-core');
    browserP = chromium.launch({
      executablePath: chromiumPath,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--no-zygote', '--js-flags=--max-old-space-size=256'],
    });
    browserP.catch(() => { browserP = null; });
  }
  return browserP;
}

function scheduleClose() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(async () => {
    const b = browserP;
    browserP = null;
    if (b) await (await b).close().catch(() => {});
  }, 60_000);
}

const CHALLENGE = /<title>\s*(Just a moment|Attention Required|Access Denied|Pardon Our Interruption)|cf-challenge|captcha-delivery|_Incapsula_Resource|px-captcha/i;

async function renderOnce(store: string, url: string, waitMs: number): Promise<string> {
  const browser = await getBrowser();
  const ctx = await browser.newContext({ locale: 'ar-EG', viewport: { width: 1280, height: 2000 } });
  try {
    await ctx.route('**/*', (route) => {
      const t = route.request().resourceType();
      return t === 'image' || t === 'font' || t === 'media' ? route.abort() : route.continue();
    });
    const page = await ctx.newPage();
    const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 35_000 }).catch((e: Error) => {
      // Stores behind bot protection often just cut the connection: that is a block, not a bug
      if (/ERR_HTTP2_PROTOCOL_ERROR|ERR_CONNECTION_RESET|ERR_CONNECTION_CLOSED|ERR_EMPTY_RESPONSE/.test(e.message)) {
        throw new AdapterBlockedError(store, 0, 'connection cut by the store (headless browser)');
      }
      throw e;
    });
    const status = res?.status() ?? 0;
    if (status === 403 || status === 429 || status === 503) throw new AdapterBlockedError(store, status, 'headless browser');
    if (status === 404) return '';
    await page.waitForLoadState('networkidle', { timeout: waitMs }).catch(() => {});
    // Trigger lazy-loaded product grids
    await page.evaluate(() => window.scrollBy(0, 3000)).catch(() => {});
    await page.waitForTimeout(1500);
    const html = await page.content();
    if (CHALLENGE.test(html.slice(0, 20000))) throw new AdapterBlockedError(store, status, 'anti-bot challenge page');
    return html;
  } finally {
    await ctx.close().catch(() => {});
  }
}

/** Rendered HTML of a page (after its JavaScript ran). Serialized: one page at a time. */
export function renderHtml(store: string, url: string, waitMs = 10_000): Promise<string> {
  const job = queue.then(async () => {
    if (idleTimer) clearTimeout(idleTimer);
    try {
      const html = await renderOnce(store, url, waitMs);
      renderStats.renders++;
      renderStats.lastAt = new Date().toISOString();
      return html;
    } catch (e) {
      renderStats.failures++;
      renderStats.lastError = `${store}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 250);
      // A crashed browser is relaunched on the next call
      if (e instanceof Error && /Target closed|browser has been closed|crashed/i.test(e.message)) browserP = null;
      log.warn('render failed', { store, url, error: renderStats.lastError });
      throw e;
    } finally {
      scheduleClose();
    }
  });
  queue = job.catch(() => {});
  return job;
}
