export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const { q = 'موبايل', maxPrice = '', sort = 'relevance' } = req.query;
  const query = (q || 'موبايل').trim();

  const commonHeaders = {
    'User-Agent': 'Mozilla/5.0 (Linux; Android 13; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
    'Accept': 'application/json, text/plain, */*',
    'Accept-Language': 'ar-EG,ar;q=0.9,en;q=0.8'
  };

  // 1. سحب من جوميا مصر (JSON API المباشر)
  async function searchJumia() {
    try {
      const url = `https://www.jumia.com.eg/catalog/?q=${encodeURIComponent(query)}`;
      const r = await fetch(url, {
        headers: { ...commonHeaders, 'X-Requested-With': 'XMLHttpRequest' }
      });
      const data = await r.json();
      const products = data?.viewData?.products || [];
      return products.slice(0, 15).map(p => {
        const price = parseFloat(String(p.prices?.rawPrice || p.prices?.price || '0').replace(/[^\d.]/g, ''));
        const oldPrice = parseFloat(String(p.prices?.oldPrice || price).replace(/[^\d.]/g, '')) || price;
        return {
          title: p.displayName || p.name,
          storeId: 'jumia',
          storeName: 'جوميا مصر',
          price,
          oldPrice,
          discount: oldPrice > price ? Math.round(((oldPrice - price) / oldPrice) * 100) : 0,
          image: p.image || '',
          url: p.url ? (p.url.startsWith('http') ? p.url : `https://www.jumia.com.eg${p.url}`) : '#'
        };
      }).filter(x => x.title && x.price > 0);
    } catch (e) {
      return [];
    }
  }

  // 2. سحب من نون مصر (Search API المباشر)
  async function searchNoon() {
    try {
      const url = `https://www.noon.com/_svc/catalog/api/v3/u/search?q=${encodeURIComponent(query)}`;
      const r = await fetch(url, {
        headers: {
          ...commonHeaders,
          'x-locale': 'ar-eg',
          'x-mp': 'noon',
          'x-platform': 'web'
        }
      });
      const data = await r.json();
      const hits = data?.hits || [];
      return hits.slice(0, 15).map(p => {
        const price = Number(p.sale_price || p.price || 0);
        const oldPrice = Number(p.price || price);
        const imgKey = p.image_key;
        return {
          title: p.name,
          storeId: 'noon',
          storeName: 'نون مصر',
          price,
          oldPrice,
          discount: oldPrice > price ? Math.round(((oldPrice - price) / oldPrice) * 100) : 0,
          image: imgKey ? `https://f.nooncdn.com/p/${imgKey}.jpg?width=400` : '',
          url: p.url ? `https://www.noon.com/egypt-ar/${p.url}/${p.sku}/p/` : 'https://www.noon.com/egypt-ar/'
        };
      }).filter(x => x.title && x.price > 0);
    } catch (e) {
      return [];
    }
  }

  // 3. سحب من بي تك (B.TECH Search API)
  async function searchBTech() {
    try {
      const url = `https://btech.com/ar/search/ajax/suggest/?q=${encodeURIComponent(query)}`;
      const r = await fetch(url, {
        headers: { ...commonHeaders, 'X-Requested-With': 'XMLHttpRequest' }
      });
      const data = await r.json();
      const items = Array.isArray(data) ? data : (data?.products || []);
      return items.filter(x => x.type === 'product' || x.price).slice(0, 12).map(p => {
        const price = parseFloat(String(p.price || '0').replace(/[^\d.]/g, ''));
        return {
          title: p.title || p.name,
          storeId: 'btech',
          storeName: 'بي تك',
          price,
          oldPrice: price,
          discount: 0,
          image: p.image || '',
          url: p.url || 'https://btech.com/ar/'
        };
      }).filter(x => x.title && x.price > 0);
    } catch (e) {
      return [];
    }
  }

  const [jumia, noon, btech] = await Promise.all([searchJumia(), searchNoon(), searchBTech()]);
  let results = [...noon, ...jumia, ...btech];

  if (maxPrice && Number(maxPrice) > 0) {
    results = results.filter(p => p.price <= Number(maxPrice));
  }

  if (sort === 'price_asc') results.sort((a, b) => a.price - b.price);
  else if (sort === 'price_desc') results.sort((a, b) => b.price - a.price);
  else if (sort === 'discount') results.sort((a, b) => b.discount - a.discount);

  res.status(200).json({ count: results.length, products: results });
}
