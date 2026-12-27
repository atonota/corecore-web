/**
 * Measurement public entry point (CW-P43, CW-P44, G-135).
 * Rules:
 * - Without explicit consent, no vendor code loads and no request leaves the browser.
 * - Every event carries a sanitized route template and a random UUID v4 `event_id`.
 * - Vendor account ids come from server or environment settings, never from repository source.
 */
export type { ConnectContext, VendorAdapter, VendorConnection } from './adapter';
export {
  GA4_LAYER,
  GOOGLE_ADS_LAYER,
  adrollAdapter,
  criteoAdapter,
  ga4Adapter,
  googleAdsAdapter,
  gtmAdapter,
  metaPixelAdapter,
  vendorAdapters,
  yandexMetricaAdapter,
} from './adapters';
export {
  resetAnalyticsForTests,
  startAnalytics,
  track,
  trackPageView,
  trackPurchase,
  type AnalyticsHandle,
  type PurchaseParams,
  type StartOptions,
} from './client';
export {
  CONSENT_STORAGE_KEY,
  VENDOR_IDS,
  VENDOR_PURPOSES,
  choicesForPurpose,
  hasConsentDecision,
  readConsent,
  saveConsent,
  savePurposeConsent,
  subscribeConsent,
  withdrawConsent,
  type ConsentChoices,
  type ConsentPurpose,
  type VendorId,
} from './consent';
export {
  EVENT_NAMES,
  createEvent,
  isRouteTemplate,
  randomEventId,
  type AnalyticsEvent,
  type EventName,
  type EventParams,
  type Surface,
} from './events';
export {
  ANALYTICS_SETTINGS_META,
  SETTINGS_KEYS,
  VENDOR_DESCRIPTORS,
  isAllowedScriptBase,
  parseAnalyticsSettings,
  readAnalyticsSettings,
  type AnalyticsSettings,
  type SettingsKey,
  type VendorDescriptor,
  type VendorSettings,
} from './settings';
