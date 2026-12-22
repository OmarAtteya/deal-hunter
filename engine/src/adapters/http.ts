import { AdapterBlockedError } from './types.ts';

const UAS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  'Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
];

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const jitter = (base: number) => base + Math.floor(Math.random() * base * 0.6);

/**
 * Polite GET for scraper adapters: rotating UA, Arabic locale, timeout, retry with backoff.
 * For heavy JS pages or stronger anti-bot, swap this for Crawlee + Playwright (see docs §7).
 * A proxy (SCRAPER_PROXY_URL) can be wired in with undici's ProxyAgent.
 */
export async function fetchHtml(store: string, url: string, attempts = 3): Promise<string> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, {
        headers: {
          'user-agent': UAS[Math.floor(Math.random() * UAS.length)]!,
          'accept-language': 'ar-EG,ar;q=0.9,en;q=0.8',
          accept: 'text/html,application/xhtml+xml',
        },
        signal: AbortSignal.timeout(15_000),
      });
      if (res.status === 403 || res.status === 429 || res.status === 503) throw new AdapterBlockedError(store, res.status);
      if (res.status === 404) return '';
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      const html = await res.text();
      // Anti-bot interstitials come back as 200 with no products: report them as blocks, not as "0 products"
      if (/<title>\s*(Just a moment|Attention Required|Access Denied|Pardon Our Interruption)|cf-challenge|captcha-delivery|_Incapsula_Resource|px-captcha/i.test(html.slice(0, 20000))) {
        throw new AdapterBlockedError(store, res.status, 'anti-bot challenge page');
      }
      return html;
    } catch (e) {
      // Node's "fetch failed" hides the real reason (DNS, TLS, reset, timeout) in e.cause
      const cause = (e as any)?.cause;
      lastErr = cause && e instanceof Error && !(e instanceof AdapterBlockedError)
        ? new Error(`${e.message}: ${cause.code ?? cause.name ?? ''} ${cause.message ?? ''}`.trim().slice(0, 250))
        : e;
      if (lastErr instanceof AdapterBlockedError && lastErr.reason) break; // a challenge page won't go away on retry
      await sleep(jitter(1500 * 2 ** i));
    }
  }
  throw lastErr;
}
