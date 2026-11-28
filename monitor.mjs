import fs from 'fs';
import { chromium } from 'playwright';

const TG_TOKEN = (process.env.TG_TOKEN || '').trim();
const TG_CHAT_ID = (process.env.TG_CHAT_ID || '').trim();

// دالة إرسال العرض بصورة وتفاصيل بنفس ستايل قناة العروض
async function sendTelegramDeal(deal) {
  if (!TG_TOKEN || !TG_CHAT_ID) return;

  const oldPriceText = deal.oldPrice > deal.price ? ` (بدلاً من ${deal.oldPrice} جنيه)` : '';
  const discountBadge = deal.discount > 0 ? `🔥 خصم ${deal.discount}%` : '🔥 عرض مميز';
  
  const caption = `${discountBadge} من <b>${deal.store}</b>\n\n` +
                  `📦 <b>${deal.title}</b>\n` +
                  `💰 بـ <b>${deal.price} جنيه</b>${oldPriceText}\n\n` +
                  `🔗 رابط العرض:\n${deal.url}`;

  try {
    // لو المنتج ليه صورة، نبعتها كصورة مع الكابشن
    if (deal.image && deal.image.startsWith('http')) {
      const res = await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendPhoto`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: TG_CHAT_ID,
          photo: deal.image,
          caption: caption,
          parse_mode: 'HTML'
        })
      });
      if (res.ok) return true;
    }

    // لو الصورة فشلت أو مش موجودة، نبعت رسالة نصية عادية
    const textRes = await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: TG_CHAT_ID,
        text: caption,
        parse_mode: 'HTML'
      })
    });
    return textRes.ok;
  } catch (err) {
    console.error('Telegram error:', err.message);
    return false;
  }
}

async function scrapeJumia(context) {
  const page = await context.newPage();
  const deals = [];
  try {
    await page.goto('https://www.jumia.com.eg/flash-sales/', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('article.prd', { timeout: 10000 }).catch(() => {});
    const items = await page.$$eval('article.prd', cards => cards.slice(0, 15).map(card => {
      const title = card.querySelector('.name')?.innerText?.trim();
      const priceText = card.querySelector('.prc')?.innerText?.replace(/[^\d.]/g, '');
      const oldPriceText = card.querySelector('.old')?.innerText?.replace(/[^\d.]/g, '');
      const link = card.querySelector('a.core')?.getAttribute('href');
      const img = card.querySelector('img.img')?.getAttribute('data-src') || card.querySelector('img.img')?.getAttribute('src');
      const discountText = card.querySelector('.bdg._dsct')?.innerText?.replace(/[^\d]/g, '');
      return { title, priceText, oldPriceText, link, img, discountText };
    }));

    for (const item of items) {
      const price = parseFloat(item.priceText);
      const oldPrice = parseFloat(item.oldPriceText) || price;
      const discount = parseInt(item.discountText) || (oldPrice > price ? Math.round(((oldPrice - price) / oldPrice) * 100) : 0);
      if (item.title && price > 0 && item.link) {
        deals.push({
          id: 'jumia-' + Buffer.from(item.link).toString('base64').slice(0, 12),
          title: item.title,
          name: item.title,
          price,
          currentPrice: price,
          oldPrice,
          originalPrice: oldPrice,
          discount,
          store: 'جوميا (Jumia)',
          url: item.link.startsWith('http') ? item.link : `https://www.jumia.com.eg${item.link}`,
          image: item.img || '',
          updatedAt: new Date().toISOString()
        });
      }
    }
  } catch (e) {
    console.error('Jumia error:', e.message);
  } finally {
    await page.close().catch(() => {});
  }
  return deals;
}

async function scrapeAmazon(context) {
  const page = await context.newPage();
  const deals = [];
  try {
    await page.goto('https://www.amazon.eg/deals', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(4000);
    const items = await page.$$eval('[data-testid="grid-deals-container"] > div, [data-deal-id]', cards => cards.slice(0, 15).map(card => {
      const linkEl = card.querySelector('a[href*="/dp/"], a[href*="/deal/"]');
      const title = card.querySelector('[class*="Title"], span.a-truncate-full')?.innerText?.trim() || linkEl?.innerText?.trim();
      const img = card.querySelector('img')?.getAttribute('src');
      const badge = card.querySelector('[class*="Badge"], span[style*="background"]')?.innerText?.replace(/[^\d]/g, '');
      const priceWhole = card.querySelector('.a-price-whole')?.innerText?.replace(/[^\d]/g, '');
      return { title, link: linkEl?.getAttribute('href'), img, badge, priceWhole };
    }));

    for (const item of items) {
      const price = parseFloat(item.priceWhole) || 0;
      const discount = parseInt(item.badge) || 15;
      if (item.title && item.link && item.title.length > 5) {
        deals.push({
          id: 'amazon-' + Buffer.from(item.link).toString('base64').slice(0, 12),
          title: item.title,
          name: item.title,
          price: price || 100,
          currentPrice: price || 100,
          oldPrice: price ? Math.round(price / (1 - discount / 100)) : 120,
          originalPrice: price ? Math.round(price / (1 - discount / 100)) : 120,
          discount,
          store: 'أمازون مصر (Amazon)',
          url: item.link.startsWith('http') ? item.link : `https://www.amazon.eg${item.link}`,
          image: item.img || '',
          updatedAt: new Date().toISOString()
        });
      }
    }
  } catch (e) {
    console.error('Amazon error:', e.message);
  } finally {
    await page.close().catch(() => {});
  }
  return deals;
}

async function scrapeBTech(context) {
  const page = await context.newPage();
  const deals = [];
  try {
    await page.goto('https://btech.com/ar/offers.html', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('.product-item-info', { timeout: 10000 }).catch(() => {});
    const items = await page.$$eval('.product-item-info', cards => cards.slice(0, 15).map(card => {
      const title = card.querySelector('.product-item-link')?.innerText?.trim();
      const link = card.querySelector('.product-item-link')?.getAttribute('href');
      const priceText = card.querySelector('[data-price-type="finalPrice"] .price')?.innerText?.replace(/[^\d.]/g, '');
      const oldPriceText = card.querySelector('[data-price-type="oldPrice"] .price')?.innerText?.replace(/[^\d.]/g, '');
      const img = card.querySelector('img.product-image-photo')?.getAttribute('src');
      return { title, link, priceText, oldPriceText, img };
    }));

    for (const item of items) {
      const price = parseFloat(item.priceText);
      const oldPrice = parseFloat(item.oldPriceText) || price;
      const discount = oldPrice > price ? Math.round(((oldPrice - price) / oldPrice) * 100) : 0;
      if (item.title && price > 0 && item.link) {
        deals.push({
          id: 'btech-' + Buffer.from(item.link).toString('base64').slice(0, 12),
          title: item.title,
          name: item.title,
          price,
          currentPrice: price,
          oldPrice,
          originalPrice: oldPrice,
          discount,
          store: 'بي تك (B.TECH)',
          url: item.link,
          image: item.img || '',
          updatedAt: new Date().toISOString()
        });
      }
    }
  } catch (e) {
    console.error('B.TECH error:', e.message);
  } finally {
    await page.close().catch(() => {});
  }
  return deals;
}

async function run() {
  // قراءة العروض القديمة عشان منبعتش نفس العرض مرتين على تليجرام
  let oldIds = new Set();
  try {
    if (fs.existsSync('deals.json')) {
      const existing = JSON.parse(fs.readFileSync('deals.json', 'utf-8'));
      existing.forEach(d => oldIds.add(d.id));
    }
  } catch (e) {}

  const browser = await chromium.launch({ headless: true, args: ['--disable-http2', '--no-sandbox'] });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    viewport: { width: 1280, height: 800 }
  });

  const [jumiaDeals, amazonDeals, btechDeals] = await Promise.all([
    scrapeJumia(context),
    scrapeAmazon(context),
    scrapeBTech(context)
  ]);

  await browser.close();

  const allDeals = [...jumiaDeals, ...amazonDeals, ...btechDeals]
    .sort((a, b) => b.discount - a.discount);

  console.log(`Total deals scraped: ${allDeals.length}`);

  if (allDeals.length > 0) {
    // حفظ كل العروض في ملف الموقع
    fs.writeFileSync('deals.json', JSON.stringify(allDeals, null, 2), 'utf-8');

    // فلترة العروض الجديدة فقط (أو أول 5 عروض لو الملف كان فاضي)
    const newDeals = allDeals.filter(d => !oldIds.has(d.id)).slice(0, 5);

    for (const deal of newDeals) {
      await sendTelegramDeal(deal);
      // انتظار ثانية بين كل رسالة والتانية عشان تليجرام ميعملش حظر
      await new Promise(r => setTimeout(r, 1500));
    }
  }
}

run().catch(console.error);
