import type { VendorAdapter } from '../adapter';

import { adrollAdapter } from './adroll';
import { criteoAdapter } from './criteo';
import { GOOGLE_ADS_LAYER, googleAdsAdapter } from './google-ads';
import { metaPixelAdapter } from './meta-pixel';

export { GOOGLE_ADS_LAYER, adrollAdapter, criteoAdapter, googleAdsAdapter, metaPixelAdapter };

/** Advertising measurement adapters in display order. */
export const vendorAdapters: readonly VendorAdapter[] = [
  googleAdsAdapter,
  metaPixelAdapter,
  criteoAdapter,
  adrollAdapter,
];
