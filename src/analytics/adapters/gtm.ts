/**
 * GTM adapter (CW-P43). It loads the tenant's own container.
 * The container runs only on pages without a session: a tenant tag never sees panel data.
 * Revoke: consent mode turns to "denied", no further event is pushed, the script is removed.
 */
import type { VendorAdapter } from '../adapter';
import { clearVendorCookies, loadVendorScript, removeVendorScripts } from '../script';

const REAL_BASE = 'https://www.googletagmanager.com';

export const gtmAdapter: VendorAdapter = {
  id: 'gtm',
  settingsKey: 'gtm',
  surfaces: ['public'],
  purpose: 'marketing',
  scriptUrl: (s) => `${s.scriptBase ?? REAL_BASE}/gtm.js?id=${encodeURIComponent(s.id)}`,
  map: (event) => [
    { event: event.name, event_id: event.event_id, page_path: event.route, ...event.params },
  ],
  connect(settings, { document, window, surface }) {
    if (!gtmAdapter.surfaces.includes(surface)) throw new Error('GTM oturumlu sayfada yüklenmez.');
    const layer = (window['dataLayer'] ??= []) as unknown[];
    const gtag = function gtag(..._args: unknown[]) {
      // eslint-disable-next-line prefer-rest-params
      layer.push(arguments);
    };
    gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'granted' });
    layer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
    loadVendorScript(document, 'gtm', gtmAdapter.scriptUrl(settings));
    let open = true;
    return {
      send(event) {
        if (open) layer.push(...gtmAdapter.map(event, settings, ''));
      },
      revoke() {
        if (!open) return;
        open = false;
        gtag('consent', 'update', { analytics_storage: 'denied', ad_storage: 'denied' });
        removeVendorScripts(document, 'gtm');
        clearVendorCookies(document, ['_ga', '_gcl']);
      },
    };
  },
};
