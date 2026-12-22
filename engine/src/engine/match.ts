import type pg from 'pg';
import type { OfferSnapshot } from '../adapters/types.ts';

/**
 * Cross-store product matching (the basis of price comparison):
 *   1. same GTIN/EAN                                   -> certain
 *   2. title similarity (pg_trgm) >= 0.6 + price within ±40%, and the product has
 *      no offer from this store yet                     -> fuzzy match
 *   3. otherwise create a new canonical product
 */

const NOISE = [
  'جديد', 'اصلي', 'أصلي', 'ضمان', 'شحن مجاني', 'نسخة', 'عرض', 'خصم', 'متوفر', 'الوكيل',
  'new', 'original', 'warranty', 'free shipping', 'official', 'version', 'with', 'and', 'for', 'the',
];

export function normalizeTitle(s: string): string {
  let t = s.toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/(\d+)\s*(gb|جيجا|جيجابايت)/g, '$1gb')
    .replace(/(\d+)\s*(tb|تيرا)/g, '$1tb')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ');
  for (const w of NOISE) t = t.replace(new RegExp(`(^|\\s)${w}(?=\\s|$)`, 'g'), ' ');
  return t.replace(/\s+/g, ' ').trim().slice(0, 300);
}

/** Keyword -> category slug (from db seed). Good enough until store_category_map is filled in. */
const CATEGORY_RULES: [RegExp, string][] = [
  [/iphone|ايفون|galaxy|جالاكسي|موبايل|هاتف|phone|redmi|ريدمي|oppo|اوبو|realme|honor|هونر|ipad|تابلت|tablet|سماعه|سماعة|headphone|earbuds|airpods|ايربودز|شاحن|charger|power ?bank|باور|smart ?watch|ساعه ذكيه|ساعة ذكية|tv|شاشه|شاشة|تلفزيون/, 'mobiles-electronics'],
  [/laptop|لاب ?توب|playstation|بلايستيشن|ps5|xbox|gaming|جيمنج|ماوس|mouse|keyboard|كيبورد|monitor|مونيتور|printer|طابعه|طابعة|ssd|هارد/, 'computers-gaming'],
  [/تكييف|air ?condition|ثلاجه|ثلاجة|refrigerator|fridge|غساله|غسالة|washing|بوتاجاز|cooker|ميكروويف|microwave|قلايه|قلاية|fryer|خلاط|blender|مكنسه|مكنسة|vacuum|كبه|كبة|iron|سخان|heater|مروحه|مروحة|fan|ديب ?فريزر|freezer|حلاقه|حلاقة|shaver/, 'home-appliances'],
  [/عطر|perfume|parfum|eau de|سيروم|serum|كريم|cream|مكياج|makeup|شامبو|shampoo|lipstick|روج|بشره|بشرة|skin/, 'beauty-fragrance'],
  [/حفاض|diaper|pampers|بامبرز|baby|اطفال|أطفال|رضاعه|رضاعة|stroller|عربيه اطفال/, 'baby-kids'],
  [/جري|running|رياضي|sport|gym|جيم|yoga|يوجا|دمبل|dumbbell|treadmill|مشايه|مشاية|bicycle|عجله|عجلة/, 'sports'],
  [/تيشيرت|t-?shirt|قميص|shirt|بنطلون|pants|jeans|جينز|جاكيت|jacket|فستان|dress|حذاء|shoe|sneaker|كوتشي|شنطه|شنطة|bag|hoodie|هودي|بلوزه|بلوزة|shorts|شورت|بيجامه|بيجامة/, 'fashion'],
  [/لبن|milk|قهوه|قهوة|coffee|نسكافيه|nescafe|شاي|tea|زيت|oil|سكر|sugar|رز|rice|مكرونه|مكرونة|pasta|جبنه|جبنة|cheese|عصير|juice|مياه|water|بسكويت|biscuit|شيبسي|chips|منظف|detergent|صابون|soap|تونه|تونة/, 'supermarket'],
];

export function guessCategory(title: string): string | null {
  const t = normalizeTitle(title);
  for (const [re, slug] of CATEGORY_RULES) if (re.test(t)) return slug;
  return null;
}

const slugify = (s: string) =>
  s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'product';

export async function matchOrCreateProduct(c: pg.PoolClient, storeId: number, snap: OfferSnapshot): Promise<{ productId: number; method: 'gtin' | 'fuzzy' | null; confidence: number | null }> {
  const norm = normalizeTitle(snap.title);

  if (snap.gtin) {
    const { rows: [p] } = await c.query<{ id: number }>(`SELECT id FROM products WHERE gtin = $1`, [snap.gtin]);
    if (p) return { productId: p.id, method: 'gtin', confidence: 1 };
  }

  const { rows: [m] } = await c.query<{ id: number; sim: number }>(
    `SELECT p.id, similarity(p.normalized_title, $1) AS sim
       FROM products p
      WHERE p.normalized_title % $1
        AND similarity(p.normalized_title, $1) >= 0.6
        AND (p.best_price_piasters IS NULL OR $2::int BETWEEN p.best_price_piasters * 0.6 AND p.best_price_piasters * 1.4)
        AND NOT EXISTS (SELECT 1 FROM offers o WHERE o.product_id = p.id AND o.store_id = $3)
      ORDER BY sim DESC LIMIT 1`,
    [norm, snap.pricePiasters, storeId]);
  if (m) return { productId: m.id, method: 'fuzzy', confidence: Math.round(m.sim * 100) / 100 };

  const cat = guessCategory(snap.title);
  let brandId: number | null = null;
  if (snap.brand?.trim()) {
    const { rows: [b] } = await c.query<{ id: number }>(
      `INSERT INTO brands (slug, name_en) VALUES ($1, $2)
       ON CONFLICT (slug) DO UPDATE SET name_en = brands.name_en RETURNING id`, [slugify(snap.brand), snap.brand.trim().slice(0, 80)]);
    brandId = b!.id;
  }
  const { rows: [created] } = await c.query<{ id: number }>(
    `INSERT INTO products (slug, title_ar, normalized_title, category_id, image_url, gtin, best_price_piasters, brand_id)
     VALUES ($1 || '-' || substr(md5(random()::text), 1, 6), $2, $3, (SELECT id FROM categories WHERE slug = $4), $5, $6, $7, $8)
     RETURNING id`,
    [slugify(snap.title), snap.title, norm, cat, snap.imageUrl ?? null, snap.gtin ?? null, snap.pricePiasters, brandId]);
  return { productId: created!.id, method: null, confidence: null };
}
