import 'dotenv/config';

function env(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined || v === '') throw new Error(`Missing required env var ${name}`);
  return v;
}
const opt = (name: string) => process.env[name] || undefined;

export const config = {
  databaseUrl: env('DATABASE_URL', 'postgres://postgres:postgres@localhost:5432/dealhunter'),
  telegram: {
    token: opt('TELEGRAM_BOT_TOKEN'),
    channelId: opt('TELEGRAM_CHANNEL_ID'),
    // Live by default. The old TELEGRAM_DRY_RUN variable is ignored on purpose (it was left
    // at "true" in Railway). Set TELEGRAM_PAUSE=true to stop sending without a redeploy of code.
    dryRun: process.env.TELEGRAM_PAUSE === 'true',
    // Safety cap so a burst of new deals can't flood the channel; extras wait for the next hour.
    channelMaxPerHour: Number(process.env.CHANNEL_MAX_PER_HOUR ?? 20),
  },
  // Public URL of THIS service (buy buttons -> /go/:id). On Railway it defaults to the generated domain.
  siteUrl: env('SITE_URL', process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : 'http://localhost:3000').replace(/\/$/, ''),
  // The website (Next.js), once it exists. Enables the "قارن الأسعار" button.
  webUrl: opt('WEB_URL')?.replace(/\/$/, ''),
  port: Number(process.env.PORT ?? 3000),
  discover: {
    // Listing pages per store come from src/stores.ts. Deal pages change fast, so scan often.
    everyMinutes: Number(process.env.DISCOVER_EVERY_MINUTES ?? 5),
  },
  affiliate: {
    amazon: opt('AMAZON_AFFILIATE_TAG'),
    jumia: opt('JUMIA_AFFILIATE_ID'),
    noon: opt('NOON_AFFILIATE_ID'),
  } as Record<string, string | undefined>,
  amazonCreators: {
    clientId: opt('AMAZON_CREATORS_CLIENT_ID'),
    clientSecret: opt('AMAZON_CREATORS_CLIENT_SECRET'),
  },
  crawl: {
    batchSize: Number(process.env.CRAWL_BATCH_SIZE ?? 25),
    intervalSeconds: Number(process.env.CRAWL_INTERVAL_SECONDS ?? 60),
    proxyUrl: opt('SCRAPER_PROXY_URL'),
    // Stores whose product-page refresh is verified and enabled. Until then, listing-page
    // discovery (every DISCOVER_EVERY_MINUTES) is what keeps prices fresh.
    // Empty = every enabled store whose adapter can refresh a product page (schema.org stores).
    stores: (process.env.CRAWL_STORES ?? '').split(',').map((s) => s.trim()).filter(Boolean),
    // Stores to skip entirely, e.g. DISABLED_STORES=talabat,lcw
    disabled: (process.env.DISABLED_STORES ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  },
  timezone: 'Africa/Cairo',
};
