/**
 * GA4 adapter (CW-P43). It uses gtag.js with its own data layer (`l` parameter).
 * So GA4 calls never mix with a GTM container's `dataLayer`.
 * Revoke: `ga-disable-<id>` stops GA4 sending; consent mode turns to "denied".
 */
import type { VendorAdapter } from '../adapter';
import type { AnalyticsEvent } from '../events';
import { clearVendorCookies, loadVendorScript, removeVendorScripts } from '../script';
import type { VendorSettings } from '../settings';

export const GA4_LAYER = 'atonotaGa4Katmani';
const REAL_BASE = 'https://www.googletagmanager.com';

function params(event: AnalyticsEvent, origin: string): Record<string, unknown> {
  return {
    event_id: event.event_id,
    page_path: event.route,
    page_location: `${origin}${event.route}`,
    ...event.params,
  };
}

export const ga4Adapter: VendorAdapter = {
  id: 'ga4',
  settingsKey: 'ga4',
  surfaces: ['public', 'authenticated'],
  purpose: 'analytics',
  scriptUrl: (s: VendorSettings) =>
    `${s.scriptBase ?? REAL_BASE}/gtag/js?id=${encodeURIComponent(s.id)}&l=${GA4_LAYER}`,
  map: (event, _s, origin) => ['event', event.name, params(event, origin)],
  connect(settings, { document, window }) {
    const disable = `ga-disable-${settings.id}`;
    window[disable] = false;
    const layer = (window[GA4_LAYER] ??= []) as unknown[];
    // gtag.js reads only `arguments` objects, so the standard gtag function is kept.
    const gtag = function gtag(..._args: unknown[]) {
      // eslint-disable-next-line prefer-rest-params
      layer.push(arguments);
    };
    gtag('consent', 'default', {
      analytics_storage: 'granted',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    });
    gtag('js', new Date());
    gtag('config', settings.id, { send_page_view: false });
    loadVendorScript(document, 'ga4', ga4Adapter.scriptUrl(settings));
    let open = true;
    const origin = window.location.origin;
    return {
      send(event) {
        if (open) gtag(...ga4Adapter.map(event, settings, origin));
      },
      revoke() {
        if (!open) return;
        open = false;
        gtag('consent', 'update', { analytics_storage: 'denied' });
        window[disable] = true;
        removeVendorScripts(document, 'ga4');
        clearVendorCookies(document, ['_ga']);
      },
    };
  },
};
