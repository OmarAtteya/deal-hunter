import fs from 'fs';
import { chromium } from 'playwright';

const TG_TOKEN = (process.env.TG_TOKEN || '').trim();
const TG_CHAT_ID = (process.env.TG_CHAT_ID || '').trim();

async function sendTelegram(text) {
  if (!TG_TOKEN || !TG_CHAT_ID) return;
  try {
    const res = await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: TG_CHAT_ID,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true
      })
    });
    console.log('Telegram status:', res.status);
  } catch (err) {
    console.error('Telegram error:', err.message);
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
          store: 'Jumia',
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
          store: 'Amazon',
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
          store: 'B.TECH',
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

  console.log(`Total deals scraped: ${allDeals.length} (Jumia: ${jumiaDeals.length}, Amazon: ${amazonDeals.length}, B.TECH: ${btechDeals.length})`);

  if (allDeals.length > 0) {
    fs.writeFileSync('deals.json', JSON.stringify(allDeals, null, 2), 'utf-8');

    const topDeals = allDeals.slice(0, 5);
    const msgLines = topDeals.map(d =>
      `🔥 <b>${d.store}</b> (-${d.discount}%)\n${d.title}\n💰 السعر: <b>${d.price} ج.م</b>\n🔗 <a href="${d.url}">عرض المنتج</a>`
    );
    await sendTelegram(`🚨 <b>أحدث العروض (${allDeals.length} عرض متاح):</b>\n\n` + msgLines.join('\n\n'));
  } else {
    await sendTelegram('⚠️ تم الفحص ولم يتم العثور على عروض جديدة في هذه الدورة.');
  }
}

run().catch(console.error);
