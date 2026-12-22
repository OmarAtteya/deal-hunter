# Deal Hunter — صياد العروض

مُجمّع عروض وتخفيضات للسوق المصري: 19 متجر أونلاين (أمازون، جوميا، نون، بي تك، 2B، كارفور، أديداس، ديفاكتو، LC Waikiki، راية، دريم 2000، العربي، ماكس، سنتربوينت، سبينيس، سعودي، شرف DG، طلبات مارت، بريدفاست). القائمة كاملة في `engine/src/stores.ts`.

| الملف | المحتوى |
|---|---|
| `docs/01-architecture.md` | البنية التقنية، رسم تدفق البيانات (Mermaid)، محرك الأفلييت، المطابقة، اكتشاف الصفقات، تجنب الحظر |
| `db/schema.sql` | مخطط PostgreSQL 16 الكامل (20 جدول + seed) — تم اختباره |
| `web/` | النموذج الأولي للواجهة: React 19 + Tailwind 4 + lucide-react + Mock Data |
| `engine/` | محرك اكتشاف الخصومات + بوت تيليجرام (Node.js + TypeScript + grammY). انظر `engine/README.md` |
| `docker-compose.yml` | Postgres + crawler + sender + bot |
| `DEPLOY-RAILWAY.md` | دليل التشغيل على Railway خطوة بخطوة |
| `Dockerfile`, `railway.json` | إعدادات البناء والتشغيل على Railway |

## تشغيل الواجهة
```bash
cd web
npm install
npm run dev      # http://localhost:5173
npm run build    # dist/index.html ملف واحد مستقل
```

## تجربة قاعدة البيانات
```bash
createdb dealhunter && psql dealhunter -f db/schema.sql
```
