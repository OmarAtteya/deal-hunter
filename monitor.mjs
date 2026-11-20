import fs from 'fs';
import { chromium } from 'playwright';

const config = JSON.parse(fs.readFileSync('./config.json', 'utf8'));
const TG_TOKEN = process.env.TG_TOKEN || '';
const TG_CHAT_ID = process.env.TG_CHAT_ID || '';

async function sendTelegram(text) {
  if (!TG_TOKEN || !TG_CHAT_ID) return;
  await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: TG_CHAT_ID, text, parse_mode: 'Markdown' })
  });
}

function parsePrice(txt) {
  const num = Number(String(txt || '').replace(/[^0-9.]/g, ''));
  return isNaN(num) ? 0 : Math.round(num);
}

function makeId(prefix, str) {
  return prefix + '-' + Buffer.from(str).toString('base64').replace(/[^a-zA-Z0-9]/g, '').slice(0, 14);
}

async function scrapeGenericCards(page, opts) {
  const items = [];
  await page.goto(opts.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(2500);
  const cards = await page.$$eval(opts.cardSel, (els, o) => els.slice(0, 15).map(el => ({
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
  return items;
}

const TARGETS = [
  {
    storeId: 'jumia', storeName: 'Jumia Egypt', category: 'عروض وفلاش سيل',
    url: 'https://www.jumia.com.eg/', baseUrl: 'https://www.jumia.com.eg',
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
    storeId: 'amazon-now', storeName: 'Amazon Now', category: 'سوبرماركت وبقالة',
    url: 'https://www.amazon.eg/alm/storefront?almBrandId=QW1hem9uIEZyZXNo', baseUrl: 'https://www.amazon.eg',
    cardSel: '[data-component-type="s-search-result"], .a-carousel-card',
    titleSel: 'h2 span, .a-truncate-full', newPriceSel: '.a-price .a-offscreen', oldPriceSel: '.a-text-price .a-offscreen', linkSel: 'a'
  },
  {
    storeId: 'noon', storeName: 'Noon Egypt', category: 'إلكترونيات وموبايلات',
    url: 'https://www.noon.com/egypt-en/deals/', baseUrl: 'https://www.noon.com',
    cardSel: '[data-qa="product-name"], .productContainer',
    titleSel: '[data-qa="product-name"], h2', newPriceSel: '.amount', oldPriceSel: '.oldPrice', linkSel: 'a'
  },
  {
    storeId: 'noon-minutes', storeName: 'Noon Minutes', category: 'سوبرماركت وبقالة',
    url: 'https://minutes.noon.com/egypt-en/deal-zone/', baseUrl: 'https://minutes.noon.com',
    cardSel: 'a[href*="/product/"]',
    titleSel: 'h3, p', newPriceSel: '[class*="price"]', oldPriceSel: '', linkSel: 'a'
  },
  {
    storeId: 'btech', storeName: 'B.TECH', category: 'أجهزة منزلية',
    url: 'https://btech.com/ar/offers.html', baseUrl: 'https://btech.com',
    cardSel: '.product-item-info',
    titleSel: '.product-item-link', newPriceSel: '.price', oldPriceSel: '.old-price .price', linkSel: 'a.product-item-link'
  },
  {
    storeId: 'breadfast', storeName: 'Breadfast', category: 'سوبرماركت وبقالة',
    url: 'https://www.breadfast.com/en/', baseUrl: 'https://www.breadfast.com',
    cardSel: '.product, article', titleSel: 'h2, h3', newPriceSel: '.price', oldPriceSel: '', linkSel: 'a'
  },
  {
    storeId: 'talabat', storeName: 'Talabat', category: 'مطاعم وتوصيل سريع',
    url: 'https://www.talabat.com/egypt/talabat-mart/categories', baseUrl: 'https://www.talabat.com',
    cardSel: '[data-testid*="product"], .product-card', titleSel: 'h3, p', newPriceSel: '[class*="price"]', oldPriceSel: '', linkSel: 'a'
  }
];

async function run() {
  let previous = [];
  try { previous = JSON.parse(fs.readFileSync('./deals.json', 'utf8')); } catch (e) {}
  const prevIds = new Set(previous.map(d => d.id));

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
    locale: 'en-EG'
  });
  const page = await context.newPage();

  let collected = [];
  for (const target of TARGETS) {
    try {
      const items = await scrapeGenericCards(page, target);
      console.log(`${target.storeName}: found ${items.length} items`);
      collected = collected.concat(items);
    } catch (err) {
      console.log(`${target.storeName} skipped:`, err.message);
    }
  }

  await browser.close();

  const minDisc = config.minDiscountPercent || 25;
  const strongDeals = collected.filter(d => d.discount >= minDisc);

  if (strongDeals.length > 0) {
    fs.writeFileSync('./deals.json', JSON.stringify(strongDeals, null, 2));
    for (const deal of strongDeals.slice(0, 8)) {
      if (!prevIds.has(deal.id)) {
        const msg = `🔥 *${deal.title}*\n🏪 ${deal.storeName}\n💥 خصم: *${deal.discount}%*\n💰 السعر: ${deal.newPrice} EGP (بدلاً من ${deal.oldPrice})\n🔗 ${deal.url}`;
        await sendTelegram(msg);
      }
    }
  } else {
    console.log('No deals matched minDiscountPercent in this run.');
  }
}

run().catch(console.error);
