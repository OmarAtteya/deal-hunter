import { config } from '../config.ts';

/**
 * Public links always go through our redirect (/go/:offerId), never straight to the store:
 * clicks get logged and the affiliate tag can change later without breaking old Telegram posts.
 */
export function goLink(offerId: number, src: 'tg_channel' | 'tg_alert' | 'web', dealId?: number): string {
  const u = new URL(`${config.siteUrl}/go/${offerId}`);
  u.searchParams.set('src', src);
  if (dealId) u.searchParams.set('deal', String(dealId));
  return u.toString();
}

/**
 * Used by the API's /go handler: fill the store's affiliate_url_template.
 * Placeholders: {url} (encoded clean URL), {sku}, {tag}, {sub_id}
 */
export function buildAffiliateUrl(opts: {
  storeCode: string; template: string | null; url: string; sku: string; tag?: string | null; subId?: string;
}): string {
  const tag = opts.tag ?? config.affiliate[opts.storeCode];
  if (!opts.template || !tag) return opts.url; // no affiliate setup yet -> plain link, never a broken one
  return opts.template
    .replaceAll('{url}', encodeURIComponent(opts.url))
    .replaceAll('{sku}', encodeURIComponent(opts.sku))
    .replaceAll('{tag}', encodeURIComponent(tag))
    .replaceAll('{sub_id}', encodeURIComponent(opts.subId ?? ''));
}
