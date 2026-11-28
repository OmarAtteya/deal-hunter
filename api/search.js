export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const { q = '', category = '', minPrice = '', maxPrice = '', sort = 'relevance' } = req.query;
  const searchTerm = (q || category || 'عروض').trim();

  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept-Language': 'ar-EG,ar;q=0.9,en;q=0.8'
  };

  async function fetchJumia() {
    try {
      const url = `https://www.jumia.com.eg/catalog/?q=${encodeURIComponent(searchTerm)}`;
      const r = await fetch(url, { headers });
      const html = await r.text();
      const items = [];
      const cards = html.split('<article class="prd').slice(1, 13);
      for (const card of cards) {
        const title = card.match(/class="name"[^>]*>([^<]+)</)?.[1]?.trim();
        const priceStr = card.match(/class="prc"[^>]*>([^<]+)</)?.[1]?.replace(/[^\d.]/g, '');
        const oldStr = card.match(/class="old"[^>]*>([^<]+)</)?.[1]?.replace(/[^\d.]/g, '');
        const href = card.match(/class="core"[^>]*href="([^"]+)"/)?.[1];
        const img = card.match(/data-src="([^"]+)"/)?.[1] || card.match(/src="(https:\/\/eg\.jumia\.is[^"]+)"/)?.[1];
        const price = parseFloat(priceStr);
        const oldPrice = parseFloat(oldStr) || price;
        if (title && price > 0 && href) {
          items.push({
            title,
            storeId: 'jumia',
            storeName: 'جوميا',
            price,
            oldPrice,
            discount: oldPrice > price ? Math.round(((oldPrice - price) / oldPrice) * 100) : 0,
            image: img || '',
            url: href.startsWith('http') ? href : `https://www.jumia.com.eg${href}`
          });
        }
      }
      return items;
    } catch (e) {
      return [];
    }
  }

  async function fetchBTech() {
    try {
      const url = `https://btech.com/ar/catalogsearch/result/?q=${encodeURIComponent(searchTerm)}`;
      const r = await fetch(url, { headers });
      const html = await r.text();
      const items = [];
      const cards = html.split('class="product-item-info"').slice(1, 13);
      for (const card of cards) {
        const title = card.match(/class="product-item-link"[^>]*>([^<]+)</)?.[1]?.trim();
        const href = card.match(/class="product-item-link"[^>]*href="([^"]+)"/)?.[1];
        const priceStr = card.match(/data-price-type="finalPrice"[^>]*data-price-amount="([\d.]+)"/)?.[1];
        const oldStr = card.match(/data-price-type="oldPrice"[^>]*data-price-amount="([\d.]+)"/)?.[1];
        const img = card.match(/class="product-image-photo"[^>]*src="([^"]+)"/)?.[1];
        const price = parseFloat(priceStr);
        const oldPrice = parseFloat(oldStr) || price;
        if (title && price > 0 && href) {
          items.push({
            title,
            storeId: 'btech',
            storeName: 'بي تك',
            price,
            oldPrice,
            discount: oldPrice > price ? Math.round(((oldPrice - price) / oldPrice) * 100) : 0,
            image: img || '',
            url: href
          });
        }
      }
      return items;
    } catch (e) {
      return [];
    }
  }

  async function fetchAmazon() {
    try {
      const url = `https://www.amazon.eg/s?k=${encodeURIComponent(searchTerm)}`;
      const r = await fetch(url, { headers });
      const html = await r.text();
      const items = [];
      const cards = html.split('data-component-type="s-search-result"').slice(1, 13);
      for (const card of cards) {
        const title = card.match(/<h2[^>]*>[\s\S]*?<span[^>]*>([^<]+)<\/span>/)?.[1]?.trim();
        const href = card.match(/href="(\/[^"]*\/dp\/[^"]+)"/)?.[1];
        const priceStr = card.match(/class="a-price-whole"[^>]*>([\d,]+)/)?.[1]?.replace(/,/g, '');
        const img = card.match(/class="s-image"[^>]*src="([^"]+)"/)?.[1];
        const price = parseFloat(priceStr);
        if (title && price > 0 && href) {
          items.push({
            title,
            storeId: 'amazon',
            storeName: 'أمازون مصر',
            price,
            oldPrice: price,
            discount: 0,
            image: img || '',
            url: `https://www.amazon.eg${href}`
          });
        }
      }
      return items;
    } catch (e) {
      return [];
    }
  }

  const [jumia, btech, amazon] = await Promise.all([fetchJumia(), fetchBTech(), fetchAmazon()]);
  let results = [...jumia, ...btech, ...amazon];

  if (minPrice) results = results.filter(p => p.price >= Number(minPrice));
  if (maxPrice) results = results.filter(p => p.price <= Number(maxPrice));

  if (sort === 'price_asc') results.sort((a, b) => a.price - b.price);
  else if (sort === 'price_desc') results.sort((a, b) => b.price - a.price);
  else if (sort === 'discount') results.sort((a, b) => b.discount - a.discount);

  res.status(200).json({ count: results.length, products: results });
}
