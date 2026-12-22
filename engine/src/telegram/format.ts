import { egp } from '../lib/money.ts';
import type { DealType } from '../engine/detector.ts';

export interface DealMessageInput {
  title: string;
  storeCode: string;
  storeNameAr: string;
  categoryTag?: string | null;     // e.g. "موبايلات"
  imageUrl?: string | null;
  price: number;
  listPrice?: number | null;
  referencePrice: number;          // 30-day median
  previousPrice: number;
  realDiscountPct: number;
  storeDiscountPct: number;
  isAllTimeLow: boolean;
  isPriceErrorSuspected: boolean;
  type: DealType;
  shipping?: number | null;
  flashEndsAt?: Date | null;
  buyUrl: string;
  compareUrl?: string;
  watchUrl?: string;
}

export interface TelegramPayload {
  photo?: string;
  text: string;                                  // HTML parse mode
  buttons: { text: string; url: string }[][];
}

const CAPTION_LIMIT = 1024;

export const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const HEADLINES: Record<DealType, (pct: number) => string> = {
  price_error: (p) => `⚠️ خطأ تسعير محتمل -${p}%`,
  big_discount: (p) => `🔥 صفقة لقطة -${p}%`,
  all_time_low: (p) => `📉 أقل سعر على الإطلاق -${p}%`,
  flash: (p) => `⚡ عرض لفترة محدودة -${p}%`,
  price_drop: (p) => `⬇️ السعر نزل -${p}%`,
};

const hashtag = (s: string) => '#' + s.trim().replace(/\s+/g, '_');

function hoursLeft(d: Date): string {
  const mins = Math.max(0, Math.round((d.getTime() - Date.now()) / 60000));
  return mins >= 60 ? `${Math.floor(mins / 60)} س ${mins % 60} د` : `${mins} دقيقة`;
}

/** Channel post for a new deal. Arabic-first, fits Telegram's 1024-char caption limit. */
export function formatDealMessage(d: DealMessageInput): TelegramPayload {
  // "Before" price shown struck-through: the store's was-price if it is higher, else our previous price.
  const before = d.listPrice && d.listPrice > d.price ? d.listPrice : Math.max(d.previousPrice, d.referencePrice);
  const shownPct = Math.max(d.storeDiscountPct, d.realDiscountPct);
  const savings = before - d.price;

  const lines: string[] = [];
  lines.push(`<b>${HEADLINES[d.type](shownPct)}</b>`);
  lines.push('');
  lines.push('<b>{TITLE}</b>');
  lines.push('');
  lines.push(`❌ قبل: <s>${egp(before)} ج.م</s>`);
  lines.push(`✅ الآن: <b>${egp(d.price)} ج.م</b>`);
  lines.push(`💰 وفّر: <b>${egp(savings)} ج.م</b>`);
  // Honesty line when the store's badge is inflated vs. the real 30-day median
  if (d.storeDiscountPct - d.realDiscountPct >= 10) {
    lines.push(`📊 الخصم الحقيقي مقارنة بمتوسط آخر 30 يوم: ${d.realDiscountPct}%`);
  }
  if (d.isAllTimeLow && d.type !== 'all_time_low') lines.push('📉 أقل سعر سجلناه للمنتج ده');
  if (d.isPriceErrorSuspected) lines.push('⏰ غالباً هيتصلّح بسرعة، والمتجر ممكن يلغي الطلب');
  if (d.flashEndsAt) lines.push(`⏳ ينتهي خلال ${hoursLeft(d.flashEndsAt)}`);
  const ship = d.shipping === 0 ? ' · 🚚 شحن مجاني' : d.shipping ? ` · 🚚 شحن ${egp(d.shipping)} ج.م` : '';
  lines.push(`🛒 ${d.storeNameAr}${ship}`);
  lines.push('');
  lines.push([d.categoryTag && hashtag(d.categoryTag), hashtag(d.storeNameAr), '#صياد_العروض'].filter(Boolean).join(' '));

  // Truncate the title only if needed to fit the caption limit
  const skeleton = lines.join('\n');
  const room = CAPTION_LIMIT - (skeleton.length - '{TITLE}'.length);
  let title = escapeHtml(d.title);
  if (title.length > room) title = title.slice(0, Math.max(20, room - 1)).replace(/&[a-z]*$/, '') + '…';
  const text = skeleton.replace('{TITLE}', () => title);

  const buttons: TelegramPayload['buttons'] = [[{ text: `🛒 اشترِ الآن من ${d.storeNameAr}`, url: d.buyUrl }]];
  const row2: { text: string; url: string }[] = [];
  if (d.compareUrl) row2.push({ text: '📊 قارن الأسعار', url: d.compareUrl });
  if (d.watchUrl) row2.push({ text: '🔔 راقب السعر', url: d.watchUrl });
  if (row2.length) buttons.push(row2);

  return { photo: d.imageUrl || undefined, text, buttons };
}

/** Personal DM when a watched product drops. */
export function formatWatchAlert(a: {
  title: string; storeNameAr: string; oldPrice: number; newPrice: number;
  targetPrice?: number | null; reason: 'target' | 'drop' | 'back_in_stock'; buyUrl: string; imageUrl?: string | null;
}): TelegramPayload {
  const head =
    a.reason === 'target' ? '🎯 وصل للسعر اللي طلبته!' :
    a.reason === 'back_in_stock' ? '📦 المنتج رجع متوفر!' : '🔔 السعر نزل على منتج بتراقبه';
  const lines = [
    `<b>${head}</b>`,
    '',
    `<b>${escapeHtml(a.title).slice(0, 300)}</b>`,
    '',
    a.oldPrice > a.newPrice ? `❌ كان: <s>${egp(a.oldPrice)} ج.م</s>` : null,
    `✅ دلوقتي: <b>${egp(a.newPrice)} ج.م</b> على ${a.storeNameAr}`,
    a.targetPrice ? `🎯 السعر المستهدف: ${egp(a.targetPrice)} ج.م` : null,
  ].filter((l): l is string => l !== null);
  return { photo: a.imageUrl || undefined, text: lines.join('\n'), buttons: [[{ text: '🛒 اشترِ الآن', url: a.buyUrl }]] };
}

/** Appended to a channel post when the deal ends. */
export const EXPIRED_SUFFIX = '\n\n❌ <b>انتهى العرض</b>: السعر رجع ارتفع أو المنتج نفد';
