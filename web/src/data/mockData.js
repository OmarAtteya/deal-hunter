// Mock data shaped like the API response (see db/schema.sql: products + offers + deals).
// Prices are in EGP (the API will send piasters; the client divides by 100).

// Mirrors engine/src/stores.ts. Live mode only shows stores that have products.
export const STORES = {
  amazon:      { code: 'amazon',      name: { ar: 'أمازون', en: 'Amazon' },          bg: '#232F3E', fg: '#FF9900', delivery: { ar: 'خلال يومين', en: '2 days' } },
  jumia:       { code: 'jumia',       name: { ar: 'جوميا', en: 'Jumia' },            bg: '#F68B1E', fg: '#FFFFFF', delivery: { ar: '2–4 أيام', en: '2–4 days' } },
  noon:        { code: 'noon',        name: { ar: 'نون', en: 'Noon' },               bg: '#FEEE00', fg: '#1F2937', delivery: { ar: 'غداً', en: 'Tomorrow' } },
  btech:       { code: 'btech',       name: { ar: 'بي تك', en: 'B.TECH' },           bg: '#E30613', fg: '#FFFFFF', delivery: { ar: '1–3 أيام', en: '1–3 days' } },
  '2b':        { code: '2b',          name: { ar: 'تو بي', en: '2B' },               bg: '#0A3D91', fg: '#FFFFFF', delivery: { ar: '2–3 أيام', en: '2–3 days' } },
  carrefour:   { code: 'carrefour',   name: { ar: 'كارفور', en: 'Carrefour' },       bg: '#004E9F', fg: '#FFFFFF', delivery: { ar: 'نفس اليوم', en: 'Same day' } },
  adidas:      { code: 'adidas',      name: { ar: 'أديداس', en: 'adidas' },          bg: '#000000', fg: '#FFFFFF', delivery: { ar: '3–5 أيام', en: '3–5 days' } },
  defacto:     { code: 'defacto',     name: { ar: 'ديفاكتو', en: 'DeFacto' },        bg: '#1A1A1A', fg: '#FFFFFF', delivery: { ar: '3–5 أيام', en: '3–5 days' } },
  lcw:         { code: 'lcw',         name: { ar: 'إل سي وايكيكي', en: 'LC Waikiki' }, bg: '#1C3F94', fg: '#FFFFFF', delivery: { ar: '3–5 أيام', en: '3–5 days' } },
  raya:        { code: 'raya',        name: { ar: 'راية شوب', en: 'Raya Shop' },     bg: '#00A3E0', fg: '#FFFFFF', delivery: { ar: '2–4 أيام', en: '2–4 days' } },
  dream2000:   { code: 'dream2000',   name: { ar: 'دريم 2000', en: 'Dream 2000' },   bg: '#D71920', fg: '#FFFFFF', delivery: { ar: '2–4 أيام', en: '2–4 days' } },
  elaraby:     { code: 'elaraby',     name: { ar: 'العربي', en: 'El Araby' },        bg: '#003DA5', fg: '#FFFFFF', delivery: { ar: '2–5 أيام', en: '2–5 days' } },
  max:         { code: 'max',         name: { ar: 'ماكس', en: 'Max' },               bg: '#1D1D1B', fg: '#FFFFFF', delivery: { ar: '3–5 أيام', en: '3–5 days' } },
  centrepoint: { code: 'centrepoint', name: { ar: 'سنتربوينت', en: 'Centrepoint' },  bg: '#00A88F', fg: '#FFFFFF', delivery: { ar: '3–5 أيام', en: '3–5 days' } },
  spinneys:    { code: 'spinneys',    name: { ar: 'سبينيس', en: 'Spinneys' },        bg: '#00703C', fg: '#FFFFFF', delivery: { ar: 'نفس اليوم', en: 'Same day' } },
  seoudi:      { code: 'seoudi',      name: { ar: 'سعودي', en: 'Seoudi' },           bg: '#C8102E', fg: '#FFFFFF', delivery: { ar: 'نفس اليوم', en: 'Same day' } },
  sharaf:      { code: 'sharaf',      name: { ar: 'شرف دي جي', en: 'Sharaf DG' },    bg: '#E2001A', fg: '#FFFFFF', delivery: { ar: '2–4 أيام', en: '2–4 days' } },
  talabat:     { code: 'talabat',     name: { ar: 'طلبات مارت', en: 'talabat mart' }, bg: '#FF5A00', fg: '#FFFFFF', delivery: { ar: '30 دقيقة', en: '30 min' } },
  breadfast:   { code: 'breadfast',   name: { ar: 'بريدفاست', en: 'Breadfast' },     bg: '#E4003B', fg: '#FFFFFF', delivery: { ar: '60 دقيقة', en: '60 min' } },
};

export const storeInfo = (code) =>
  STORES[code] || { code, name: { ar: code, en: code }, bg: '#475569', fg: '#FFFFFF', delivery: { ar: '—', en: '—' } };


export const CATEGORIES = [
  { slug: 'all',          icon: 'LayoutGrid',    name: { ar: 'الكل', en: 'All' } },
  { slug: 'mobiles',      icon: 'Smartphone',    name: { ar: 'موبايلات وإلكترونيات', en: 'Mobiles & Electronics' } },
  { slug: 'computers',    icon: 'Gamepad2',      name: { ar: 'كمبيوتر وألعاب', en: 'Computers & Gaming' } },
  { slug: 'appliances',   icon: 'Refrigerator',  name: { ar: 'أجهزة منزلية', en: 'Home Appliances' } },
  { slug: 'fashion',      icon: 'Shirt',         name: { ar: 'أزياء وموضة', en: 'Fashion' } },
  { slug: 'beauty',       icon: 'Sparkles',      name: { ar: 'عطور وتجميل', en: 'Beauty & Fragrance' } },
  { slug: 'supermarket',  icon: 'ShoppingBasket',name: { ar: 'سوبرماركت', en: 'Supermarket' } },
  { slug: 'baby',         icon: 'Baby',          name: { ar: 'الأم والطفل', en: 'Baby & Kids' } },
  { slug: 'sports',       icon: 'Dumbbell',      name: { ar: 'رياضة', en: 'Sports' } },
];

const H = 3600 * 1000;
const now = Date.now();

// offer: [store, price, listPrice, shipping, rating, reviews, stock]
const o = (store, price, listPrice, shipping, rating, reviews, stock = 'in_stock') =>
  ({ store, price, listPrice, shipping, rating, reviews, stock });

export const PRODUCTS = [
  {
    id: 101, category: 'mobiles', icon: 'Smartphone', tint: ['#1e293b', '#475569'], brand: 'Samsung',
    title: { ar: 'سامسونج جالاكسي S25 Ultra - ذاكرة 256 جيجا، رام 12 جيجا، تيتانيوم أسود', en: 'Samsung Galaxy S25 Ultra 256GB, 12GB RAM, Titanium Black' },
    median30: 66999, lowestEver: 55999, sold: 1240,
    history: [69999, 68500, 67999, 66999, 66999, 64999, 62999, 56850],
    offers: [o('noon', 56850, 69999, 0, 4.7, 812), o('amazon', 57999, 69999, 0, 4.8, 1534), o('jumia', 58499, 71000, 60, 4.6, 402), o('btech', 57499, 69999, 0, 4.6, 233), o('2b', 57899, 69999, 0, 4.5, 118), o('raya', 58299, 69999, 0, 4.5, 96)],
  },
  {
    id: 102, category: 'mobiles', icon: 'Smartphone', tint: ['#78716c', '#d6d3d1'], brand: 'Apple',
    title: { ar: 'آبل آيفون 16 برو - 256 جيجا، تيتانيوم صحراوي', en: 'Apple iPhone 16 Pro 256GB, Desert Titanium' },
    median30: 78999, lowestEver: 72500, sold: 2210,
    history: [82999, 81999, 80500, 79999, 78999, 78999, 76999, 73999],
    offers: [o('noon', 73999, 84999, 0, 4.8, 1422), o('amazon', 74999, 84999, 0, 4.9, 2911), o('jumia', 76500, 84999, 0, 4.7, 388), o('btech', 74499, 84999, 0, 4.8, 512), o('dream2000', 75250, 84999, 0, 4.6, 74)],
  },
  {
    id: 103, category: 'mobiles', icon: 'Smartphone', tint: ['#4c1d95', '#a78bfa'], brand: 'Xiaomi',
    title: { ar: 'شاومي ريدمي نوت 14 برو - 256 جيجا، رام 8 جيجا، بنفسجي', en: 'Xiaomi Redmi Note 14 Pro 256GB, 8GB RAM, Lavender' },
    median30: 15499, lowestEver: 13799, sold: 5320,
    history: [16999, 16499, 15999, 15499, 15499, 14999, 14499, 13999],
    offers: [o('jumia', 13999, 17499, 45, 4.5, 2104), o('noon', 14299, 16999, 0, 4.4, 954), o('amazon', 14499, 16999, 0, 4.6, 1765), o('2b', 13899, 16999, 0, 4.5, 301), o('btech', 14199, 16999, 0, 4.5, 288)],
  },
  {
    id: 104, category: 'mobiles', icon: 'Headphones', tint: ['#e2e8f0', '#94a3b8'], brand: 'Apple',
    title: { ar: 'سماعة آبل إيربودز برو 2 مع علبة شحن USB-C', en: 'Apple AirPods Pro 2 with USB-C MagSafe Case' },
    median30: 13999, lowestEver: 10750, sold: 3890, flashEndsAt: now + 5 * H + 23 * 60 * 1000,
    history: [14999, 14499, 13999, 13999, 13999, 13499, 12999, 10750],
    offers: [o('noon', 10750, 14999, 0, 4.8, 2650), o('amazon', 10999, 14999, 0, 4.8, 6120), o('jumia', 11499, 15500, 0, 4.6, 730)],
  },
  {
    id: 105, category: 'mobiles', icon: 'Headphones', tint: ['#0f172a', '#334155'], brand: 'Sony',
    title: { ar: 'سماعة سوني WH-1000XM5 لاسلكية بخاصية عزل الضوضاء - أسود', en: 'Sony WH-1000XM5 Wireless Noise Cancelling Headphones, Black' },
    median30: 21999, lowestEver: 15999, sold: 940, flashEndsAt: now + 2 * H + 47 * 60 * 1000,
    history: [22999, 22999, 21999, 21999, 21999, 20999, 19999, 15999],
    offers: [o('amazon', 15999, 22999, 0, 4.7, 1890), o('noon', 17499, 22999, 0, 4.6, 610)],
  },
  {
    id: 106, category: 'mobiles', icon: 'BatteryCharging', tint: ['#0369a1', '#38bdf8'], brand: 'Anker',
    title: { ar: 'باور بانك أنكر 20000 مللي أمبير شحن سريع 22.5 وات', en: 'Anker PowerCore 20000mAh 22.5W Fast Charging Power Bank' },
    median30: 1999, lowestEver: 1299, sold: 7410,
    history: [2199, 2199, 1999, 1999, 1899, 1999, 1799, 1299],
    offers: [o('amazon', 1299, 2199, 0, 4.7, 9820), o('jumia', 1349, 2299, 35, 4.5, 3120), o('noon', 1399, 2199, 0, 4.6, 1544)],
  },
  {
    id: 107, category: 'mobiles', icon: 'Watch', tint: ['#14532d', '#4ade80'], brand: 'Huawei',
    title: { ar: 'ساعة هواوي ووتش فيت 3 الذكية - أخضر', en: 'Huawei Watch Fit 3 Smartwatch, Green' },
    median30: 6499, lowestEver: 4899, sold: 1980,
    history: [7499, 7299, 6999, 6499, 6499, 6299, 5999, 4999],
    offers: [o('jumia', 4999, 7499, 0, 4.6, 870), o('noon', 5199, 7499, 0, 4.5, 412), o('amazon', 5349, 7299, 0, 4.7, 1103)],
  },
  {
    id: 201, category: 'computers', icon: 'Gamepad2', tint: ['#1e3a8a', '#e2e8f0'], brand: 'Sony',
    title: { ar: 'جهاز بلايستيشن 5 سليم - إصدار القرص 1 تيرا', en: 'PlayStation 5 Slim Disc Edition 1TB' },
    median30: 34999, lowestEver: 29499, sold: 2650,
    history: [36000, 35999, 35500, 34999, 34999, 33999, 32999, 29999],
    offers: [o('amazon', 29999, 36000, 0, 4.9, 3410), o('noon', 30499, 36000, 0, 4.8, 1205), o('jumia', 31250, 37500, 0, 4.7, 540, 'low_stock'), o('carrefour', 30999, 36000, 0, 4.7, 210), o('sharaf', 31499, 35999, 0, 4.6, 65)],
  },
  {
    id: 202, category: 'computers', icon: 'Laptop', tint: ['#334155', '#94a3b8'], brand: 'Lenovo',
    title: { ar: 'لاب توب لينوفو آيديا باد سليم 3 - كور i5 الجيل 13، رام 16 جيجا، SSD 512', en: 'Lenovo IdeaPad Slim 3, Core i5-13420H, 16GB RAM, 512GB SSD' },
    median30: 31499, lowestEver: 27499, sold: 760,
    history: [32999, 32999, 31999, 31499, 31499, 30999, 29999, 27999],
    offers: [o('jumia', 27999, 33999, 0, 4.4, 318), o('amazon', 28799, 32999, 0, 4.5, 692), o('noon', 29150, 32999, 0, 4.4, 207), o('btech', 28499, 33999, 0, 4.5, 145), o('2b', 28299, 32999, 0, 4.4, 96)],
  },
  {
    id: 301, category: 'appliances', icon: 'AirVent', tint: ['#0e7490', '#a5f3fc'], brand: 'Tornado',
    title: { ar: 'تكييف تورنيدو سبليت 1.5 حصان بارد ساخن - ديجيتال', en: 'Tornado Split AC 1.5 HP Cool/Heat, Digital' },
    median30: 33999, lowestEver: 28499, sold: 1430,
    history: [35999, 35499, 34999, 33999, 33999, 32999, 31999, 28999],
    offers: [o('amazon', 28999, 35999, 0, 4.5, 905), o('jumia', 29499, 36999, 250, 4.3, 610), o('noon', 30200, 35999, 0, 4.4, 288), o('btech', 28750, 35999, 0, 4.5, 402), o('elaraby', 29999, 34999, 0, 4.4, 155), o('carrefour', 29299, 35999, 0, 4.4, 98)],
  },
  {
    id: 302, category: 'appliances', icon: 'Wind', tint: ['#111827', '#6b7280'], brand: 'Philips',
    title: { ar: 'قلاية هوائية فيليبس XL سعة 6.2 لتر بدون زيت', en: 'Philips Airfryer XL 6.2L, Rapid Air' },
    median30: 6999, lowestEver: 4199, sold: 4120, flashEndsAt: now + 9 * H + 12 * 60 * 1000,
    history: [7499, 7499, 7199, 6999, 6999, 6799, 6499, 4299],
    offers: [o('noon', 4299, 7499, 0, 4.7, 2210), o('amazon', 4399, 7499, 0, 4.8, 3870), o('jumia', 4650, 7799, 50, 4.6, 1120), o('carrefour', 4499, 7499, 0, 4.6, 410)],
  },
  {
    id: 303, category: 'appliances', icon: 'WashingMachine', tint: ['#475569', '#f1f5f9'], brand: 'Fresh',
    title: { ar: 'غسالة فريش أوتوماتيك فول 8 كيلو - فضي', en: 'Fresh Fully Automatic Washing Machine 8KG, Silver' },
    median30: 19999, lowestEver: 17999, sold: 690,
    history: [21499, 20999, 20499, 19999, 19999, 19499, 19499, 18499],
    offers: [o('jumia', 18499, 21999, 300, 4.3, 402), o('amazon', 18799, 21499, 0, 4.4, 515), o('btech', 18299, 21999, 0, 4.5, 330), o('elaraby', 18650, 21499, 0, 4.3, 120)],
  },
  {
    id: 304, category: 'appliances', icon: 'Zap', tint: ['#7c2d12', '#fdba74'], brand: 'Braun',
    title: { ar: 'ماكينة حلاقة براون سيريس 7 للرجال - مقاومة للماء', en: 'Braun Series 7 Wet & Dry Electric Shaver for Men' },
    median30: 7899, lowestEver: 2199, sold: 380, priceError: true, flashEndsAt: now + 1 * H + 8 * 60 * 1000,
    history: [8499, 8299, 7999, 7899, 7899, 7799, 7899, 2199],
    offers: [o('jumia', 2199, 8999, 45, 4.6, 214, 'low_stock'), o('amazon', 7699, 8499, 0, 4.7, 1340), o('noon', 7850, 8499, 0, 4.6, 380)],
  },
  {
    id: 401, category: 'fashion', icon: 'Footprints', tint: ['#111827', '#f9fafb'], brand: 'Adidas',
    title: { ar: 'حذاء جري أديداس ألترابوست لايت للرجال - أسود', en: 'Adidas Ultraboost Light Running Shoes, Men, Core Black' },
    median30: 8499, lowestEver: 4799, sold: 1150,
    history: [8999, 8999, 8499, 8499, 8499, 7999, 7499, 4799],
    offers: [o('noon', 4799, 8999, 0, 4.6, 488), o('amazon', 5299, 8999, 0, 4.7, 702), o('adidas', 4499, 8999, 0, 4.8, 960), o('centrepoint', 5099, 8999, 0, 4.6, 120)],
  },
  {
    id: 402, category: 'fashion', icon: 'Shirt', tint: ['#365314', '#bef264'], brand: 'DeFacto',
    title: { ar: 'جاكيت ديفاكتو رجالي شتوي مبطن بغطاء رأس - زيتي', en: 'DeFacto Men\'s Hooded Puffer Winter Jacket, Olive' },
    median30: 2299, lowestEver: 1199, sold: 3260,
    history: [2499, 2499, 2399, 2299, 2299, 2199, 1999, 1199],
    offers: [o('jumia', 1199, 2499, 35, 4.3, 980), o('noon', 1349, 2499, 0, 4.2, 211), o('defacto', 1099, 2499, 0, 4.5, 1830)],
  },
  {
    id: 403, category: 'fashion', icon: 'Shirt', tint: ['#1e3a8a', '#93c5fd'], brand: 'LC Waikiki',
    title: { ar: 'بنطلون جينز إل سي وايكيكي رجالي سليم فيت - أزرق', en: "LC Waikiki Men's Slim Fit Jeans, Blue" },
    median30: 1299, lowestEver: 699, sold: 4120, flashEndsAt: now + 3 * H + 40 * 60 * 1000,
    history: [1499, 1499, 1399, 1299, 1299, 1299, 1199, 699],
    offers: [o('lcw', 699, 1499, 0, 4.4, 1290), o('jumia', 849, 1499, 30, 4.2, 210)],
  },
  {
    id: 404, category: 'sports', icon: 'Dumbbell', tint: ['#0f172a', '#e11d48'], brand: 'adidas',
    title: { ar: 'تريننج أديداس Essentials رجالي - أسود', en: 'adidas Essentials Tracksuit, Men, Black' },
    median30: 4299, lowestEver: 2399, sold: 880,
    history: [4599, 4599, 4499, 4299, 4299, 4199, 3999, 2399],
    offers: [o('adidas', 2399, 4599, 0, 4.7, 540), o('max', 2699, 4599, 0, 4.4, 88), o('noon', 2799, 4599, 0, 4.5, 140)],
  },
  {
    id: 405, category: 'fashion', icon: 'Shirt', tint: ['#7c2d12', '#fed7aa'], brand: 'Max',
    title: { ar: 'هودي ماكس حريمي قطن بغطاء رأس - بيج', en: "Max Women's Cotton Hoodie, Beige" },
    median30: 899, lowestEver: 449, sold: 2050,
    history: [999, 999, 949, 899, 899, 899, 849, 449],
    offers: [o('max', 449, 999, 0, 4.3, 620), o('centrepoint', 499, 999, 0, 4.3, 140)],
  },
  {
    id: 501, category: 'beauty', icon: 'Sparkles', tint: ['#1e3a8a', '#93c5fd'], brand: 'Dior',
    title: { ar: 'عطر ديور سوفاج أو دو بارفان للرجال 100 مل', en: 'Dior Sauvage Eau de Parfum for Men 100ml' },
    median30: 9499, lowestEver: 6299, sold: 2870,
    history: [9900, 9900, 9699, 9499, 9499, 9299, 8999, 6499],
    offers: [o('amazon', 6499, 9900, 0, 4.8, 4120), o('noon', 6650, 9900, 0, 4.7, 1890), o('jumia', 6899, 10500, 0, 4.5, 650)],
  },
  {
    id: 502, category: 'beauty', icon: 'Droplet', tint: ['#9d174d', '#fbcfe8'], brand: "L'Oréal",
    title: { ar: 'سيروم لوريال ريفيتاليفت بحمض الهيالورونيك 1.5% - 30 مل', en: "L'Oréal Revitalift 1.5% Hyaluronic Acid Serum 30ml" },
    median30: 1050, lowestEver: 620, sold: 8120,
    history: [1150, 1150, 1099, 1050, 1050, 999, 949, 649],
    offers: [o('noon', 649, 1150, 0, 4.6, 3210), o('amazon', 679, 1150, 0, 4.7, 5880), o('jumia', 699, 1199, 25, 4.5, 1902)],
  },
  {
    id: 601, category: 'supermarket', icon: 'Milk', tint: ['#1d4ed8', '#dbeafe'], brand: 'Juhayna',
    title: { ar: 'لبن جهينة كامل الدسم - 6 عبوات × 1 لتر', en: 'Juhayna Full Cream Milk, 6 × 1L' },
    median30: 355, lowestEver: 299, sold: 15400,
    history: [360, 360, 355, 355, 355, 349, 339, 312],
    offers: [o('amazon', 312, 360, 0, 4.7, 6120), o('noon', 318, 360, 0, 4.6, 2840), o('jumia', 329, 365, 20, 4.4, 980), o('carrefour', 305, 360, 0, 4.6, 2210), o('spinneys', 339, 360, 0, 4.5, 410), o('seoudi', 335, 360, 0, 4.5, 380), o('breadfast', 325, 360, 0, 4.7, 1520), o('talabat', 330, 360, 0, 4.4, 640)],
  },
  {
    id: 602, category: 'supermarket', icon: 'Coffee', tint: ['#422006', '#d97706'], brand: 'Nescafé',
    title: { ar: 'نسكافيه جولد قهوة سريعة التحضير - 200 جرام', en: 'Nescafé Gold Instant Coffee, 200g' },
    median30: 749, lowestEver: 529, sold: 9870,
    history: [780, 780, 769, 749, 749, 729, 699, 549],
    offers: [o('noon', 549, 780, 0, 4.8, 4390), o('amazon', 565, 780, 0, 4.8, 7120), o('jumia', 589, 799, 20, 4.6, 1650), o('carrefour', 535, 780, 0, 4.7, 1760), o('seoudi', 559, 780, 0, 4.6, 520), o('breadfast', 549, 780, 0, 4.8, 980)],
  },
  {
    id: 701, category: 'baby', icon: 'Baby', tint: ['#0f766e', '#99f6e4'], brand: 'Pampers',
    title: { ar: 'حفاضات بامبرز بيبي دراي مقاس 4 (9-14 كجم) - 104 حفاضة', en: 'Pampers Baby-Dry Size 4 (9–14kg), 104 Diapers' },
    median30: 1099, lowestEver: 879, sold: 6210,
    history: [1199, 1149, 1099, 1099, 1099, 1049, 999, 899],
    offers: [o('amazon', 899, 1199, 0, 4.8, 8790), o('jumia', 919, 1199, 30, 4.6, 2340), o('noon', 935, 1199, 0, 4.7, 1980), o('carrefour', 879, 1199, 0, 4.7, 1450), o('spinneys', 949, 1199, 0, 4.6, 230)],
  },
];

// ---- Derived helpers (mirror what the API/Deal Detector computes server-side) ----
export function enrich(p) {
  const sorted = [...p.offers].sort((a, b) => a.price + (a.shipping || 0) - (b.price + (b.shipping || 0)));
  const best = sorted[0];
  const storeDiscount = best.listPrice > best.price ? Math.round(((best.listPrice - best.price) / best.listPrice) * 100) : 0;
  const realDiscount = p.median30 > best.price ? Math.round(((p.median30 - best.price) / p.median30) * 100) : 0;
  const isATL = best.price <= p.lowestEver;
  const reviews = p.offers.reduce((s, x) => s + (x.reviews || 0), 0);
  const rating = reviews
    ? Math.round((p.offers.reduce((s, x) => s + (x.rating || 0) * (x.reviews || 0), 0) / reviews) * 10) / 10
    : Math.max(0, ...p.offers.map((x) => x.rating || 0));
  const score = p.dealScore ?? Math.min(100, Math.round(realDiscount * 0.9 + (isATL ? 20 : 0) + rating * 3 + Math.min(10, p.sold / 800)));
  return { ...p, offersSorted: sorted, best, storeDiscount, realDiscount, isATL, rating, reviews, score, savings: Math.max(0, best.listPrice - best.price) };
}
