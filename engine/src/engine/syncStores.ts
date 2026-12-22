import { pool } from '../lib/db.ts';
import { config } from '../config.ts';
import { STORES } from '../stores.ts';

/** Upsert every store from src/stores.ts into the stores table (names, colors, enabled flag). */
export async function syncStores() {
  for (const s of STORES) {
    const active = s.enabled && s.adapter !== 'none' && !config.crawl.disabled.includes(s.code);
    await pool.query(
      `INSERT INTO stores (code, name_ar, name_en, base_url, brand_color, source_type, affiliate_url_template, is_active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (code) DO UPDATE SET name_ar = EXCLUDED.name_ar, name_en = EXCLUDED.name_en, base_url = EXCLUDED.base_url,
         brand_color = EXCLUDED.brand_color, affiliate_url_template = COALESCE(EXCLUDED.affiliate_url_template, stores.affiliate_url_template),
         is_active = EXCLUDED.is_active, updated_at = now()`,
      [s.code, s.nameAr, s.nameEn, s.baseUrl, s.color, s.adapter === 'official' ? 'official_api' : s.adapter === 'schema' ? 'scraper' : 'affiliate_feed',
        s.affiliateTemplate ?? null, active]);
  }
}

