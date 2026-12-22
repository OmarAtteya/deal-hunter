import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCardProducts, parseDomProduct, parseEmbeddedProducts, pricesIn } from '../src/adapters/extract.ts';

test('pricesIn skips savings and installments', () => {
  assert.deepEqual(pricesIn('EGP 1,299 | EGP 1,599 | Save EGP 300 | EGP 108/month'), [129900, 159900]);
  assert.deepEqual(pricesIn('١٢٬٤٩٩ جنيه'), [1249900]);
});

test('product cards on a rendered listing page (noon-like)', () => {
  const card = (sku: string, name: string, now: string, was: string) => `
    <div class="grid-item"><a href="/egypt-en/${name.toLowerCase().replace(/ /g, '-')}/${sku}/p/?o=x">
      <img alt="${name}" src="https://f.nooncdn.com/p/${sku}.jpg">
      <div><span>EGP</span><strong>${now}</strong></div><div><s>EGP ${was}</s><span>20% Off</span></div>
    </a></div>`;
  const html = `<html><body>${card('N111A', 'Apple iPhone 16 128GB Black', '42,999', '52,000')}${card('N222B', 'Samsung Galaxy S25 Ultra', '55,500', '60,000')}<a href="/egypt-en/help/">Help</a></body></html>`;
  const out = parseCardProducts(html, 'https://www.noon.com/egypt-en/search/?q=iphone', /noon\.com\/egypt-(en|ar)\/.+\/p\/?$/);
  assert.equal(out.length, 2);
  assert.equal(out[0]!.storeSku, 'N111A');
  assert.equal(out[0]!.pricePiasters, 4299900);
  assert.equal(out[0]!.listPricePiasters, 5200000);
  assert.equal(out[0]!.title, 'Apple iPhone 16 128GB Black');
});

test('embedded __NEXT_DATA__ products (talabat-like)', () => {
  const data = { props: { pageProps: { items: [
    { id: 101, title: 'Juhayna Full Cream Milk 1L', price: 42.5, oldPrice: 45, image: 'https://img/1.jpg' },
    { id: 102, title: 'Eggs White 30 pcs', price: '210.00' },
    { id: 9, title: 'Banner', link: '/x' },
  ] } } };
  const html = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script>`;
  const out = parseEmbeddedProducts(html, 'https://www.talabat.com/egypt/grocery/1/x/dairy-eggs/eggs?aid=1');
  assert.equal(out.length, 2);
  assert.equal(out[0]!.pricePiasters, 4250);
  assert.equal(out[0]!.listPricePiasters, 4500);
  assert.equal(out[1]!.storeSku, '102');
});

test('DOM product page with h1 and price', () => {
  const html = `<main><div class="info"><h1>Toshiba Refrigerator 16 ft</h1><div class="price"><span>21,999 ج.م</span><del>24,500 ج.م</del></div></div></main>`;
  const p = parseDomProduct(html, 'https://www.elarabygroup.com/ar/toshiba-fridge-16.html');
  assert.equal(p?.pricePiasters, 2199900);
  assert.equal(p?.listPricePiasters, 2450000);
  assert.equal(p?.storeSku, 'toshiba-fridge-16');
});
