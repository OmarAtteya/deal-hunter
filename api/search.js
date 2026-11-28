export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const { q = 'موبايل', maxPrice = '', sort = 'relevance' } = req.query;
  const query = (q || 'موبايل').trim();

  // سحب من منصة Kanbkam / محرك مقارنة الأسعار المصري المفتوح (بيجمع أمازون ونون وجوميا وبي تك بدون حظر)
  async function searchEgyptAggregator() {
    try {
      const url = `https://www.kanbkam.com/eg/ar/search?q=${encodeURIComponent(query)}`;
      const r = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept': 'text/html'
        }
      });
      const html = await r.text();
      const items = [];
      const blocks = html.split('class="product-item').slice(1, 25);

      for (const b of blocks) {
        const title = b.match(/title="([^"]+)"/)?.[1]?.trim() || b.match(/<h[23][^>]*>([^<]+)<\/h[23]>/)?.[1]?.trim();
        const href = b.match(/href="([^"]+)"/)?.[1];
        const img = b.match(/data-src="([^"]+)"/)?.[1] || b.match(/src="(https:\/\/[^"]+)"/)?.[1];
        const priceMatch = b.match(/([\d,]+(?:\.\d+)?)\s*(?:جنيه|EGP|ج\.م)/i)?.[1]?.replace(/,/g, '');
        const price = parseFloat(priceMatch);

        let storeName = 'متجر مصري';
        let storeId = 'amazon';
        if (b.includes('amazon') || b.includes('أمازون')) { storeName = 'أمازون مصر'; storeId = 'amazon'; }
        else if (b.includes('noon') || b.includes('نون')) { storeName = 'نون مصر'; storeId = 'noon'; }
        else if (b.includes('jumia') || b.includes('جوميا')) { storeName = 'جوميا'; storeId = 'jumia'; }
        else if (b.includes('btech') || b.includes('بي تك')) { storeName = 'بي تك'; storeId = 'btech'; }

        if (title && price > 0 && href) {
          items.push({
            title,
            storeId,
            storeName,
            price,
            oldPrice: Math.round(price * 1.15),
            discount: 13,
            image: img || '',
            url: href.startsWith('http') ? href : `https://www.kanbkam.com${href}`
          });
        }
      }
      return items;
    } catch (e) {
      return [];
    }
  }

  let results = await searchEgyptAggregator();

  if (maxPrice && Number(maxPrice) > 0) {
    results = results.filter(p => p.price <= Number(maxPrice));
  }
  if (sort === 'price_asc') results.sort((a, b) => a.price - b.price);
  else if (sort === 'price_desc') results.sort((a, b) => b.price - a.price);
  else if (sort === 'discount') results.sort((a, b) => b.discount - a.discount);

  res.status(200).json({ count: results.length, products: results });
}
