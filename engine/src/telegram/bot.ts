import { Bot, InlineKeyboard, type Context } from 'grammy';
import { autoRetry } from '@grammyjs/auto-retry';
import { pool } from '../lib/db.ts';
import { egp, parsePrice } from '../lib/money.ts';
import { goLink } from '../lib/affiliate.ts';
import { escapeHtml } from './format.ts';
import { log } from '../lib/log.ts';

/**
 * Interactive bot (users talk to it in private chat):
 *   /start            welcome
 *   /start <token>    link a website account (token from users.telegram_link_token)
 *   /start watch_<id> one-tap "watch this product" from a channel post button
 *   /watch <id|product-url> [target price]
 *   /list             my watchlist (with remove buttons)
 *   /deals            top 5 live deals
 * Channel auto-posting does NOT go through here: it is the outbox sender (sender.ts).
 */

async function userIdFor(ctx: Context): Promise<number> {
  const chatId = ctx.chat!.id;
  const { rows: [u] } = await pool.query<{ id: number }>(
    `INSERT INTO users (telegram_chat_id, telegram_username, display_name)
     VALUES ($1, $2, $3)
     ON CONFLICT (telegram_chat_id) DO UPDATE SET telegram_username = EXCLUDED.telegram_username
     RETURNING id`,
    [chatId, ctx.from?.username ?? null, ctx.from?.first_name ?? null]);
  return u!.id;
}

async function addWatch(ctx: Context, productId: number, target: number | null) {
  const { rows: [p] } = await pool.query<{ title_ar: string; best_price_piasters: number | null }>(
    `SELECT title_ar, best_price_piasters FROM products WHERE id = $1 AND is_active`, [productId]);
  if (!p) return ctx.reply('مش لاقي المنتج ده 🤔 تأكد من الرقم أو الرابط.');
  const userId = await userIdFor(ctx);
  await pool.query(
    `INSERT INTO watchlist_items (user_id, product_id, target_price_piasters, last_notified_price_piasters)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, product_id) DO UPDATE SET target_price_piasters = EXCLUDED.target_price_piasters`,
    [userId, productId, target, p.best_price_piasters]);
  const now = p.best_price_piasters ? `\nالسعر الحالي: <b>${egp(p.best_price_piasters)} ج.م</b>` : '';
  const goal = target ? `\nهنبعتلك أول ما يوصل <b>${egp(target)} ج.م</b> أو أقل 🎯` : '\nهنبعتلك لما السعر ينزل 10% أو أكتر 🔔';
  return ctx.reply(`✅ ضفنا للمراقبة:\n<b>${escapeHtml(p.title_ar)}</b>${now}${goal}`, { parse_mode: 'HTML' });
}

export function createBot(token: string) {
  const bot = new Bot(token);
  bot.api.config.use(autoRetry());

  bot.command('start', async (ctx) => {
    const arg = ctx.match?.trim();
    if (arg?.startsWith('watch_')) return addWatch(ctx, Number(arg.slice(6)), null);
    if (arg) {
      const { rowCount } = await pool.query(
        `UPDATE users SET telegram_chat_id = $2, telegram_username = $3, telegram_link_token = NULL
          WHERE telegram_link_token = $1`, [arg, ctx.chat.id, ctx.from?.username ?? null]);
      if (rowCount) return ctx.reply('🔗 تم ربط حسابك بنجاح! كل تنبيهات قائمة المراقبة هتوصلك هنا.');
    }
    await userIdFor(ctx);
    return ctx.reply(
      [
        '👋 أهلاً بيك في <b>صياد العروض</b>!',
        '',
        'بنراقب أسعار أمازون وجوميا ونون، ونبعتلك أول ما سعر منتج بتحبه ينزل.',
        '',
        '• /watch رقم المنتج أو رابطه [السعر المستهدف]',
        '  مثال: <code>/watch 105 15000</code>',
        '• /list قائمة المراقبة بتاعتك',
        '• /deals أقوى 5 صفقات دلوقتي',
      ].join('\n'),
      { parse_mode: 'HTML' });
  });

  bot.command('watch', async (ctx) => {
    const [ref, priceRaw] = (ctx.match ?? '').trim().split(/\s+/);
    if (!ref) return ctx.reply('ابعت رقم المنتج أو رابطه من الموقع، مثال: /watch 105 15000');
    let productId = Number(ref);
    if (!Number.isInteger(productId)) {
      const slug = ref.match(/\/p\/([^/?#]+)/)?.[1];
      const { rows: [p] } = await pool.query<{ id: number }>(`SELECT id FROM products WHERE slug = $1`, [slug ?? '']);
      productId = p?.id ?? NaN;
    }
    if (!Number.isInteger(productId)) return ctx.reply('مش لاقي المنتج ده 🤔 ابعت رابط صفحة المنتج من موقعنا.');
    return addWatch(ctx, productId, priceRaw ? parsePrice(priceRaw) : null);
  });

  bot.command('list', async (ctx) => {
    const userId = await userIdFor(ctx);
    const { rows } = await pool.query<{ id: number; title_ar: string; best: number | null; target: number | null }>(
      `SELECT w.id, p.title_ar, p.best_price_piasters AS best, w.target_price_piasters AS target
         FROM watchlist_items w JOIN products p ON p.id = w.product_id
        WHERE w.user_id = $1 ORDER BY w.created_at DESC LIMIT 20`, [userId]);
    if (!rows.length) return ctx.reply('قائمة المراقبة فاضية. استخدم /watch عشان تضيف منتج.');
    const kb = new InlineKeyboard();
    const text = rows.map((r, i) => {
      kb.text(`❌ ${i + 1}`, `unwatch:${r.id}`);
      if ((i + 1) % 5 === 0) kb.row();
      return `${i + 1}. ${escapeHtml(r.title_ar.slice(0, 60))}\n   💰 ${r.best ? egp(r.best) : '—'} ج.م${r.target ? ` · 🎯 ${egp(r.target)}` : ''}`;
    }).join('\n\n');
    return ctx.reply(`<b>📋 قائمة المراقبة</b>\n\n${text}`, { parse_mode: 'HTML', reply_markup: kb });
  });

  bot.callbackQuery(/^unwatch:(\d+)$/, async (ctx) => {
    const userId = await userIdFor(ctx);
    await pool.query(`DELETE FROM watchlist_items WHERE id = $1 AND user_id = $2`, [Number(ctx.match[1]), userId]);
    await ctx.answerCallbackQuery({ text: 'اتشال من المراقبة ✅' });
  });

  bot.command('deals', async (ctx) => {
    const { rows } = await pool.query<{ offer_id: number; id: number; title: string; price: number; pct: number; store: string }>(
      `SELECT d.id, d.offer_id, COALESCE(p.title_ar, o.title_raw) AS title, d.price_piasters AS price,
              GREATEST(d.real_discount_pct, COALESCE(d.store_discount_pct, 0)) AS pct, s.name_ar AS store
         FROM deals d JOIN offers o ON o.id = d.offer_id JOIN stores s ON s.id = o.store_id
         LEFT JOIN products p ON p.id = d.product_id
        WHERE d.status = 'active' AND d.confirmed_at IS NOT NULL
        ORDER BY d.score DESC, d.detected_at DESC LIMIT 5`);
    if (!rows.length) return ctx.reply('مفيش صفقات قوية دلوقتي، هنبعتلك أول ما نلاقي 👀');
    const kb = new InlineKeyboard();
    rows.forEach((r, i) => kb.url(`🛒 ${i + 1}`, goLink(r.offer_id, 'tg_alert', r.id)));
    const text = rows.map((r, i) =>
      `${i + 1}. 🔥 <b>-${r.pct}%</b> ${escapeHtml(r.title.slice(0, 70))}\n   <b>${egp(r.price)} ج.م</b> على ${r.store}`).join('\n\n');
    return ctx.reply(`<b>🔥 أقوى الصفقات دلوقتي</b>\n\n${text}`, { parse_mode: 'HTML', reply_markup: kb });
  });

  bot.catch((err) => log.error('bot error', { error: err.message }));
  return bot;
}
