import { config } from '../config.ts';
import type { StoreAdapter } from './types.ts';

/**
 * Amazon.eg — use the OFFICIAL Amazon Creators API (the successor to PA-API 5),
 * available to approved Amazon Associates. Do not scrape Amazon: it violates the
 * Associates Operating Agreement and can get the affiliate account closed.
 *
 * Wire-up checklist (from the Creators API docs):
 *   1. Join Amazon Associates for amazon.eg and register for Creators API credentials.
 *   2. Exchange client id/secret for an access token, call the items lookup endpoint
 *      with up to 10 ASINs per request, marketplace = www.amazon.eg.
 *   3. Map the response into OfferSnapshot (price, list/saving price, availability, images).
 * Until credentials exist this adapter is disabled and the crawler skips Amazon offers.
 */
export const amazonAdapter: StoreAdapter = {
  code: 'amazon',
  ratePerMinute: 60, // ~1 request/second (each request = up to 10 ASINs)

  async fetchOffers() {
    if (!config.amazonCreators.clientId || !config.amazonCreators.clientSecret) {
      throw new Error('Amazon Creators API credentials are not configured (AMAZON_CREATORS_CLIENT_ID / _SECRET)');
    }
    throw new Error('Amazon Creators API client not implemented yet: add it once credentials are approved');
  },
};
