-- =====================================================================
-- Deal Hunter — PostgreSQL 16 Schema  (v0.1)
-- =====================================================================
-- Conventions
--   * All money is stored as INTEGER piasters (قروش): 12,499.00 EGP = 1249900
--     -> no floating-point rounding errors.
--   * Bilingual text uses *_ar / *_en columns (Arabic is the default locale).
--   * A "product" is the canonical item (e.g. "iPhone 15 128GB Black").
--     An "offer" is that product as listed by ONE store. Comparison = one
--     product with many offers.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pg_trgm;     -- fuzzy name matching
CREATE EXTENSION IF NOT EXISTS citext;      -- case-insensitive slugs/emails

-- ---------------------------------------------------------------------
-- ENUMS
-- ---------------------------------------------------------------------
CREATE TYPE source_type      AS ENUM ('official_api', 'affiliate_feed', 'scraper');
CREATE TYPE stock_status     AS ENUM ('in_stock', 'low_stock', 'out_of_stock', 'unknown');
CREATE TYPE deal_type        AS ENUM ('big_discount', 'price_drop', 'all_time_low', 'price_error', 'flash');
CREATE TYPE deal_status      AS ENUM ('active', 'expired', 'rejected');
CREATE TYPE match_method     AS ENUM ('gtin', 'model_number', 'fuzzy', 'manual');
CREATE TYPE alert_kind       AS ENUM ('channel_post', 'price_drop_dm', 'target_price_dm', 'back_in_stock_dm');
CREATE TYPE alert_status     AS ENUM ('queued', 'sent', 'failed', 'skipped');
CREATE TYPE click_source     AS ENUM ('web', 'pwa', 'app', 'tg_channel', 'tg_alert');

-- ---------------------------------------------------------------------
-- 1. STORES — Amazon.eg / Jumia / Noon (+ future stores)
-- ---------------------------------------------------------------------
CREATE TABLE stores (
    id                       SMALLSERIAL PRIMARY KEY,
    code                     CITEXT      NOT NULL UNIQUE,         -- 'amazon', 'jumia', 'noon'
    name_ar                  TEXT        NOT NULL,
    name_en                  TEXT        NOT NULL,
    base_url                 TEXT        NOT NULL,                -- https://www.amazon.eg
    logo_url                 TEXT,
    brand_color              CHAR(7),                             -- '#FF9900'
    source_type              source_type NOT NULL,
    -- Affiliate: placeholders {url} {sku} {tag} {sub_id}
    affiliate_url_template   TEXT,                                -- 'https://www.amazon.eg/dp/{sku}?tag={tag}'
    affiliate_tag            TEXT,
    default_shipping_piasters INTEGER    NOT NULL DEFAULT 0,
    free_shipping_threshold_piasters INTEGER,
    crawl_rate_per_minute    INTEGER     NOT NULL DEFAULT 30,     -- rate-limit budget
    is_active                BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 2. CATEGORIES — self-referencing tree + per-store category mapping
-- ---------------------------------------------------------------------
CREATE TABLE categories (
    id            SERIAL PRIMARY KEY,
    parent_id     INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    slug          CITEXT  NOT NULL UNIQUE,                        -- 'mobiles-electronics'
    name_ar       TEXT    NOT NULL,                               -- 'موبايلات وإلكترونيات'
    name_en       TEXT    NOT NULL,
    icon          TEXT,                                           -- lucide icon name: 'smartphone'
    sort_order    SMALLINT NOT NULL DEFAULT 0,
    -- minimum discount to qualify as "hot" in this category (groceries 20%, fashion 50%...)
    hot_deal_threshold_pct SMALLINT NOT NULL DEFAULT 40,
    is_active     BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE INDEX idx_categories_parent ON categories(parent_id);

-- Store taxonomies differ; map each store's category path to ours.
CREATE TABLE store_category_map (
    store_id            SMALLINT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    store_category_key  TEXT     NOT NULL,                        -- e.g. Jumia 'phones-tablets/smartphones'
    category_id         INTEGER  NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    PRIMARY KEY (store_id, store_category_key)
);

-- ---------------------------------------------------------------------
-- 3. BRANDS
-- ---------------------------------------------------------------------
CREATE TABLE brands (
    id        SERIAL PRIMARY KEY,
    slug      CITEXT NOT NULL UNIQUE,                             -- 'samsung'
    name_ar   TEXT,
    name_en   TEXT   NOT NULL,
    aliases   TEXT[] NOT NULL DEFAULT '{}'                        -- {'سامسونج','samsung electronics'}
);

-- ---------------------------------------------------------------------
-- 4. PRODUCTS — canonical product (one row per real-world item)
-- ---------------------------------------------------------------------
CREATE TABLE products (
    id                BIGSERIAL PRIMARY KEY,
    slug              CITEXT   NOT NULL UNIQUE,                   -- 'samsung-galaxy-s24-ultra-256gb'
    title_ar          TEXT     NOT NULL,
    title_en          TEXT,
    normalized_title  TEXT     NOT NULL,                          -- lowercased, marketing words stripped
    brand_id          INTEGER  REFERENCES brands(id),
    category_id       INTEGER  REFERENCES categories(id),
    model_number      TEXT,                                       -- 'SM-S928B'
    gtin              TEXT,                                       -- EAN/UPC when known
    image_url         TEXT,                                       -- our CDN copy (R2)
    specs             JSONB    NOT NULL DEFAULT '{}',             -- {"storage":"256GB","color":"Titanium Black"}

    -- Denormalized aggregates refreshed by workers (fast listing pages)
    best_price_piasters      INTEGER,
    best_offer_id            BIGINT,                              -- FK added after offers table
    lowest_price_ever_piasters INTEGER,
    lowest_price_ever_at     TIMESTAMPTZ,
    median_price_30d_piasters INTEGER,                            -- reference price for "real" discount
    avg_rating               NUMERIC(2,1),                        -- 0.0–5.0, weighted across stores
    total_reviews            INTEGER  NOT NULL DEFAULT 0,
    popularity_score         INTEGER  NOT NULL DEFAULT 0,         -- clicks + watchers + store rank
    offers_count             SMALLINT NOT NULL DEFAULT 0,

    is_active         BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_products_gtin   ON products(gtin) WHERE gtin IS NOT NULL;
CREATE INDEX idx_products_category     ON products(category_id) WHERE is_active;
CREATE INDEX idx_products_brand_model  ON products(brand_id, model_number);
CREATE INDEX idx_products_title_trgm   ON products USING gin (normalized_title gin_trgm_ops);
CREATE INDEX idx_products_best_price   ON products(category_id, best_price_piasters);

-- ---------------------------------------------------------------------
-- 5. OFFERS — a product as sold by one store (one listing)
-- ---------------------------------------------------------------------
CREATE TABLE offers (
    id                    BIGSERIAL PRIMARY KEY,
    product_id            BIGINT   REFERENCES products(id) ON DELETE SET NULL, -- NULL until matched
    store_id              SMALLINT NOT NULL REFERENCES stores(id),
    store_sku             TEXT     NOT NULL,                      -- ASIN / Jumia SKU / Noon N-code
    url                   TEXT     NOT NULL,                      -- clean canonical store URL (no tags)
    title_raw             TEXT     NOT NULL,                      -- title exactly as the store shows it
    image_url_raw         TEXT,
    seller_name           TEXT,
    is_fulfilled_by_store BOOLEAN,                                -- FBA / Jumia Express / Noon Express

    current_price_piasters  INTEGER NOT NULL,
    list_price_piasters     INTEGER,                              -- store's "was" price (may be inflated)
    shipping_piasters       INTEGER,                              -- NULL = unknown, 0 = free
    currency                CHAR(3) NOT NULL DEFAULT 'EGP',
    stock                   stock_status NOT NULL DEFAULT 'unknown',
    rating                  NUMERIC(2,1),
    reviews_count           INTEGER NOT NULL DEFAULT 0,
    store_bestseller_rank   INTEGER,
    coupon_text             TEXT,                                 -- 'خصم إضافي 10% بكود SAVE10'
    flash_ends_at           TIMESTAMPTZ,

    -- Computed for fast sorting/filtering
    store_discount_pct      SMALLINT GENERATED ALWAYS AS (
        CASE WHEN list_price_piasters > current_price_piasters AND list_price_piasters > 0
             THEN ((list_price_piasters - current_price_piasters) * 100 / list_price_piasters)::SMALLINT
             ELSE 0 END
    ) STORED,
    total_cost_piasters     INTEGER GENERATED ALWAYS AS (
        current_price_piasters + COALESCE(shipping_piasters, 0)
    ) STORED,

    -- Matching metadata
    match_method          match_method,
    match_confidence      NUMERIC(3,2),                           -- 0.00–1.00

    -- Crawl scheduling
    crawl_priority        SMALLINT    NOT NULL DEFAULT 3,         -- 1 = hot (15m) … 4 = stale (24h)
    last_checked_at       TIMESTAMPTZ,
    last_changed_at       TIMESTAMPTZ,
    next_check_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    consecutive_failures  SMALLINT    NOT NULL DEFAULT 0,

    is_active             BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (store_id, store_sku)
);
CREATE INDEX idx_offers_product        ON offers(product_id) WHERE is_active;
CREATE INDEX idx_offers_next_check     ON offers(store_id, next_check_at) WHERE is_active;
CREATE INDEX idx_offers_discount       ON offers(store_discount_pct DESC) WHERE is_active AND stock <> 'out_of_stock';
CREATE INDEX idx_offers_unmatched      ON offers(store_id) WHERE product_id IS NULL;
CREATE INDEX idx_offers_title_trgm     ON offers USING gin (title_raw gin_trgm_ops);

ALTER TABLE products
    ADD CONSTRAINT fk_products_best_offer FOREIGN KEY (best_offer_id) REFERENCES offers(id) ON DELETE SET NULL;

-- Candidate matches waiting for admin review (confidence 0.60–0.85)
CREATE TABLE product_match_candidates (
    id           BIGSERIAL PRIMARY KEY,
    offer_id     BIGINT NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
    product_id   BIGINT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    confidence   NUMERIC(3,2) NOT NULL,
    method       match_method NOT NULL,
    reviewed_at  TIMESTAMPTZ,
    accepted     BOOLEAN,
    UNIQUE (offer_id, product_id)
);

-- ---------------------------------------------------------------------
-- 6. PRICE HISTORY — append-only, one row per observed CHANGE
--    Partitioned by month: this is the biggest table by far.
-- ---------------------------------------------------------------------
CREATE TABLE price_history (
    id               BIGSERIAL,
    offer_id         BIGINT      NOT NULL,                        -- no FK on partitioned hot path (perf)
    price_piasters   INTEGER     NOT NULL,
    list_price_piasters INTEGER,
    shipping_piasters INTEGER,
    stock            stock_status NOT NULL,
    recorded_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (id, recorded_at)
) PARTITION BY RANGE (recorded_at);

CREATE INDEX idx_price_history_offer_time ON price_history (offer_id, recorded_at DESC);

-- Example partitions (create ahead with pg_partman or a monthly job)
CREATE TABLE price_history_2026_12 PARTITION OF price_history
    FOR VALUES FROM ('2026-12-01') TO ('2027-01-01');
CREATE TABLE price_history_2027_01 PARTITION OF price_history
    FOR VALUES FROM ('2027-01-01') TO ('2027-02-01');
-- Safety net: rows outside the pre-created months land here instead of failing the insert
CREATE TABLE price_history_default PARTITION OF price_history DEFAULT;

-- Daily rollup for charts (keeps chart queries cheap; raw rows can be pruned after 1 year)
CREATE TABLE price_daily (
    offer_id      BIGINT  NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
    day           DATE    NOT NULL,
    min_piasters  INTEGER NOT NULL,
    max_piasters  INTEGER NOT NULL,
    close_piasters INTEGER NOT NULL,
    PRIMARY KEY (offer_id, day)
);

-- ---------------------------------------------------------------------
-- 7. DEALS — detected opportunities (feeds Hot Deals + Telegram)
-- ---------------------------------------------------------------------
CREATE TABLE deal_rules (
    id               SERIAL PRIMARY KEY,
    type             deal_type NOT NULL,
    category_id      INTEGER REFERENCES categories(id),           -- NULL = global
    min_discount_pct SMALLINT,
    min_drop_pct     SMALLINT,
    lookback_days    SMALLINT NOT NULL DEFAULT 30,
    min_price_piasters INTEGER NOT NULL DEFAULT 5000,              -- ignore items < 50 EGP
    auto_post_telegram BOOLEAN NOT NULL DEFAULT FALSE,
    min_score_to_post SMALLINT NOT NULL DEFAULT 70,
    is_active        BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE deals (
    id                       BIGSERIAL PRIMARY KEY,
    offer_id                 BIGINT    NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
    product_id               BIGINT    REFERENCES products(id) ON DELETE CASCADE,
    rule_id                  INTEGER   REFERENCES deal_rules(id),
    type                     deal_type NOT NULL,
    status                   deal_status NOT NULL DEFAULT 'active',

    price_piasters           INTEGER   NOT NULL,                  -- price at detection time
    previous_price_piasters  INTEGER   NOT NULL,                  -- last price before the drop
    reference_price_piasters INTEGER   NOT NULL,                  -- 30-day median (honest baseline)
    store_list_price_piasters INTEGER,                            -- what the store claims was the price
    savings_piasters         INTEGER   GENERATED ALWAYS AS (reference_price_piasters - price_piasters) STORED,
    real_discount_pct        SMALLINT  NOT NULL,                  -- vs reference price
    store_discount_pct       SMALLINT,                            -- vs store list price
    is_all_time_low          BOOLEAN   NOT NULL DEFAULT FALSE,
    is_price_error_suspected BOOLEAN   NOT NULL DEFAULT FALSE,
    score                    SMALLINT  NOT NULL,                  -- 0–100 ranking

    detected_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    confirmed_at             TIMESTAMPTZ,                         -- price errors need a 2nd read before posting
    expires_at               TIMESTAMPTZ,                         -- flash end / auto-expire
    ended_at                 TIMESTAMPTZ,                         -- set when price goes back up
    votes_up                 INTEGER NOT NULL DEFAULT 0,          -- community "hot" votes (future)
    votes_down               INTEGER NOT NULL DEFAULT 0
);
-- One ACTIVE deal per offer at a time
CREATE UNIQUE INDEX uq_deals_active_offer ON deals(offer_id) WHERE status = 'active';
CREATE INDEX idx_deals_hot      ON deals(score DESC, detected_at DESC) WHERE status = 'active';
CREATE INDEX idx_deals_type     ON deals(type, detected_at DESC) WHERE status = 'active';

-- ---------------------------------------------------------------------
-- 8. USERS & WATCHLISTS
-- ---------------------------------------------------------------------
CREATE TABLE users (
    id               BIGSERIAL PRIMARY KEY,
    email            CITEXT UNIQUE,
    phone            TEXT   UNIQUE,
    display_name     TEXT,
    locale           CHAR(2) NOT NULL DEFAULT 'ar',
    telegram_chat_id BIGINT UNIQUE,                               -- linked via /start <link_token>
    telegram_username TEXT,
    telegram_link_token TEXT UNIQUE,                              -- one-time deep-link token
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE watchlist_items (
    id                   BIGSERIAL PRIMARY KEY,
    user_id              BIGINT  NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    product_id           BIGINT  NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    target_price_piasters INTEGER,                                -- alert when best price <= target
    min_drop_pct         SMALLINT DEFAULT 10,                     -- or when price drops by X%
    store_ids            SMALLINT[],                              -- NULL = any store
    notify_back_in_stock BOOLEAN NOT NULL DEFAULT FALSE,
    last_notified_price_piasters INTEGER,                         -- prevents duplicate alerts
    last_notified_at     TIMESTAMPTZ,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, product_id)
);
CREATE INDEX idx_watchlist_product ON watchlist_items(product_id);

-- ---------------------------------------------------------------------
-- 9. TELEGRAM — channels + every message we send (outbox / audit log)
-- ---------------------------------------------------------------------
CREATE TABLE telegram_channels (
    id               SERIAL PRIMARY KEY,
    chat_id          BIGINT NOT NULL UNIQUE,                      -- e.g. -1001234567890
    title            TEXT   NOT NULL,                             -- 'Deal Hunter | صفقات مصر'
    locale           CHAR(2) NOT NULL DEFAULT 'ar',
    category_ids     INTEGER[],                                   -- NULL = all categories
    min_score        SMALLINT NOT NULL DEFAULT 70,
    min_discount_pct SMALLINT NOT NULL DEFAULT 40,
    max_posts_per_hour SMALLINT NOT NULL DEFAULT 12,              -- avoid spamming subscribers
    quiet_hours      INT4RANGE,                                   -- e.g. '[1,8)' = no posts 1–8 AM Cairo
    is_active        BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE telegram_alerts (
    id                 BIGSERIAL PRIMARY KEY,
    kind               alert_kind   NOT NULL,
    status             alert_status NOT NULL DEFAULT 'queued',
    channel_id         INTEGER REFERENCES telegram_channels(id) ON DELETE SET NULL,
    user_id            BIGINT  REFERENCES users(id) ON DELETE SET NULL,
    chat_id            BIGINT  NOT NULL,                          -- resolved destination
    deal_id            BIGINT  REFERENCES deals(id) ON DELETE SET NULL,
    offer_id           BIGINT  REFERENCES offers(id) ON DELETE SET NULL,
    watchlist_item_id  BIGINT  REFERENCES watchlist_items(id) ON DELETE SET NULL,
    payload            JSONB   NOT NULL,                          -- rendered caption, photo, buttons
    telegram_message_id BIGINT,                                   -- to edit later ("انتهى العرض ❌")
    needs_edit         BOOLEAN NOT NULL DEFAULT FALSE,            -- deal ended -> sender edits the post
    attempts           SMALLINT NOT NULL DEFAULT 0,
    error              TEXT,
    dedupe_key         TEXT    NOT NULL,                          -- e.g. 'channel:3:deal:991'
    scheduled_for      TIMESTAMPTZ NOT NULL DEFAULT now(),
    sent_at            TIMESTAMPTZ,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (dedupe_key)
);
CREATE INDEX idx_tg_alerts_queue ON telegram_alerts(scheduled_for) WHERE status = 'queued';
CREATE INDEX idx_tg_alerts_deal  ON telegram_alerts(deal_id);
CREATE INDEX idx_tg_alerts_edit  ON telegram_alerts(id) WHERE needs_edit;

-- ---------------------------------------------------------------------
-- 10. AFFILIATE CLICKS — /go/:offerId redirect log
-- ---------------------------------------------------------------------
CREATE TABLE click_events (
    id           BIGSERIAL PRIMARY KEY,
    offer_id     BIGINT  NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
    deal_id      BIGINT  REFERENCES deals(id) ON DELETE SET NULL,
    user_id      BIGINT  REFERENCES users(id) ON DELETE SET NULL,
    source       click_source NOT NULL,
    sub_id       TEXT,                                            -- passed to affiliate network
    price_piasters INTEGER,
    ip_hash      TEXT,                                            -- hashed, never raw IP
    user_agent   TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_clicks_offer_time ON click_events(offer_id, created_at DESC);

-- ---------------------------------------------------------------------
-- 11. CRAWL RUNS — health monitoring per store (circuit breaker input)
-- ---------------------------------------------------------------------
CREATE TABLE crawl_runs (
    id            BIGSERIAL PRIMARY KEY,
    store_id      SMALLINT NOT NULL REFERENCES stores(id),
    job_type      TEXT     NOT NULL,                              -- 'listing', 'offer', 'feed'
    started_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at   TIMESTAMPTZ,
    items_ok      INTEGER NOT NULL DEFAULT 0,
    items_failed  INTEGER NOT NULL DEFAULT 0,
    items_changed INTEGER NOT NULL DEFAULT 0,
    blocked       BOOLEAN NOT NULL DEFAULT FALSE,
    error_sample  TEXT
);
CREATE INDEX idx_crawl_runs_store_time ON crawl_runs(store_id, started_at DESC);

-- =====================================================================
-- SEED — stores & top-level categories
-- =====================================================================
INSERT INTO stores (code, name_ar, name_en, base_url, brand_color, source_type, affiliate_url_template) VALUES
 ('amazon', 'أمازون مصر', 'Amazon Egypt', 'https://www.amazon.eg',     '#FF9900', 'official_api',   'https://www.amazon.eg/dp/{sku}?tag={tag}'),
 ('jumia',  'جوميا',      'Jumia',        'https://www.jumia.com.eg',  '#F68B1E', 'affiliate_feed', NULL),
 ('noon',   'نون',        'Noon',         'https://www.noon.com/egypt-ar', '#FEEE00', 'scraper',    NULL);

INSERT INTO categories (slug, name_ar, name_en, icon, sort_order, hot_deal_threshold_pct) VALUES
 ('mobiles-electronics', 'موبايلات وإلكترونيات', 'Mobiles & Electronics', 'smartphone',    1, 25),
 ('fashion',             'أزياء وموضة',          'Fashion',               'shirt',         2, 50),
 ('home-appliances',     'أجهزة منزلية',         'Home Appliances',       'refrigerator',  3, 30),
 ('beauty-fragrance',    'عطور وتجميل',          'Beauty & Fragrance',    'sparkles',      4, 40),
 ('supermarket',         'سوبرماركت',            'Supermarket',           'shopping-basket',5, 20),
 ('computers-gaming',    'كمبيوتر وألعاب',       'Computers & Gaming',    'gamepad-2',     6, 25),
 ('baby-kids',           'الأم والطفل',          'Baby & Kids',           'baby',          7, 35),
 ('sports',              'رياضة ولياقة',         'Sports & Fitness',      'dumbbell',      8, 40);

-- =====================================================================
-- KEY QUERIES (reference)
-- =====================================================================
-- Hot deals feed:
--   SELECT d.*, o.store_id, p.title_ar, p.image_url
--   FROM deals d JOIN offers o ON o.id = d.offer_id JOIN products p ON p.id = d.product_id
--   WHERE d.status = 'active' ORDER BY d.score DESC, d.detected_at DESC LIMIT 24;
--
-- Price comparison for one product (cheapest total cost first):
--   SELECT s.code, o.current_price_piasters, o.shipping_piasters, o.total_cost_piasters, o.rating, o.stock
--   FROM offers o JOIN stores s ON s.id = o.store_id
--   WHERE o.product_id = $1 AND o.is_active ORDER BY o.total_cost_piasters;
--
-- 30-day median (reference price):
--   SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY price_piasters)
--   FROM price_history WHERE offer_id = $1 AND recorded_at > now() - interval '30 days';
