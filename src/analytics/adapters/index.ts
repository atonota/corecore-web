import type { VendorAdapter } from '../adapter';

import { adrollAdapter } from './adroll';
import { criteoAdapter } from './criteo';
import { GA4_LAYER, ga4Adapter } from './ga4';
import { GOOGLE_ADS_LAYER, googleAdsAdapter } from './google-ads';
import { gtmAdapter } from './gtm';
import { metaPixelAdapter } from './meta-pixel';
import { yandexMetricaAdapter } from './yandex-metrica';

export {
  GA4_LAYER,
  GOOGLE_ADS_LAYER,
  adrollAdapter,
  criteoAdapter,
  ga4Adapter,
  googleAdsAdapter,
  gtmAdapter,
  metaPixelAdapter,
  yandexMetricaAdapter,
};

/** Measurement vendor adapters in display order. */
export const vendorAdapters: readonly VendorAdapter[] = [
  yandexMetricaAdapter,
  ga4Adapter,
  gtmAdapter,
  googleAdsAdapter,
  metaPixelAdapter,
  criteoAdapter,
  adrollAdapter,
];
