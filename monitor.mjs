import fs from 'fs';
import { chromium } from 'playwright';

const config = JSON.parse(fs.readFileSync('./config.json', 'utf8'));
const TG_TOKEN = process.env.TG_TOKEN || '';
const TG_CHAT_ID = process.env.TG_CHAT_ID || '';

async function sendTelegram(text) {
  if (!TG_TOKEN || !TG_CHAT_ID) return;
  const res = await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: TG_CHAT_ID, text, parse_mode: 'Markdown' })
  });
  console.log('Telegram status:', res.status);
}

function parsePrice(txt) {
  const num = Number(String(txt || '').replace(/[^0-9.]/g, ''));
  return isNaN(num) ? 0 : Math.round(num);
}

function makeId(prefix, str) {
  return prefix + '-' + Buffer.from(str).toString('base64').replace(/[^a-zA-Z0-9]/g, '').slice(0, 14);
}

async function scrapeStore(context, opts) {
  const page = await context.newPage();
  const items = [];
  try {
    await page.goto(opts.url, { waitUntil: 'load', timeout: 35000 });
    await page.waitForTimeout(3000);
    await page.evaluate(() => window.scrollBy(0, 800));
    await page.waitForTimeout(1000);

    const cards = await page.$$eval(opts.cardSel, (els, o) => els.slice(0, 20).map(el => ({
      title: el.querySelector(o.titleSel)?.textContent?.trim() || '',
      newP: el.querySelector(o.newPriceSel)?.textContent?.trim() || '',
      oldP: o.oldPriceSel ? (el.querySelector(o.oldPriceSel)?.textContent?.trim() || '') : '',
      href: (el.matches('a') ? el.getAttribute('href') : el.querySelector(o.linkSel || 'a')?.getAttribute('href')) || ''
    })), opts);

    for (const c of cards) {
      const newPrice = parsePrice(c.newP);
      const oldPrice = parsePrice(c.oldP) || newPrice;
      if (!c.title || !newPrice) continue;
      const discount = oldPrice > newPrice ? Math.round(((oldPrice - newPrice) / oldPrice) * 100) : 0;
      const fullUrl = c.href ? (c.href.startsWith('http') ? c.href : opts.baseUrl + c.href) : opts.url;
      items.push({
        id: makeId(opts.storeId, c.title + fullUrl),
        title: c.title,
        storeId: opts.storeId,
        storeName: opts.storeName,
        category: opts.category,
        oldPrice,
        newPrice,
        discount,
        url: fullUrl,
        timestamp: Date.now()
      });
    }
  } finally {
    await page.close().catch(() => {});
  }
  return items;
}

const TARGETS = [
  {
    storeId: 'jumia', storeName: 'Jumia Egypt', category: 'عروض وفلاش سيل',
    url: 'https://www.jumia.com.eg/flash-sales/', baseUrl: 'https://www.jumia.com.eg',
    cardSel: 'article.prd', titleSel: '.name', newPriceSel: '.prc', oldPriceSel: '.old', linkSel: 'a.core'
  },
  {
    storeId: 'amazon', storeName: 'Amazon Egypt', category: 'إلكترونيات وموبايلات',
    url: 'https://www.amazon.eg/deals', baseUrl: 'https://www.amazon.eg',
    cardSel: '[data-testid="deal-card"], .DealGridItem-module__dealItemContent_1vFdd',
    titleSel: '[class*="Title"], span.a-truncate-full', newPriceSel: '.a-price .a-offscreen', oldPriceSel: '.a-text-price .a-offscreen', linkSel: 'a'
  },
  {
    storeId: 'amazon-resale', storeName: 'Amazon Resale', category: 'أوبن بوكس Resale',
    url: 'https://www.amazon.eg/s?i=warehouse-deals', baseUrl: 'https://www.amazon.eg',
    cardSel: '[data-component-type="s-search-result"]',
    titleSel: 'h2 span', newPriceSel: '.a-price .a-offscreen', oldPriceSel: '.a-text-price .a-offscreen', linkSel: 'h2 a'
  },
  {
    storeId: 'btech', storeName: 'B.TECH', category: 'أجهزة منزلية',
    url: 'https://btech.com/ar/offers.html', baseUrl: 'https://btech.com',
    cardSel: '.product-item-info, .plp-product-card',
    titleSel: '.product-item-link, a', newPriceSel: '.price', oldPriceSel: '.old-price .price', linkSel: 'a'
  },
  {
    storeId: 'noon', storeName: 'Noon Egypt', category: 'إلكترونيات وموبايلات',
    url: 'https://www.noon.com/egypt-en/deals/', baseUrl: 'https://www.noon.com',
    cardSel: '[data-qa="product-name"], .productContainer',
    titleSel: '[data-qa="product-name"], h2', newPriceSel: '.amount', oldPriceSel: '.oldPrice', linkSel: 'a'
  }
];

async function run() {
  let previous = [];
  try { previous = JSON.parse(fs.readFileSync('./deals.json', 'utf8')); } catch (e) {}
  const prevIds = new Set(previous.map(d => d.id));

  const browser = await chromium.launch({
    headless: true,
    args: ['--disable-http2', '--no-sandbox']
  });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    locale: 'en-EG',
    ignoreHTTPSErrors: true
  });

  let collected = [];
  for (const target of TARGETS) {
    try {
      const items = await scrapeStore(context, target);
      console.log(`${target.storeName}: found ${items.length} items`);
      collected = collected.concat(items);
    } catch (err) {
      console.log(`${target.storeName} skipped:`, err.message);
    }
  }

  await browser.close();
  console.log('Total products collected:', collected.length);

  if (collected.length > 0) {
    fs.writeFileSync('./deals.json', JSON.stringify(collected, null, 2));
    const minDisc = config.minDiscountPercent || 30;
    const hotDeals = collected.filter(d => d.discount >= minDisc);
    for (const deal of hotDeals.slice(0, 6)) {
      if (!prevIds.has(deal.id)) {
        const msg = `🔥 *${deal.title}*\n🏪 ${deal.storeName}\n💥 خصم: *${deal.discount}%*\n💰 السعر: ${deal.newPrice} EGP (بدلاً من ${deal.oldPrice})\n🔗 ${deal.url}`;
        await sendTelegram(msg);
      }
    }
  } else {
    await sendTelegram(`🤖 تم الفحص (${collected.length} منتج) — ابعت سكرين من سجل Actions عشان نظبط المتاجر.`);
  }
}

run().catch(console.error);
