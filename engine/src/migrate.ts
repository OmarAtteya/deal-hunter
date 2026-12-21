import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { pool } from './lib/db.ts';
import { log } from './lib/log.ts';

/**
 * First boot on an empty database: load db/schema.sql. Safe to call on every start.
 * Later schema changes should become numbered migration files (e.g. with node-pg-migrate).
 */
export async function ensureSchema() {
  const { rows: [r] } = await pool.query<{ t: string | null }>(`SELECT to_regclass('public.stores') AS t`);
  if (r?.t) return false;
  const candidates = ['../../db/schema.sql', '../db/schema.sql'].map((p) => fileURLToPath(new URL(p, import.meta.url)));
  const file = candidates.find(existsSync);
  if (!file) throw new Error(`schema.sql not found (looked in ${candidates.join(', ')})`);
  await pool.query(readFileSync(file, 'utf8'));
  log.info('database schema created', { file });
  return true;
}
