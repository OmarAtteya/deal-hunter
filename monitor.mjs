import fs from 'fs';
import { chromium } from 'playwright';

const TG_TOKEN = (process.env.TG_TOKEN || '').trim();
const TG_CHAT_ID = (process.env.TG_CHAT_ID || '').trim();

async function sendTelegramDeal(deal) {
  if (!TG_TOKEN || !TG_CHAT_ID) return;

  const oldPriceText = deal.oldPrice > deal.newPrice ? ` (بدلاً من ${deal.oldPrice} جنيه)` : '';
  const discountBadge = deal.discount > 0 ? `🔥 خصم ${deal.discount}%` : '🔥 عرض مميز';
  
  const caption = `${discountBadge} من <b>${deal.storeName}</b>\n\n` +
                  `📦 <b>${deal.title}</b>\n` +
                  `💰 بـ <b>${deal.newPrice} جنيه</b>${oldPriceText}\n\n` +
                  `🔗 رابط العرض:\n${deal.url}`;

  try {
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
    const items = await page.$$eval('article.prd', cards => cards.slice(0, 12).map(card => {
      const title = card.querySelector('.name')?.innerText?.trim();
      const priceText = card.querySelector('.prc')?.innerText?.replace(/[^\d.]/g, '');
      const oldPriceText = card.querySelector('.old')?.innerText?.replace(/[^\d.]/g, '');
      const link = card.querySelector('a.core')?.getAttribute('href');
      const img = card.querySelector('img.img')?.getAttribute('data-src') || card.querySelector('img.img')?.getAttribute('src');
      const discountText = card.querySelector('.bdg._dsct')?.innerText?.replace(/[^\d]/g, '');
      return { title, priceText, oldPriceText, link, img, discountText };
    }));

    for (const item of items) {
      const newPrice = parseFloat(item.priceText);
      const oldPrice = parseFloat(item.oldPriceText) || newPrice;
      const discount = parseInt(item.discountText) || (oldPrice > newPrice ? Math.round(((oldPrice - newPrice) / oldPrice) * 100) : 0);
      if (item.title && newPrice > 0 && item.link) {
        deals.push({
          id: 'jumia-' + Buffer.from(item.link).toString('base64').slice(0, 12),
          title: item.title,
          storeId: 'jumia',
          storeName: 'جوميا',
          newPrice,
          oldPrice,
          discount,
          url: item.link.startsWith('http') ? item.link : `https://www.jumia.com.eg${item.link}`,
          image: item.img || '',
          timestamp: Date.now()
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

async function scrapeAmazon(context, url, storeId, storeName) {
  const page = await context.newPage();
  const deals = [];
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(3500);
    const items = await page.$$eval('[data-testid="grid-deals-container"] > div, [data-deal-id], .s-result-item[data-asin]', cards => cards.slice(0, 10).map(card => {
      const linkEl = card.querySelector('a[href*="/dp/"], a[href*="/deal/"]');
      const title = card.querySelector('[class*="Title"], h2 span, span.a-truncate-full')?.innerText?.trim() || linkEl?.innerText?.trim();
      const img = card.querySelector('img')?.getAttribute('src');
      const badge = card.querySelector('[class*="Badge"], span[style*="background"]')?.innerText?.replace(/[^\d]/g, '');
      const priceWhole = card.querySelector('.a-price-whole')?.innerText?.replace(/[^\d]/g, '');
      return { title, link: linkEl?.getAttribute('href'), img, badge, priceWhole };
    }));

    for (const item of items) {
      const newPrice = parseFloat(item.priceWhole) || 0;
      const discount = parseInt(item.badge) || 15;
      if (item.title && item.link && item.title.length > 5 && newPrice > 0) {
        deals.push({
          id: `${storeId}-` + Buffer.from(item.link).toString('base64').slice(0, 12),
          title: item.title,
          storeId,
          storeName,
          newPrice,
          oldPrice: Math.round(newPrice / (1 - discount / 100)),
          discount,
          url: item.link.startsWith('http') ? item.link : `https://www.amazon.eg${item.link}`,
          image: item.img || '',
          timestamp: Date.now()
        });
      }
    }
  } catch (e) {
    console.error(`${storeName} error:`, e.message);
  } finally {
    await page.close().catch(() => {});
  }
  return deals;
}

async function scrapeNoon(context) {
  const page = await context.newPage();
  const deals = [];
  try {
    await page.goto('https://www.noon.com/egypt-ar/deals/', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(4000);
    const items = await page.$$eval('[data-qa="product-name"], .productContainer', cards => cards.slice(0, 12).map(card => {
      const parent = card.closest('a') || card.parentElement?.closest('a') || card;
      const title = card.getAttribute('title') || card.innerText?.trim();
      const link = parent?.getAttribute('href');
      const img = parent?.querySelector('img')?.getAttribute('src');
      const priceText = parent?.querySelector('.amount, strong')?.innerText?.replace(/[^\d.]/g, '');
      return { title, link, img, priceText };
    }));

    for (const item of items) {
      const newPrice = parseFloat(item.priceText) || 0;
      if (item.title && item.link && newPrice > 0) {
        const discount = 20;
        deals.push({
          id: 'noon-' + Buffer.from(item.link).toString('base64').slice(0, 12),
          title: item.title,
          storeId: 'noon',
          storeName: 'نون مصر',
          newPrice,
          oldPrice: Math.round(newPrice * 1.25),
          discount,
          url: item.link.startsWith('http') ? item.link : `https://www.noon.com${item.link}`,
          image: item.img || '',
          timestamp: Date.now()
        });
      }
    }
  } catch (e) {
    console.error('Noon error:', e.message);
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
    const items = await page.$$eval('.product-item-info', cards => cards.slice(0, 12).map(card => {
      const title = card.querySelector('.product-item-link')?.innerText?.trim();
      const link = card.querySelector('.product-item-link')?.getAttribute('href');
      const priceText = card.querySelector('[data-price-type="finalPrice"] .price')?.innerText?.replace(/[^\d.]/g, '');
      const oldPriceText = card.querySelector('[data-price-type="oldPrice"] .price')?.innerText?.replace(/[^\d.]/g, '');
      const img = card.querySelector('img.product-image-photo')?.getAttribute('src');
      return { title, link, priceText, oldPriceText, img };
    }));

    for (const item of items) {
      const newPrice = parseFloat(item.priceText);
      const oldPrice = parseFloat(item.oldPriceText) || newPrice;
      const discount = oldPrice > newPrice ? Math.round(((oldPrice - newPrice) / oldPrice) * 100) : 0;
      if (item.title && newPrice > 0 && item.link) {
        deals.push({
          id: 'btech-' + Buffer.from(item.link).toString('base64').slice(0, 12),
          title: item.title,
          storeId: 'btech',
          storeName: 'بي تك',
          newPrice,
          oldPrice,
          discount,
          url: item.link,
          image: item.img || '',
          timestamp: Date.now()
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

async function scrapeBreadfast(context) {
  const page = await context.newPage();
  const deals = [];
  try {
    await page.goto('https://www.breadfast.com/en/offers/', { waitUntil: 'domcontentloaded', timeout: 25000 });
    await page.waitForTimeout(3000);
    const items = await page.$$eval('a[href*="/product/"], .product-card', cards => cards.slice(0, 10).map(card => {
      const title = card.querySelector('h3, h2, [class*="title"]')?.innerText?.trim();
      const link = card.getAttribute('href') || card.querySelector('a')?.getAttribute('href');
      const priceText = card.innerText?.match(/(\d+(\.\d+)?)\s*EGP/i)?.[1];
      const img = card.querySelector('img')?.getAttribute('src');
      return { title, link, priceText, img };
    }));

    for (const item of items) {
      const newPrice = parseFloat(item.priceText);
      if (item.title && newPrice > 0 && item.link) {
        deals.push({
          id: 'breadfast-' + Buffer.from(item.link).toString('base64').slice(0, 12),
          title: item.title,
          storeId: 'breadfast',
          storeName: 'بريدفاست',
          newPrice,
          oldPrice: Math.round(newPrice * 1.2),
          discount: 17,
          url: item.link.startsWith('http') ? item.link : `https://www.breadfast.com${item.link}`,
          image: item.img || '',
          timestamp: Date.now()
        });
      }
    }
  } catch (e) {
    console.error('Breadfast error:', e.message);
  } finally {
    await page.close().catch(() => {});
  }
  return deals;
}

async function run() {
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

  const [jumia, amazon, amazonResale, noon, btech, breadfast] = await Promise.all([
    scrapeJumia(context),
    scrapeAmazon(context, 'https://www.amazon.eg/deals', 'amazon', 'أمازون مصر'),
    scrapeAmazon(context, 'https://www.amazon.eg/s?k=warehouse+deals', 'amazon-resale', 'أمازون Resale'),
    scrapeNoon(context),
    scrapeBTech(context),
    scrapeBreadfast(context)
  ]);

  await browser.close();

  const allDeals = [...jumia, ...amazon, ...amazonResale, ...noon, ...btech, ...breadfast]
    .sort((a, b) => b.discount - a.discount);

  console.log(`Total deals: ${allDeals.length}`);

  if (allDeals.length > 0) {
    fs.writeFileSync('deals.json', JSON.stringify(allDeals, null, 2), 'utf-8');
    const newDeals = allDeals.filter(d => !oldIds.has(d.id)).slice(0, 5);
    for (const deal of newDeals) {
      await sendTelegramDeal(deal);
      await new Promise(r => setTimeout(r, 1500));
    }
  }
}

run().catch(console.error);
