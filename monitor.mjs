import fs from 'fs';
import { chromium } from 'playwright';

const TG_TOKEN = (process.env.TG_TOKEN || '').trim();
const TG_CHAT_ID = (process.env.TG_CHAT_ID || '').trim();
const SITE_URL = 'https://deal-hunter-murex.vercel.app';

// إرسال سكرين شوت حقيقية لصفحة المنتج على تليجرام بنفس ستايل "عروض مطرقعة"
async function sendTelegramScreenshot(page, deal) {
  if (!TG_TOKEN || !TG_CHAT_ID) {
    console.log('Missing TG_TOKEN or TG_CHAT_ID');
    return false;
  }

  try {
    // فتح صفحة المنتج وأخذ سكرين شوت نظيفة للجزء العلوي (السعر + الصورة + الخصم)
    await page.goto(deal.url, { waitUntil: 'domcontentloaded', timeout: 25000 });
    await page.waitForTimeout(2500);

    // إخفاء أي نوافذ منبثقة للكوكيز إن وجدت
    await page.evaluate(() => {
      const popups = document.querySelectorAll('#sp-cc, [class*="cookie"], [id*="cookie"]');
      popups.forEach(el => el.remove());
    });

    const screenshotBuffer = await page.screenshot({ type: 'jpeg', quality: 85 });

    const discountLine = deal.discount > 0 ? ` (خصم ${deal.discount}%)` : '';
    const caption = `عرض على ${deal.title}\n` +
                    `بـ ${deal.newPrice} جنيه${discountLine}\n\n` +
                    `${deal.url}\n\n` +
                    `متاح في ${deal.storeName}\n\n` +
                    `🔥 تابع باقي العروض والبحث المباشر من هنا:\n` +
                    `${SITE_URL}`;

    const formData = new FormData();
    formData.append('chat_id', TG_CHAT_ID);
    formData.append('photo', new Blob([screenshotBuffer], { type: 'image/jpeg' }), 'deal.jpg');
    formData.append('caption', caption);

    const res = await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendPhoto`, {
      method: 'POST',
      body: formData
    });

    const result = await res.json();
    if (!result.ok) {
      console.error('Telegram API error:', result.description);
      return false;
    }
    console.log('Sent screenshot for:', deal.title);
    return true;
  } catch (err) {
    console.error('Screenshot/Telegram error:', err.message);
    return false;
  }
}

async function scrapeJumia(context) {
  const page = await context.newPage();
  const list = [];
  try {
    await page.goto('https://www.jumia.com.eg/flash-sales/', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('article.prd', { timeout: 10000 }).catch(() => {});
    const items = await page.$$eval('article.prd', cards => cards.slice(0, 10).map(card => ({
      title: card.querySelector('.name')?.innerText?.trim(),
      price: card.querySelector('.prc')?.innerText?.replace(/[^\d.]/g, ''),
      oldPrice: card.querySelector('.old')?.innerText?.replace(/[^\d.]/g, ''),
      link: card.querySelector('a.core')?.getAttribute('href'),
      img: card.querySelector('img.img')?.getAttribute('data-src') || card.querySelector('img.img')?.getAttribute('src'),
      disc: card.querySelector('.bdg._dsct')?.innerText?.replace(/[^\d]/g, '')
    })));
    for (const it of items) {
      const newPrice = parseFloat(it.price);
      const oldPrice = parseFloat(it.oldPrice) || newPrice;
      const discount = parseInt(it.disc) || (oldPrice > newPrice ? Math.round(((oldPrice - newPrice) / oldPrice) * 100) : 0);
      if (it.title && newPrice > 0 && it.link) {
        list.push({
          id: 'jumia-' + Buffer.from(it.link).toString('base64').slice(0, 14),
          title: it.title,
          storeId: 'jumia',
          storeName: 'جوميا مصر',
          newPrice,
          oldPrice,
          discount,
          url: it.link.startsWith('http') ? it.link : `https://www.jumia.com.eg${it.link}`,
          image: it.img || '',
          timestamp: Date.now()
        });
      }
    }
  } catch (e) {} finally { await page.close().catch(() => {}); }
  return list;
}

async function scrapeBTech(context) {
  const page = await context.newPage();
  const list = [];
  try {
    await page.goto('https://btech.com/ar/offers.html', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('.product-item-info', { timeout: 10000 }).catch(() => {});
    const items = await page.$$eval('.product-item-info', cards => cards.slice(0, 10).map(card => ({
      title: card.querySelector('.product-item-link')?.innerText?.trim(),
      link: card.querySelector('.product-item-link')?.getAttribute('href'),
      price: card.querySelector('[data-price-type="finalPrice"] .price')?.innerText?.replace(/[^\d.]/g, ''),
      oldPrice: card.querySelector('[data-price-type="oldPrice"] .price')?.innerText?.replace(/[^\d.]/g, ''),
      img: card.querySelector('img.product-image-photo')?.getAttribute('src')
    })));
    for (const it of items) {
      const newPrice = parseFloat(it.price);
      const oldPrice = parseFloat(it.oldPrice) || newPrice;
      const discount = oldPrice > newPrice ? Math.round(((oldPrice - newPrice) / oldPrice) * 100) : 0;
      if (it.title && newPrice > 0 && it.link) {
        list.push({
          id: 'btech-' + Buffer.from(it.link).toString('base64').slice(0, 14),
          title: it.title,
          storeId: 'btech',
          storeName: 'بي تك',
          newPrice,
          oldPrice,
          discount,
          url: it.link,
          image: it.img || '',
          timestamp: Date.now()
        });
      }
    }
  } catch (e) {} finally { await page.close().catch(() => {}); }
  return list;
}

async function run() {
  let sentIds = new Set();
  try {
    if (fs.existsSync('deals.json')) {
      JSON.parse(fs.readFileSync('deals.json', 'utf-8')).forEach(d => {
        if (d.sentToTelegram) sentIds.add(d.id);
      });
    }
  } catch (e) {}

  const browser = await chromium.launch({ headless: true, args: ['--disable-http2', '--no-sandbox'] });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    viewport: { width: 1200, height: 780 }
  });

  const [jumia, btech] = await Promise.all([
    scrapeJumia(context),
    scrapeBTech(context)
  ]);

  const allDeals = [...jumia, ...btech].sort((a, b) => b.discount - a.discount);
  console.log(`Scraped ${allDeals.length} deals`);

  // اختيار أحدث 3 عروض لم تُرسل بعد وأخذ سكرين شوت لكل واحد وإرسالها لتليجرام
  const toSend = allDeals.filter(d => !sentIds.has(d.id)).slice(0, 3);
  const shotPage = await context.newPage();

  for (const deal of toSend) {
    const ok = await sendTelegramScreenshot(shotPage, deal);
    if (ok) {
      deal.sentToTelegram = true;
      sentIds.add(deal.id);
    }
    await new Promise(r => setTimeout(r, 1500));
  }

  await shotPage.close().catch(() => {});
  await browser.close();

  // حفظ العروض مع علامة الإرسال عشان ميبعتش نفس العرض مرتين
  const finalSaved = allDeals.map(d => ({ ...d, sentToTelegram: sentIds.has(d.id) }));
  if (finalSaved.length > 0) {
    fs.writeFileSync('deals.json', JSON.stringify(finalSaved, null, 2), 'utf-8');
  }
}

run().catch(console.error);
