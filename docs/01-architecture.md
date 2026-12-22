# Deal Hunter — البنية التقنية (Tech Stack & Architecture)

> مُجمّع عروض وتخفيضات للسوق المصري: Amazon.eg · Jumia · Noon
> الإصدار 0.1 — ديسمبر 2026

---

## 1. المبادئ التي بُني عليها القرار

| المبدأ | ماذا يعني عملياً |
|---|---|
| **لغة واحدة لكل الطبقات** | TypeScript في الواجهة، الـ API، الـ Workers، والبوت. فريق صغير = أقل تبديل سياق، وأنواع (Types) مشتركة بين الكل. |
| **فصل القراءة عن الكتابة** | المستخدم يقرأ من Postgres + Cache + محرك بحث. الـ Workers هم فقط من يكتبون الأسعار. ضغط الـ Scraping لا يؤثر على سرعة الموقع. |
| **كل متجر = Adapter** | واجهة موحدة `StoreAdapter` لكل مصدر بيانات (API رسمي / Affiliate Feed / Scraper). إضافة متجر رابع (B.TECH، 2B، Carrefour) = ملف واحد جديد. |
| **السعر حدث (Event) وليس حقلاً** | كل تغيير سعر يُسجل في `price_history`. منه نستخرج: أقل سعر تاريخي، الصفقات، أخطاء التسعير، وتنبيهات تيليجرام. |
| **Mobile-first من اليوم الأول** | PWA الآن، و Expo (React Native) لاحقاً يعيد استخدام نفس الـ API ومنطق الـ Types. |

---

## 2. حزمة التقنيات المقترحة

### الواجهة الأمامية (Frontend)
| الطبقة | الاختيار | السبب |
|---|---|---|
| Framework | **Next.js 15 (App Router) + React 19** | SSR/ISR مهم جداً للـ SEO (صفحات المنتجات والأقسام هي مصدر الزيارات المجانية الأول لمواقع العروض). |
| التصميم | **Tailwind CSS 4** + خصائص `rtl:` / `ltr:` المنطقية (`ps-*`, `me-*`) | دعم RTL أصلي بدون CSS مكرر. |
| الأيقونات | **lucide-react** | خفيفة وقابلة للـ tree-shaking. |
| الترجمة | **next-intl** (`/ar` افتراضي، `/en`) | Routing حسب اللغة + `dir="rtl"` تلقائياً. |
| حالة الخادم | **TanStack Query** | Cache وتحديث تلقائي لقوائم الصفقات. |
| الخطوط | **Cairo / IBM Plex Sans Arabic** | قراءة ممتازة للأرقام العربية واللاتينية. |
| الموبايل | **PWA** (next-pwa / Serwist) ← لاحقاً **Expo (React Native)** | PWA تعطي Add-to-Home-Screen و Web Push فوراً؛ Expo عند الحاجة للمتاجر. |

### الخلفية (Backend)
| الطبقة | الاختيار | السبب |
|---|---|---|
| API | **NestJS** (أو Fastify خفيف) — REST + OpenAPI | هيكلة واضحة (Modules) وتوليد Client تلقائي للويب والموبايل. |
| ORM | **Prisma** أو **Drizzle** | Migrations وأنواع TypeScript مولدة من الـ Schema. |
| قاعدة البيانات | **PostgreSQL 16** (Neon / Supabase / RDS) | علاقات قوية، `pg_trgm` لمطابقة الأسماء، Partitioning لجدول الأسعار. |
| Cache & Queues | **Redis** (Upstash أو مُدار) + **BullMQ** | جدولة المهام، Rate limiting لكل متجر، إعادة المحاولة، Cache للصفحات الساخنة. |
| البحث | **Meilisearch** (أو Typesense) | بحث فوري يتحمل الأخطاء الإملائية بالعربي ("ايفون" = "آيفون")، وفلترة Facets. |
| الصور | **Cloudflare R2 + Image Resizing** | لا نعتمد على روابط صور المتاجر مباشرة (قد تتغير/تُحظر). |

### محرك جمع البيانات (Ingestion Workers)
| الطبقة | الاختيار | السبب |
|---|---|---|
| مصدر 1 (الأفضل) | **APIs رسمية / Affiliate Feeds** — Amazon Creators API (البديل الحالي لـ PA-API)، Jumia Affiliate/KOL، Noon عبر شبكات أفلييت | قانوني، مستقر، ولا يُحظر. **أولوية دائماً.** |
| مصدر 2 (احتياطي) | **Crawlee + Playwright** (للصفحات الديناميكية) و `got-scraping` / Cheerio (للـ HTML الثابت) | Crawlee يدير Session pools، تدوير البصمات (Fingerprints)، وإعادة المحاولة. |
| Proxies | Residential proxies مصرية (عند الضرورة فقط) | تقليل الحظر + أسعار حسب المنطقة. |
| الجدولة | **BullMQ Repeatable Jobs** (بديل Cron منظم) | تردد ذكي: منتجات ساخنة كل 15 دقيقة، عادية كل 6 ساعات، راكدة يومياً. |
| المطابقة | Matching Engine (انظر §5) | ربط نفس المنتج عبر المتاجر الثلاثة. |

### بوت تيليجرام
| الطبقة | الاختيار | السبب |
|---|---|---|
| مكتبة | **grammY** (TypeScript) | حديثة، Webhooks، Rate-limit plugin جاهز (حد تيليجرام ~20 رسالة/دقيقة للقناة الواحدة). |
| الإرسال | Queue مستقلة `telegram-outbox` في BullMQ | لا نفقد رسالة، ولا نتجاوز حدود تيليجرام. |

### البنية التحتية
- **Monorepo:** Turborepo + pnpm — `apps/web`, `apps/api`, `apps/workers`, `apps/bot`, `packages/db`, `packages/shared`.
- **النشر:** الويب على Vercel (أو Cloudflare)، الـ API والـ Workers والبوت على Fly.io / Railway / VPS بـ Docker.
- **المراقبة:** Sentry (أخطاء) + Grafana/Prometheus أو Better Stack (معدل نجاح الـ Scrapers لكل متجر).
- **CI/CD:** GitHub Actions.

---

## 3. رسم تدفق البيانات (Data Flow)

```mermaid
flowchart LR
    subgraph Sources["مصادر البيانات"]
        AMZ["Amazon.eg<br/>Creators API"]
        JUM["Jumia<br/>Affiliate Feed / Scraper"]
        NOON["Noon<br/>Affiliate Network / Scraper"]
    end

    subgraph Ingestion["محرك الجمع (Workers)"]
        SCH["Scheduler<br/>BullMQ Repeatable"]
        Q1[["Queue: fetch:{store}"]]
        AD["Store Adapters<br/>Rate-limit + Proxy pool"]
        NORM["Normalizer<br/>تنظيف السعر/العملة/الاسم"]
        MATCH["Matching Engine<br/>EAN · Model · Fuzzy"]
    end

    subgraph Core["البيانات"]
        PG[("PostgreSQL<br/>products · offers · price_history")]
        RD[("Redis<br/>Cache + Queues")]
        MS[("Meilisearch")]
    end

    subgraph Detect["اكتشاف الصفقات"]
        DD["Deal Detector<br/>Drop % · ATL · Price Error"]
        AL["Alert Matcher<br/>Watchlists"]
        TQ[["Queue: telegram-outbox"]]
        BOT["Telegram Bot<br/>grammY"]
    end

    subgraph Clients["المستخدمون"]
        WEB["Next.js Web / PWA"]
        APP["Expo App (لاحقاً)"]
        TG["قناة + محادثات تيليجرام"]
    end

    API["API (NestJS)<br/>+ /go/:offerId Redirect"]

    AMZ & JUM & NOON --> AD
    SCH --> Q1 --> AD --> NORM --> MATCH --> PG
    PG -- "price_changed event" --> DD
    DD --> PG
    DD --> AL --> TQ --> BOT --> TG
    PG -- "sync" --> MS
    WEB & APP --> API
    API --> RD
    API --> PG
    API --> MS
    TG -- "زر الشراء" --> API
    API -- "302 + Affiliate Tag" --> Sources
```

**دورة حياة السعر في 6 خطوات:**
1. الـ Scheduler يضع مهمة `fetch:jumia {offerId}` في الطابور حسب أولوية المنتج.
2. الـ Adapter يجلب البيانات (API أولاً، Scraper احتياطياً) مع احترام Rate-limit المتجر.
3. الـ Normalizer يحول `"EGP 12,499.00"` إلى `1249900` (قروش، Integer) ويوحّد الاسم.
4. لو السعر تغيّر: يُسجَّل صف جديد في `price_history` ويُحدَّث `offers.current_price` ويُطلق حدث `price_changed`.
5. الـ Deal Detector يقيّم الحدث: هل الخصم ≥ 40%؟ هل هو أقل سعر تاريخي (ATL)؟ هل هو خطأ تسعير محتمل؟ → يُنشئ/يُحدّث صف في `deals`.
6. الـ Alert Matcher يبحث عن مستخدمين يراقبون المنتج + يقرر النشر في القناة → رسائل في `telegram-outbox` → البوت يرسل.

---

## 4. محرك الأفلييت والتحويل (Affiliate Redirect)

لا نضع رابط المتجر مباشرة في الواجهة. كل زر "اشترِ الآن" يشير إلى:

```
https://dealhunter.eg/go/{offerId}?src=web|tg_channel|tg_alert&deal={dealId}
```

السيرفر:
1. يسجل النقرة في `click_events` (للتحليلات وحساب العمولة المتوقعة).
2. يبني الرابط النهائي من قالب المتجر `stores.affiliate_url_template`:
   - Amazon: `https://www.amazon.eg/dp/{ASIN}?tag={AMAZON_TAG}`
   - Jumia / Noon: حسب صيغة برنامج الأفلييت أو الشبكة (deep-link + sub_id).
3. يعيد `302 Redirect`.

**الفائدة:** تغيير الـ Tag أو الشبكة لاحقاً = تعديل صف واحد في قاعدة البيانات، بدون تعديل روابط قديمة منشورة في تيليجرام.

---

## 5. مطابقة نفس المنتج عبر المتاجر (Product Matching)

هذا قلب ميزة "المقارنة الذكية"، ويتم بطبقات من الأدق للأقل دقة:

1. **معرّف عالمي:** EAN/GTIN/UPC لو متوفر → تطابق مؤكد.
2. **العلامة + رقم الموديل:** استخراج بـ Regex (مثل `SM-S928B`, `A3090`) + `brand` → تطابق قوي.
3. **تشابه الاسم:** `pg_trgm similarity()` على الاسم المُنظَّف (إزالة الألوان، "شحن مجاني"، الكلمات التسويقية) + نفس الفئة + فرق سعر معقول (±35%) → تطابق مقترح.
4. **مراجعة يدوية:** التطابقات بثقة 0.6–0.85 تذهب للوحة Admin للتأكيد.

النتيجة: جدول `products` (المنتج الموحد/الكانوني) ↔ عدة صفوف في `offers` (عرض لكل متجر).

---

## 6. منطق اكتشاف الصفقات (Deal Detection)

| النوع | الشرط (قابل للضبط من `deal_rules`) |
|---|---|
| `big_discount` | خصم ≥ 40% عن السعر المرجعي |
| `price_drop` | انخفاض ≥ 15% عن آخر سعر خلال 24 ساعة |
| `all_time_low` | السعر الحالي < أقل سعر مسجل خلال 90 يوماً |
| `price_error` | انخفاض ≥ 70% مفاجئ، أو السعر أقل من 30% من الوسيط (Median) لآخر 30 يوماً |
| `flash` | عرض له وقت انتهاء معلن من المتجر |

**مهم: السعر المرجعي ليس "السعر قبل الخصم" الذي يكتبه المتجر** (كثيراً ما يكون مُضخّماً). نستخدم **وسيط السعر لآخر 30 يوماً** من `price_history`، ونعرض "خصم المتجر" و"الخصم الحقيقي" كقيمتين منفصلتين. هذه ميزة ثقة تميّزنا عن المنافسين.

**Deal Score (0–100)** لترتيب الصفقات الساخنة:
`score = 0.45·الخصم الحقيقي + 0.20·ATL + 0.15·التقييم + 0.10·شعبية المنتج + 0.10·حداثة الصفقة`

---

## 7. تجنب الحظر وضمان سرعة التحديث

- **API أولاً:** أي بيانات متاحة رسمياً لا تُجلب بالـ Scraping.
- **Rate limit لكل متجر** عبر BullMQ limiter (مثلاً 1 طلب/ثانية/بروكسي) + Jitter عشوائي.
- **تحديث متدرج حسب الأولوية:** `crawl_priority` على مستوى العرض (ساخن / في قوائم مراقبة / عادي / راكد).
- **Conditional requests و Caching** (ETag / Last-Modified) حيث متاح.
- **صفحات القوائم قبل صفحات المنتجات:** صفحة قسم واحدة تعطي أسعار 40–60 منتجاً بطلب واحد.
- **Circuit breaker:** لو نسبة فشل متجر > 30% خلال 10 دقائق، يتوقف تلقائياً ويرسل تنبيهاً للأدمن.
- **مراقبة جودة البيانات:** رفض أي سعر = 0 أو تغيّر > 95% بدون تأكيد بقراءة ثانية.
- **قانونياً:** احترم `robots.txt` وشروط الاستخدام لكل متجر، واعرض الأسعار مع "آخر تحديث منذ X دقيقة" وإخلاء مسؤولية.

---

## 8. هيكل المستودع المقترح

```
deal-hunter/
├── apps/
│   ├── web/          # Next.js 15 — الموقع + PWA
│   ├── api/          # NestJS — REST API + /go redirect
│   ├── workers/      # BullMQ — fetch, normalize, match, detect
│   └── bot/          # grammY — قناة + تنبيهات شخصية
├── packages/
│   ├── db/           # Prisma schema + migrations
│   ├── shared/       # Types, formatters (EGP), deal rules
│   └── adapters/     # amazon-eg, jumia-eg, noon-eg
├── infra/            # docker-compose (postgres, redis, meilisearch)
└── turbo.json
```

## 9. خارطة طريق مختصرة

| المرحلة | المدة التقديرية | المخرجات |
|---|---|---|
| MVP | 4–6 أسابيع | Adapter لمتجر واحد (Amazon API) + Postgres + الواجهة + قناة تيليجرام |
| V1 | +4 أسابيع | Jumia و Noon، المطابقة، صفحات المقارنة، حسابات المستخدمين وقوائم المراقبة |
| V2 | +6 أسابيع | تطبيق Expo، Web Push، رسوم بيانية لتاريخ السعر، لوحة Admin متكاملة |
