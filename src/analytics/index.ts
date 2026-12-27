/**
 * Measurement (CW-P43, G-135). Screens import only from here.
 * Rules:
 * - Without consent no vendor code loads and no request leaves the browser.
 * - Events carry a route template and a random `event_id`.
 * - Vendor ids come from the tenant or platform settings, never from the repository.
 */
export type { ConnectContext, ConsentPurpose, VendorAdapter, VendorConnection } from './adapter';
export { ga4Adapter, gtmAdapter, vendorAdapters, yandexMetricaAdapter } from './adapters';
export {
  resetAnalyticsForTests,
  startAnalytics,
  track,
  trackPageView,
  type AnalyticsHandle,
} from './client';
export {
  CONSENT_STORAGE_KEY,
  VENDOR_IDS,
  hasConsentDecision,
  readConsent,
  saveConsent,
  subscribeConsent,
  withdrawConsent,
  type ConsentChoices,
  type VendorId,
} from './consent';
export {
  EVENT_NAMES,
  createEvent,
  isRouteTemplate,
  type AnalyticsEvent,
  type EventName,
  type Surface,
} from './events';
export {
  ANALYTICS_SETTINGS_META,
  SETTINGS_KEYS,
  parseAnalyticsSettings,
  readAnalyticsSettings,
  type AnalyticsSettings,
  type VendorSettings,
} from './settings';
