import fs from 'fs';
import { chromium } from 'playwright';

const TG_TOKEN = (process.env.TG_TOKEN || '').trim();
const TG_CHAT_ID = (process.env.TG_CHAT_ID || '').trim();

async function sendTelegram(text) {
  if (!TG_TOKEN || !TG_CHAT_ID) return;
  const res = await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: TG_CHAT_ID, text })
  });
  console.log('Telegram status:', res.status);
}

async function run() {
  const browser = await chromium.launch({ headless: true, args: ['--disable-http2', '--no-sandbox'] });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
  });

  const urls = [
    { name: 'Jumia', url: 'https://www.jumia.com.eg/flash-sales/' },
    { name: 'Amazon', url: 'https://www.amazon.eg/deals' },
    { name: 'B.TECH', url: 'https://btech.com/ar/offers.html' }
  ];

  const report = [];
  for (const u of urls) {
    const page = await context.newPage();
    try {
      await page.goto(u.url, { waitUntil: 'domcontentloaded', timeout: 25000 });
      const title = await page.title();
      report.push(`${u.name}: ${title}`);
    } catch (e) {
      report.push(`${u.name}: مقفول (${e.message.slice(0, 40)})`);
    }
    await page.close().catch(() => {});
  }

  await browser.close();
  await sendTelegram('تقرير الفحص:\n' + report.join('\n'));
}

run().catch(console.error);
