/**
 * End-to-end demo against a real PostgreSQL (no Telegram token needed: messages print to the console).
 *   createdb dealhunter_demo
 *   DATABASE_URL=postgres://.../dealhunter_demo npm run demo
 * The script loads db/schema.sql if the database is empty, seeds products with 30 days of history,
 * then simulates stores changing prices and shows exactly what the channel and watchers receive.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { pool } from '../src/lib/db.ts';
import { createMockAdapter } from '../src/adapters/mock.ts';
import { upsertOffer } from '../src/engine/ingest.ts';
import { crawlOnce } from '../src/engine/crawler.ts';
import { sendDueAlerts } from '../src/telegram/sender.ts';
import { createConsoleClient } from '../src/telegram/client.ts';
import type { OfferSnapshot } from '../src/adapters/types.ts';
import { syncStores } from '../src/engine/syncStores.ts';
import { normalizeTitle } from '../src/engine/match.ts';

const EGP = (n: number) => Math.round(n * 100);
const title = (s: string) => console.log(`\n\x1b[1;35m━━ ${s} ━━\x1b[0m`);

const mocks = { amazon: createMockAdapter('amazon'), jumia: createMockAdapter('jumia'), noon: createMockAdapter('noon'), btech: createMockAdapter('btech') };
const tg = createConsoleClient();

async function ensureSchema() {
  const { rows: [r] } = await pool.query(`SELECT to_regclass('public.stores') AS t`);
  if (r.t) return;
  const sql = readFileSync(fileURLToPath(new URL('../../db/schema.sql', import.meta.url)), 'utf8');
  await pool.query(sql);
  console.log('schema loaded');
}

type Seed = { slug: string; titleAr: string; cat: string; brand: string; offers: [keyof typeof mocks, string, number, number, number?][] };
const SEEDS: Seed[] = [
  { slug: 'sony-wh-1000xm5', titleAr: 'سماعة سوني WH-1000XM5 لاسلكية بعزل الضوضاء - أسود', cat: 'mobiles-electronics', brand: 'Sony',
    offers: [['amazon', 'B09XS7JWHH', 21999, 22999], ['noon', 'N53346840A', 22499, 22999]] },
  { slug: 'philips-airfryer-xl', titleAr: 'قلاية هوائية فيليبس XL سعة 6.2 لتر', cat: 'home-appliances', brand: 'Philips',
    offers: [['noon', 'N70089123A', 6999, 7499], ['amazon', 'B0BXQ1ZK8Q', 7199, 7499], ['jumia', 'PH889EA1', 7299, 7799, 50]] },
  { slug: 'braun-series-7', titleAr: 'ماكينة حلاقة براون سيريس 7 للرجال - مقاومة للماء', cat: 'home-appliances', brand: 'Braun',
    offers: [['jumia', 'BR771EA2', 7899, 8999, 45], ['amazon', 'B0C8S9QXYZ', 7999, 8499]] },
  { slug: 'iphone-16-pro-256', titleAr: 'آبل آيفون 16 برو - 256 جيجا، تيتانيوم صحراوي', cat: 'mobiles-electronics', brand: 'Apple',
    offers: [['noon', 'N70106199V', 78999, 84999], ['amazon', 'B0DGHYDZR9', 79999, 84999]] },
  { slug: 'juhayna-milk-6x1l', titleAr: 'لبن جهينة كامل الدسم - 6 عبوات × 1 لتر', cat: 'supermarket', brand: 'Juhayna',
    offers: [['amazon', 'B07JUHAYNA', 355, 360]] },
];

const offerIds = new Map<string, number>(); // sku -> offer id

async function seed() {
  await syncStores();
  await pool.query(`TRUNCATE deals, telegram_alerts, watchlist_items, users, telegram_channels, price_history, offers, products, crawl_runs RESTART IDENTITY CASCADE`);
  const stores = Object.fromEntries((await pool.query(`SELECT code, id FROM stores`)).rows.map((r) => [r.code, r.id]));
  const cats = Object.fromEntries((await pool.query(`SELECT slug, id FROM categories`)).rows.map((r) => [r.slug, r.id]));

  for (const s of SEEDS) {
    const { rows: [p] } = await pool.query(
      `INSERT INTO products (slug, title_ar, normalized_title, category_id, image_url) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
      [s.slug, s.titleAr, normalizeTitle(s.titleAr), cats[s.cat], `https://cdn.dealhunter.eg/p/${s.slug}.jpg`]);
    for (const [store, sku, price, list, ship] of s.offers) {
      const snap: OfferSnapshot = {
        storeSku: sku, url: `https://example-store/${store}/${sku}`, title: s.titleAr, pricePiasters: EGP(price),
        listPricePiasters: EGP(list), shippingPiasters: ship ? EGP(ship) : 0, stock: 'in_stock', rating: 4.6, reviewsCount: 1200, brand: s.brand,
      };
      mocks[store].upsert(snap);
      const { id } = await upsertOffer(stores[store], snap, p.id);
      offerIds.set(sku, id);
      // Backfill 45 days of realistic history (small wiggles around the current price)
      await pool.query(
        `INSERT INTO price_history (offer_id, price_piasters, list_price_piasters, stock, recorded_at)
         SELECT $1, ($2 * (1 + ((d % 5) - 2) * 0.01))::int, $3, 'in_stock', now() - make_interval(days => d)
           FROM generate_series(1, 45, 3) d`, [id, EGP(price), EGP(list)]);
    }
  }
  // Cross-store matching: B.TECH lists the same Sony headphones under a different title, no product id given
  const btechSnap: OfferSnapshot = { storeSku: 'BT-SONY-XM5', url: 'https://example-store/btech/sony-xm5',
    title: 'سماعة سوني WH-1000XM5 لاسلكية عازلة للضوضاء، أسود', pricePiasters: EGP(21499), listPricePiasters: EGP(22999),
    shippingPiasters: 0, stock: 'in_stock', rating: 4.5, reviewsCount: 140 };
  mocks.btech.upsert(btechSnap);
  const bt = await upsertOffer(stores.btech, btechSnap);
  offerIds.set('BT-SONY-XM5', bt.id);
  const { rows: [mm] } = await pool.query(
    `SELECT p.slug, o.match_method, o.match_confidence FROM offers o JOIN products p ON p.id = o.product_id WHERE o.id = $1`, [bt.id]);
  console.log(`matching: B.TECH listing attached to "${mm.slug}" (${mm.match_method}, confidence ${mm.match_confidence})`);

  await pool.query(`UPDATE products p SET best_price_piasters = b.price, best_offer_id = b.id, offers_count = b.n
                      FROM (SELECT DISTINCT ON (product_id) product_id, id, current_price_piasters AS price,
                                   count(*) OVER (PARTITION BY product_id) AS n
                              FROM offers ORDER BY product_id, total_cost_piasters) b WHERE b.product_id = p.id`);
  // Channel + a user watching the iPhone with a target price
  await pool.query(`INSERT INTO telegram_channels (chat_id, title, min_score, min_discount_pct) VALUES (-1001234567890, 'Deal Hunter | صفقات مصر', 55, 25)`);
  const { rows: [u] } = await pool.query(`INSERT INTO users (telegram_chat_id, display_name) VALUES (555000111, 'Demo user') RETURNING id`);
  const { rows: [iphone] } = await pool.query(`SELECT id, best_price_piasters FROM products WHERE slug = 'iphone-16-pro-256'`);
  await pool.query(`INSERT INTO watchlist_items (user_id, product_id, target_price_piasters, last_notified_price_piasters) VALUES ($1,$2,$3,$4)`,
    [u.id, iphone.id, EGP(75000), iphone.best_price_piasters]);
  console.log(`seeded ${SEEDS.length} products, ${offerIds.size} offers, 45 days of history, 1 channel, 1 watcher (iPhone ≤ 75,000)`);
}

const dueNow = () => pool.query(`UPDATE offers SET next_check_at = now()`);

async function step(label: string) {
  await dueNow();
  const r = await crawlOnce(mocks, 100);
  console.log(`crawl: checked=${r.checked} changed=${r.changed} new/confirmed deals=${r.deals}`);
  const s = await sendDueAlerts(tg);
  console.log(`sender: sent=${s.sent} failed=${s.failed} edited=${s.edited}  (${label})`);
}

async function main() {
  await ensureSchema();
  title('1. Seed');
  await seed();

  title('2. Baseline crawl: nothing changed -> nothing posted');
  await step('baseline');

  title('3. Stores change prices');
  mocks.amazon.setPrice('B09XS7JWHH', EGP(12999));   // Sony: -41% real -> big deal + all-time low
  mocks.noon.setPrice('N70089123A', EGP(4299));      // Air fryer: -39% (appliances threshold 30%)
  mocks.jumia.setPrice('BR771EA2', EGP(2199));       // Braun: -72% -> suspected price error (held for 2nd read)
  mocks.noon.setPrice('N70106199V', EGP(73999));     // iPhone: -6% -> under watcher's 75,000 target
  mocks.amazon.setPrice('B07JUHAYNA', EGP(349));     // Milk: -2% -> noise, ignored
  console.log('Sony -41% · Air fryer -39% · Braun -72% · iPhone -6% · Milk -2%');
  await step('after price changes');

  title('4. Two minutes later: second read confirms the Braun price error');
  await step('price error confirmation');

  title('5. Sony price goes back up -> deal expires, channel post is edited');
  mocks.amazon.setPrice('B09XS7JWHH', EGP(21999));
  await step('after expiry');

  title('Summary');
  const deals = await pool.query(
    `SELECT d.id, d.type, d.status, d.real_discount_pct AS real, d.store_discount_pct AS store, d.score,
            d.is_all_time_low AS atl, d.confirmed_at IS NOT NULL AS confirmed, p.slug
       FROM deals d JOIN products p ON p.id = d.product_id ORDER BY d.id`);
  console.table(deals.rows);
  const alerts = await pool.query(`SELECT kind, status, chat_id, dedupe_key FROM telegram_alerts ORDER BY id`);
  console.table(alerts.rows);
  await pool.end();
}

main().catch(async (e) => { console.error(e); await pool.end(); process.exit(1); });
