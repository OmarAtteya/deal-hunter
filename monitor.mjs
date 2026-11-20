import fs from 'fs';

const config = JSON.parse(fs.readFileSync('./config.json', 'utf8'));
const TG_TOKEN = process.env.TG_TOKEN || '';
const TG_CHAT_ID = process.env.TG_CHAT_ID || '';

async function sendTelegram(deal) {
  if (!TG_TOKEN || !TG_CHAT_ID) return;
  const text = `🔥 *${deal.title}*\n🏪 ${deal.storeName}\n💥 خصم: *${deal.discount}%*\n💰 السعر: ${deal.newPrice} EGP (بدلاً من ${deal.oldPrice})\n🔗 ${deal.url}`;
  await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: TG_CHAT_ID, text, parse_mode: 'Markdown' })
  });
}

async function run() {
  let previous = [];
  try {
    previous = JSON.parse(fs.readFileSync('./deals.json', 'utf8'));
  } catch (e) {}
  const prevUrls = new Set(previous.map(d => d.url));

  const collected = [];
  for (const store of config.stores) {
    console.log('Checking:', store.name, store.url);
    // Add store-specific Playwright/fetch extraction here and push to collected
  }

  if (collected.length > 0) {
    fs.writeFileSync('./deals.json', JSON.stringify(collected, null, 2));
    for (const deal of collected) {
      if (!prevUrls.has(deal.url) && deal.discount >= config.minDiscountPercent) {
        await sendTelegram(deal);
      }
    }
  } else {
    console.log('No new deals parsed in this run.');
  }
}

run().catch(console.error);
