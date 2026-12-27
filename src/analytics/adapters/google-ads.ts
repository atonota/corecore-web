/**
 * Google Ads adapter (CW-P44, G-135).
 * Uses `gtag.js` with an isolated data layer (`atonotaGoogleAdsKatmani`) so it never collides with GTM or GA4.
 * Every conversion carries the random `event.event_id` as `transaction_id`, never a document name.
 */
import type { VendorAdapter } from '../adapter';
import type { AnalyticsEvent } from '../events';
import { clearVendorCookies, loadVendorScript, removeVendorScripts } from '../script';
import type { VendorSettings } from '../settings';

export const GOOGLE_ADS_LAYER = 'atonotaGoogleAdsKatmani';
const REAL_BASE = 'https://www.googletagmanager.com';

function sendTo(settings: VendorSettings): string {
  return settings.conversionLabel ? `${settings.id}/${settings.conversionLabel}` : settings.id;
}

function buildPayload(
  event: AnalyticsEvent,
  settings: VendorSettings,
  origin: string,
): Record<string, unknown> {
  return {
    send_to: sendTo(settings),
    transaction_id: event.event_id,
    event_id: event.event_id,
    page_path: event.route,
    page_location: `${origin}${event.route}`,
    ...event.params,
  };
}

export const googleAdsAdapter: VendorAdapter = {
  id: 'google-ads',
  settingsKey: 'googleAds',
  surfaces: ['public', 'authenticated'],
  purpose: 'marketing',
  scriptUrl: (s: VendorSettings) =>
    `${s.scriptBase ?? REAL_BASE}/gtag/js?id=${encodeURIComponent(s.id)}&l=${GOOGLE_ADS_LAYER}`,
  map: (event, settings, origin) => ['event', event.name, buildPayload(event, settings, origin)],
  connect(settings, { document, window }) {
    const disableKey = `ga-disable-${settings.id}`;
    window[disableKey] = false;
    const layer = (window[GOOGLE_ADS_LAYER] ??= []) as unknown[];
    const gtag = function gtag(..._args: unknown[]) {
      // eslint-disable-next-line prefer-rest-params
      layer.push(arguments);
    };
    gtag('consent', 'default', {
      ad_storage: 'granted',
      ad_user_data: 'granted',
      ad_personalization: 'granted',
      analytics_storage: 'denied',
    });
    gtag('consent', 'update', {
      ad_storage: 'granted',
      ad_user_data: 'granted',
      ad_personalization: 'granted',
    });
    gtag('js', new Date());
    gtag('config', settings.id, { send_page_view: false });
    loadVendorScript(document, 'google-ads', googleAdsAdapter.scriptUrl(settings));
    let open = true;
    const origin = window.location.origin;
    return {
      send(event) {
        if (open) gtag(...googleAdsAdapter.map(event, settings, origin));
      },
      revoke() {
        if (!open) return;
        open = false;
        gtag('consent', 'update', {
          ad_storage: 'denied',
          ad_user_data: 'denied',
          ad_personalization: 'denied',
        });
        window[disableKey] = true;
        layer.length = 0;
        removeVendorScripts(document, 'google-ads');
        clearVendorCookies(document, ['_gcl', '_gac']);
      },
    };
  },
};
