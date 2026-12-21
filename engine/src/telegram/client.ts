import { Api, GrammyError, InlineKeyboard } from 'grammy';
import { autoRetry } from '@grammyjs/auto-retry';
import { config } from '../config.ts';
import type { TelegramPayload } from './format.ts';

/** Thin interface so the sender can run against real Telegram or the console (dry run / tests). */
export interface TelegramClient {
  send(chatId: number, p: TelegramPayload): Promise<{ messageId: number }>;
  editCaption(chatId: number, messageId: number, text: string, hasPhoto: boolean, p: TelegramPayload): Promise<void>;
}

const keyboard = (p: TelegramPayload) => {
  const kb = new InlineKeyboard();
  p.buttons.forEach((row, i) => {
    row.forEach((b) => kb.url(b.text, b.url));
    if (i < p.buttons.length - 1) kb.row();
  });
  return kb;
};

export function createTelegramClient(): TelegramClient {
  if (config.telegram.dryRun || !config.telegram.token) return createConsoleClient();
  const api = new Api(config.telegram.token);
  // Honors Telegram's 429 retry_after automatically
  api.config.use(autoRetry({ maxRetryAttempts: 3, maxDelaySeconds: 60 }));

  return {
    async send(chatId, p) {
      const opts = { parse_mode: 'HTML' as const, reply_markup: keyboard(p) };
      if (p.photo) {
        try {
          const m = await api.sendPhoto(chatId, p.photo, { ...opts, caption: p.text });
          return { messageId: m.message_id };
        } catch (e) {
          // Bad/blocked image URL -> fall back to a text message instead of losing the deal
          if (!(e instanceof GrammyError) || e.error_code !== 400) throw e;
        }
      }
      const m = await api.sendMessage(chatId, p.text, { ...opts, link_preview_options: { is_disabled: true } });
      return { messageId: m.message_id };
    },
    async editCaption(chatId, messageId, text, hasPhoto, p) {
      const opts = { parse_mode: 'HTML' as const, reply_markup: keyboard(p) };
      if (hasPhoto) await api.editMessageCaption(chatId, messageId, { ...opts, caption: text });
      else await api.editMessageText(chatId, messageId, text, opts);
    },
  };
}

/** Prints messages instead of sending them. */
export function createConsoleClient(sink: (s: string) => void = console.log): TelegramClient & { sent: { chatId: number; p: TelegramPayload }[] } {
  let id = 1000;
  const sent: { chatId: number; p: TelegramPayload }[] = [];
  const strip = (h: string) => h.replace(/<\/?(b|s|i)>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  return {
    sent,
    async send(chatId, p) {
      sent.push({ chatId, p });
      sink(
        `\n┌─ 📨 to ${chatId}${p.photo ? ` · 🖼 ${p.photo}` : ''}\n` +
        strip(p.text).split('\n').map((l) => `│ ${l}`).join('\n') +
        '\n│ ' + p.buttons.map((r) => r.map((b) => `[${b.text}]`).join(' ')).join('\n│ ') +
        '\n└─',
      );
      return { messageId: ++id };
    },
    async editCaption(chatId, messageId, text) {
      sink(`\n✏️  edit message ${messageId} in ${chatId}: …${strip(text).split('\n').slice(-1)[0]}`);
    },
  };
}
