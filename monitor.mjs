import fs from 'fs';
import { chromium } from 'playwright';

const TG_TOKEN = (process.env.TG_TOKEN || '').trim();
const TG_CHAT_ID = (process.env.TG_CHAT_ID || '').trim();

async function sendTelegramDeal(deal) {
  if (!TG_TOKEN || !TG_CHAT_ID) return;
  const oldPriceText = deal.oldPrice > deal.newPrice ? ` (بدلاً من ${deal.oldPrice} جنيه)` : '';
  const caption = `🔥 خصم ${deal.discount}% من <b>${deal.storeName}</b>\n\n` +
                  `📦 <b>${deal.title}</b>\n` +
                  `💰 بـ <b>${deal.newPrice} جنيه</b>${oldPriceText}\n\n` +
                  `🔗 ${deal.url}`;
  try {
    if (deal.image && deal.image.startsWith('http')) {
      const res = await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendPhoto`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: TG_CHAT_ID, photo: deal.image, caption, parse_mode: 'HTML' })
      });
      if (res.ok) return;
    }
    await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: TG_CHAT_ID, text: caption, parse_mode: 'HTML' })
    });
  } catch (e) {}
}

async function scrapeJumiaCategory(context, url, category) {
  const page = await context.newPage();
  const list = [];
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('article.prd', { timeout: 10000 }).catch(() => {});
    const items = await page.$$eval('article.prd', cards => cards.slice(0, 15).map(card => ({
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
          title: it.title, storeId: 'jumia', storeName: 'جوميا', category,
          newPrice, oldPrice, discount,
          url: it.link.startsWith('http') ? it.link : `https://www.jumia.com.eg${it.link}`,
          image: it.img || '', timestamp: Date.now()
        });
      }
    }
  } catch (e) {} finally { await page.close().catch(() => {}); }
  return list;
}

async function scrapeAmazonCategory(context, url, category, storeId = 'amazon', storeName = 'أمازون مصر') {
  const page = await context.newPage();
  const list = [];
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(3000);
    const items = await page.$$eval('.s-result-item[data-asin], [data-testid="grid-deals-container"] > div', cards => cards.slice(0, 15).map(card => {
      const linkEl = card.querySelector('a[href*="/dp/"], a[href*="/deal/"]');
      return {
        title: card.querySelector('h2 span, [class*="Title"]')?.innerText?.trim() || linkEl?.innerText?.trim(),
        link: linkEl?.getAttribute('href'),
        img: card.querySelector('img')?.getAttribute('src'),
        price: card.querySelector('.a-price-whole')?.innerText?.replace(/[^\d]/g, ''),
        oldPrice: card.querySelector('.a-text-price .a-offscreen')?.innerText?.replace(/[^\d.]/g, '')
      };
    }));
    for (const it of items) {
      const newPrice = parseFloat(it.price);
      const oldPrice = parseFloat(it.oldPrice) || Math.round(newPrice * 1.15);
      const discount = oldPrice > newPrice ? Math.round(((oldPrice - newPrice) / oldPrice) * 100) : 0;
      if (it.title && newPrice > 0 && it.link) {
        list.push({
          id: `${storeId}-` + Buffer.from(it.link).toString('base64').slice(0, 14),
          title: it.title, storeId, storeName, category,
          newPrice, oldPrice, discount,
          url: it.link.startsWith('http') ? it.link : `https://www.amazon.eg${it.link}`,
          image: it.img || '', timestamp: Date.now()
        });
      }
    }
  } catch (e) {} finally { await page.close().catch(() => {}); }
  return list;
}

async function scrapeBTechCategory(context, url, category) {
  const page = await context.newPage();
  const list = [];
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('.product-item-info', { timeout: 10000 }).catch(() => {});
    const items = await page.$$eval('.product-item-info', cards => cards.slice(0, 15).map(card => ({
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
          title: it.title, storeId: 'btech', storeName: 'بي تك', category,
          newPrice, oldPrice, discount, url: it.link, image: it.img || '', timestamp: Date.now()
        });
      }
    }
  } catch (e) {} finally { await page.close().catch(() => {}); }
  return list;
}

async function run() {
  let oldIds = new Set();
  try {
    if (fs.existsSync('deals.json')) {
      JSON.parse(fs.readFileSync('deals.json', 'utf-8')).forEach(d => oldIds.add(d.id));
    }
  } catch (e) {}

  const browser = await chromium.launch({ headless: true, args: ['--disable-http2', '--no-sandbox'] });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    viewport: { width: 1280, height: 800 }
  });

  // سحب منتجات متنوعة من كل الأقسام (موبايلات، فاشون، إلكترونيات، أجهزة، وعروض)
  const results = await Promise.all([
    scrapeJumiaCategory(context, 'https://www.jumia.com.eg/flash-sales/', 'عروض اليوم'),
    scrapeJumiaCategory(context, 'https://www.jumia.com.eg/mobile-phones/', 'موبايلات'),
    scrapeJumiaCategory(context, 'https://www.jumia.com.eg/category-fashion-by-jumia/', 'فاشون'),
    scrapeJumiaCategory(context, 'https://www.jumia.com.eg/electronics/', 'إلكترونيات'),
    scrapeAmazonCategory(context, 'https://www.amazon.eg/s?k=mobile+phones', 'موبايلات'),
    scrapeAmazonCategory(context, 'https://www.amazon.eg/s?k=fashion+clothing', 'فاشون'),
    scrapeAmazonCategory(context, 'https://www.amazon.eg/s?k=electronics', 'إلكترونيات'),
    scrapeBTechCategory(context, 'https://btech.com/ar/moblies/mobile-phones-smartphones.html', 'موبايلات'),
    scrapeBTechCategory(context, 'https://btech.com/ar/offers.html', 'أجهزة وعروض')
  ]);

  await browser.close();

  const allProducts = results.flat();
  // إزالة التكرار
  const uniqueMap = new Map();
  allProducts.forEach(p => uniqueMap.set(p.id, p));
  const finalProducts = Array.from(uniqueMap.values());

  console.log(`Total products collected: ${finalProducts.length}`);

  if (finalProducts.length > 0) {
    fs.writeFileSync('deals.json', JSON.stringify(finalProducts, null, 2), 'utf-8');
    // إرسال أقوى 5 خصومات جديدة على تليجرام
    const hotDeals = finalProducts
      .filter(d => !oldIds.has(d.id) && d.discount >= 15)
      .sort((a, b) => b.discount - a.discount)
      .slice(0, 5);
    for (const deal of hotDeals) {
      await sendTelegramDeal(deal);
      await new Promise(r => setTimeout(r, 1500));
    }
  }
}

run().catch(console.error);
