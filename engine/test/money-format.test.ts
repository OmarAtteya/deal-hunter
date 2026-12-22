import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePrice, egp } from '../src/lib/money.ts';
import { formatDealMessage } from '../src/telegram/format.ts';
import { buildAffiliateUrl } from '../src/lib/affiliate.ts';

test('parsePrice handles Egyptian store formats', () => {
  assert.equal(parsePrice('EGP 12,499.00'), 1_249_900);
  assert.equal(parsePrice('12.499 جنيه'), 1_249_900);
  assert.equal(parsePrice('١٢٬٤٩٩ ج.م'), 1_249_900);
  assert.equal(parsePrice('EGP 1,299'), 129_900);
  assert.equal(parsePrice('649.50'), 64_950);
  assert.equal(parsePrice('غير متوفر'), null);
  assert.equal(egp(1_249_900), '12,499');
});

test('deal message: HTML-escaped, honest discount line, buttons, caption limit', () => {
  const p = formatDealMessage({
    title: 'Sony <WH-1000XM5> & case ' + 'x'.repeat(2000),
    storeCode: 'amazon', storeNameAr: 'أمازون', categoryTag: 'موبايلات',
    imageUrl: 'https://cdn.example/x.jpg',
    price: 15_999_00, listPrice: 32_000_00, referencePrice: 21_999_00, previousPrice: 21_999_00,
    realDiscountPct: 27, storeDiscountPct: 50, isAllTimeLow: true, isPriceErrorSuspected: false,
    type: 'big_discount', shipping: 0, buyUrl: 'https://dealhunter.eg/go/1', compareUrl: 'https://dealhunter.eg/p/x',
  });
  assert.ok(p.text.length <= 1024, `caption is ${p.text.length} chars`);
  assert.ok(p.text.includes('&lt;WH-1000XM5&gt; &amp;'));
  assert.ok(p.text.includes('<s>32,000 ج.م</s>'));
  assert.ok(p.text.includes('الخصم الحقيقي'));
  assert.ok(p.text.includes('شحن مجاني'));
  assert.equal(p.buttons[0]![0]!.url, 'https://dealhunter.eg/go/1');
});

test('affiliate url template', () => {
  assert.equal(
    buildAffiliateUrl({ storeCode: 'amazon', template: 'https://www.amazon.eg/dp/{sku}?tag={tag}', url: 'https://www.amazon.eg/dp/B0C', sku: 'B0C', tag: 'dh-21' }),
    'https://www.amazon.eg/dp/B0C?tag=dh-21');
  assert.equal(buildAffiliateUrl({ storeCode: 'noon', template: null, url: 'https://noon.com/x', sku: 'N1', tag: null }), 'https://noon.com/x');
});
