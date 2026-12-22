import { GrammyError } from 'grammy';
import { pool } from '../lib/db.ts';
import { log } from '../lib/log.ts';
import { sleep } from '../adapters/http.ts';
import { config } from '../config.ts';
import { EXPIRED_SUFFIX, type TelegramPayload } from './format.ts';
import type { TelegramClient } from './client.ts';

/**
 * Delivers queued rows from telegram_alerts.
 * - FOR UPDATE SKIP LOCKED: several sender processes can run safely in parallel.
 * - Per-chat spacing keeps channels under Telegram's ~20 messages/minute limit.
 * - Failures back off exponentially; after 5 attempts the alert is marked failed.
 * - A user who blocked the bot gets unlinked so we stop trying.
 */
const MAX_ATTEMPTS = 5;
const PER_CHAT_GAP_MS = 3_100;
const lastSentAt = new Map<number, number>();

export async function sendDueAlerts(client: TelegramClient, limit = 20): Promise<{ sent: number; failed: number; edited: number }> {
  let sent = 0, failed = 0;
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const postedLastHour = (await c.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM telegram_alerts WHERE kind = 'channel_post' AND status = 'sent' AND sent_at > now() - interval '1 hour'`)).rows[0]?.n ?? 0;
    const channelRoom = Math.max(0, config.telegram.channelMaxPerHour - postedLastHour);
    const { rows } = await c.query<{ id: number; chat_id: number; kind: string; payload: TelegramPayload; attempts: number; user_id: number | null }>(
      `SELECT id, chat_id, kind, payload, attempts, user_id FROM telegram_alerts
        WHERE status = 'queued' AND scheduled_for <= now()
          AND (kind <> 'channel_post' OR $2 > 0)
        ORDER BY (kind = 'channel_post') DESC, scheduled_for
        LIMIT $1 FOR UPDATE SKIP LOCKED`, [limit, channelRoom]);

    let channelLeft = channelRoom;

    for (const a of rows) {
      if (a.kind === 'channel_post' && channelLeft-- <= 0) continue;
      const wait = (lastSentAt.get(a.chat_id) ?? 0) + PER_CHAT_GAP_MS - Date.now();
      if (wait > 0) await sleep(wait);
      try {
        const { messageId } = await client.send(a.chat_id, a.payload);
        lastSentAt.set(a.chat_id, Date.now());
        await c.query(
          `UPDATE telegram_alerts SET status = 'sent', sent_at = now(), telegram_message_id = $2, attempts = attempts + 1, error = NULL WHERE id = $1`,
          [a.id, messageId]);
        sent++;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        const blocked = e instanceof GrammyError && e.error_code === 403;
        const final = blocked || a.attempts + 1 >= MAX_ATTEMPTS;
        await c.query(
          `UPDATE telegram_alerts SET attempts = attempts + 1, error = $2,
                  status = CASE WHEN $3 THEN 'failed'::alert_status ELSE 'queued'::alert_status END,
                  scheduled_for = now() + make_interval(mins => power(2, attempts + 1)::int)
            WHERE id = $1`, [a.id, msg, final]);
        if (blocked && a.user_id) await c.query(`UPDATE users SET telegram_chat_id = NULL WHERE id = $1`, [a.user_id]);
        log.warn('telegram send failed', { alertId: a.id, error: msg, final });
        failed++;
      }
    }
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
  const edited = await editExpiredPosts(client);
  return { sent, failed, edited };
}

/** Append "انتهى العرض" to channel posts whose deal ended. */
async function editExpiredPosts(client: TelegramClient): Promise<number> {
  const { rows } = await pool.query<{ id: number; chat_id: number; telegram_message_id: number; payload: TelegramPayload }>(
    `SELECT id, chat_id, telegram_message_id, payload FROM telegram_alerts WHERE needs_edit LIMIT 20`);
  let n = 0;
  for (const a of rows) {
    try {
      // Drop the buy button on expired posts so nobody lands on a dead deal
      const p = { ...a.payload, buttons: a.payload.buttons.slice(1) };
      await client.editCaption(a.chat_id, a.telegram_message_id, a.payload.text + EXPIRED_SUFFIX, !!a.payload.photo, p);
      n++;
    } catch (e) {
      log.warn('edit failed', { alertId: a.id, error: e instanceof Error ? e.message : String(e) });
    }
    await pool.query(`UPDATE telegram_alerts SET needs_edit = false WHERE id = $1`, [a.id]);
  }
  return n;
}

export async function runSenderLoop(client: TelegramClient, signal?: AbortSignal) {
  log.info('sender started');
  while (!signal?.aborted) {
    try {
      const r = await sendDueAlerts(client);
      if (r.sent || r.failed || r.edited) log.info('sender tick', r);
    } catch (e) {
      log.error('sender tick crashed', { error: e instanceof Error ? e.message : String(e) });
    }
    await sleep(2_000);
  }
}
