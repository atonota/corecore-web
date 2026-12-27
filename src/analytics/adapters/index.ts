import type { VendorAdapter } from '../adapter';

import { ga4Adapter } from './ga4';
import { gtmAdapter } from './gtm';
import { yandexMetricaAdapter } from './yandex-metrica';

export { ga4Adapter, gtmAdapter, yandexMetricaAdapter };

/** The adapters, in the order shown on the consent screen. */
export const vendorAdapters: readonly VendorAdapter[] = [
  yandexMetricaAdapter,
  ga4Adapter,
  gtmAdapter,
];
