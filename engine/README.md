# Deal Hunter Engine: محرك الخصومات وبوت تيليجرام

Node.js 22 + TypeScript. ثلاث عمليات مستقلة تشتغل على نفس قاعدة البيانات:

| العملية | الأمر | الوظيفة |
|---|---|---|
| **crawler** | `npm run crawler` | يختار العروض المستحقة للتحديث (`next_check_at`)، يجلبها من الـ Adapter، يسجل تغيّر السعر، ويشغّل محرك اكتشاف الصفقات |
| **sender** | `npm run sender` | يرسل الرسائل المنتظرة في `telegram_alerts` للقناة والمستخدمين، ويعدّل بوست الصفقة لما تنتهي |
| **bot** | `npm run bot` | البوت التفاعلي: `/start` `/watch` `/list` `/deals` |

## مسار الصفقة
```
Adapter ─▶ ingestSnapshot() ─▶ price_history ─▶ detectDeal() ─▶ deals
                                                     │
                       telegram_alerts (outbox) ◀────┘  (في نفس الـ transaction)
                                │
                           sender ─▶ قناة تيليجرام / رسالة خاصة
```

## أهم القرارات
- **اكتشاف الصفقة دالة نقية** (`src/engine/detector.ts`) بدون قاعدة بيانات، علشان تتختبر وتتظبط بسهولة.
- **الخصم الحقيقي** بيتحسب مقارنةً بوسيط سعر آخر 30 يوم. شارة "-60%" من المتجر لوحدها مش كفاية.
- **خطأ التسعير بيستنى قراءة تانية** بعد دقيقتين قبل ما يتنشر، علشان ما ننشرش خطأ في الـ Scraping.
- **Outbox في Postgres** مع `FOR UPDATE SKIP LOCKED`: مفيش رسالة بتضيع، ومفيش صفقة بتتنشر مرتين (`dedupe_key`)، وتقدر تشغّل أكتر من sender. ومفيش داعي لـ Redis في الـ MVP.
- **قواعد القناة**: حد أدنى للـ Score والخصم، حد أقصى للبوستات في الساعة، ساعات هدوء بتوقيت القاهرة، وأخطاء التسعير بتعدّي كل القيود دي.
- **الروابط دايماً بتمر على `/go/:offerId`** وده بيسمح بتغيير كود الأفلييت من غير ما البوستات القديمة تبوظ.
- **Amazon عن طريق Creators API الرسمي فقط**. الـ Scraping بيخالف اتفاقية Associates.

## التشغيل
```bash
cp .env.example .env        # حط التوكن ورقم القناة
npm install
npm test                    # 12 اختبار للمحرك والتنسيق
npm run typecheck

# تجربة كاملة على Postgres بدون تيليجرام (الرسائل بتتطبع في الـ console)
createdb dealhunter_demo
DATABASE_URL=postgres://localhost/dealhunter_demo npm run demo
```
أو كل حاجة بـ Docker من فولدر المشروع الرئيسي: `docker compose up -d`.

## قبل الإطلاق
1. اعمل بوت من @BotFather وضيفه **Admin** في القناة بصلاحية النشر والتعديل.
2. Amazon: سجّل في Amazon Associates لـ amazon.eg واطلب صلاحية Creators API، وبعدها كمّل `src/adapters/amazon.ts`.
3. Jumia و Noon: الأفضل Feed من برنامج الأفلييت. الـ Selectors الموجودة في `jumia.ts` و `noon.ts` لازم تتراجع على الموقع الحقيقي لأنها بتتغير.
4. اضبط `deal_rules` و `categories.hot_deal_threshold_pct` حسب السوق.
