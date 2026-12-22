import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSchemaProducts, extractProductLinks } from '../src/adapters/schemaorg.ts';
import { normalizeTitle, guessCategory } from '../src/engine/match.ts';

const PDP = `<html><head>
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"BreadcrumbList"},{
  "@type":"Product","name":"Samsung Galaxy A55 5G 256GB","sku":"SM-A556E","gtin13":"8806095467528",
  "brand":{"@type":"Brand","name":"Samsung"},"image":["/media/a55.jpg"],
  "aggregateRating":{"ratingValue":"4.6","reviewCount":"212"},
  "offers":{"@type":"Offer","price":"18999.00","priceCurrency":"EGP","availability":"https://schema.org/InStock",
    "priceSpecification":[{"@type":"UnitPriceSpecification","priceType":"https://schema.org/StrikethroughPrice","price":24999}]}}]}
</script></head><body></body></html>`;

test('schema.org Product JSON-LD -> snapshot', () => {
  const [p] = parseSchemaProducts(PDP, 'https://btech.com/ar/samsung-a55.html');
  assert.ok(p);
  assert.equal(p.storeSku, 'SM-A556E');
  assert.equal(p.pricePiasters, 1_899_900);
  assert.equal(p.listPricePiasters, 2_499_900);
  assert.equal(p.stock, 'in_stock');
  assert.equal(p.gtin, '8806095467528');
  assert.equal(p.brand, 'Samsung');
  assert.equal(p.imageUrl, 'https://btech.com/media/a55.jpg');
  assert.equal(p.rating, 4.6);
});

test('ignores non-EGP prices and falls back to Open Graph meta', () => {
  const usd = PDP.replace('"EGP"', '"USD"');
  assert.equal(parseSchemaProducts(usd, 'https://x.test/p').length, 0);
  const og = `<meta property="og:title" content="DeFacto Jacket"><meta property="product:price:amount" content="1,299.00">
              <meta property="product:price:currency" content="EGP"><meta property="product:retailer_item_id" content="Z1234">`;
  const [p] = parseSchemaProducts(og, 'https://www.defacto.com.eg/jacket-123456');
  assert.equal(p?.pricePiasters, 129_900);
  assert.equal(p?.storeSku, 'Z1234');
});

test('listing pages: product links filtered by store pattern', () => {
  const html = `<a href="/ar/iphone-16.html?utm=1">x</a><a href="/ar/blog/post">y</a><a href="https://2b.com.eg/ar/tv-55.html#reviews">z</a>`;
  assert.deepEqual(extractProductLinks(html, 'https://2b.com.eg/ar/offers.html', /2b\.com\.eg\/ar\/[^/?#]+\.html$/),
    ['https://2b.com.eg/ar/iphone-16.html', 'https://2b.com.eg/ar/tv-55.html']);
});

test('title normalization makes store titles comparable', () => {
  assert.equal(normalizeTitle('آيفون 16 برو - 256 جيجا (أصلي) شحن مجاني'), 'ايفون 16 برو 256gb');
  assert.equal(normalizeTitle('iPhone 16 Pro 256 GB - NEW'), 'iphone 16 pro 256gb');
});

test('category guess', () => {
  assert.equal(guessCategory('سماعة سوني لاسلكية'), 'mobiles-electronics');
  assert.equal(guessCategory('غسالة فريش 8 كيلو'), 'home-appliances');
  assert.equal(guessCategory('Nescafe Gold 200g'), 'supermarket');
  assert.equal(guessCategory('شيء غريب'), null);
});

test('microdata fallback', () => {
  const html = `<div itemscope itemtype="https://schema.org/Product"><h1 itemprop="name">Tornado AC 1.5HP</h1>
    <meta itemprop="sku" content="TH-C12"><div itemprop="offers" itemscope itemtype="https://schema.org/Offer">
    <span itemprop="price" content="28999.00">28,999</span><meta itemprop="priceCurrency" content="EGP">
    <link itemprop="availability" href="https://schema.org/InStock"></div></div>`;
  const [p] = parseSchemaProducts(html, 'https://www.elarabygroup.com/ar/tornado-ac');
  assert.equal(p?.pricePiasters, 2_899_900);
  assert.equal(p?.storeSku, 'TH-C12');
  assert.equal(p?.stock, 'in_stock');
});

test('Magento 2 price box fallback (product pages only)', () => {
  const pdp = `<body class="catalog-product-view"><div class="product-info-main"><h1 class="page-title"><span>Tornado Split AC 1.5 HP</span></h1>
    <span data-price-amount="28999" data-price-type="finalPrice">28,999</span><span data-price-amount="35999" data-price-type="oldPrice"></span>
    <input name="product" value="7781"></div></body>`;
  const [p] = parseSchemaProducts(pdp, 'https://www.rayashop.com/ar/tornado-ac.html');
  assert.equal(p?.pricePiasters, 2_899_900);
  assert.equal(p?.listPricePiasters, 3_599_900);
  assert.equal(p?.storeSku, '7781');
  const category = `<body class="catalog-category-view"><span data-price-amount="999" data-price-type="finalPrice"></span></body>`;
  assert.equal(parseSchemaProducts(category, 'https://www.rayashop.com/ar/tvs.html').length, 0);
});
