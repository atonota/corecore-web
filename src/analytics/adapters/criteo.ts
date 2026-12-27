/**
 * Criteo OneTag adapter (CW-P44, G-135).
 * Maps `purchase` to `trackTransaction` with `id: event.event_id` (random UUID, never a document name).
 */
import type { VendorAdapter } from '../adapter';
import type { AnalyticsEvent } from '../events';
import { clearVendorCookies, loadVendorScript, removeVendorScripts } from '../script';
import type { VendorSettings } from '../settings';

const REAL_BASE = 'https://dynamic.criteo.com';

function mapCriteoEvent(event: AnalyticsEvent): Record<string, unknown> {
  if (event.name === 'page_view') {
    return {
      event: 'viewPage',
      event_id: event.event_id,
      page_path: event.route,
    };
  }
  if (event.name === 'purchase') {
    return {
      event: 'trackTransaction',
      id: event.event_id,
      event_id: event.event_id,
      page_path: event.route,
      ...(event.params.currency ? { currency: event.params.currency } : {}),
      item: [
        {
          id: event.params.plan ?? 'plan',
          price: event.params.value ?? 0,
          quantity: 1,
        },
      ],
    };
  }
  return {
    event: event.name,
    id: event.event_id,
    event_id: event.event_id,
    page_path: event.route,
    ...event.params,
  };
}

export const criteoAdapter: VendorAdapter = {
  id: 'criteo',
  settingsKey: 'criteo',
  surfaces: ['public', 'authenticated'],
  purpose: 'marketing',
  scriptUrl: (s: VendorSettings) =>
    `${s.scriptBase ?? REAL_BASE}/js/ld/ld.js?a=${encodeURIComponent(s.id)}`,
  map: (event, settings) => [{ event: 'setAccount', account: settings.id }, mapCriteoEvent(event)],
  connect(settings, { document, window }) {
    const disableKey = `atonotaCriteoDisable_${settings.id}`;
    window[disableKey] = false;
    const queue = (window['criteo_q'] ??= []) as unknown[];
    queue.push(
      { event: 'setAccount', account: settings.id },
      { event: 'setConsent', consent: true },
    );
    loadVendorScript(document, 'criteo', criteoAdapter.scriptUrl(settings));
    let open = true;
    const origin = window.location.origin;
    return {
      send(event) {
        if (open) queue.push(...criteoAdapter.map(event, settings, origin));
      },
      revoke() {
        if (!open) return;
        open = false;
        queue.push(
          { event: 'setAccount', account: settings.id },
          { event: 'setConsent', consent: false },
        );
        window[disableKey] = true;
        queue.length = 0;
        removeVendorScripts(document, 'criteo');
        clearVendorCookies(document, ['cto_bundle', 'cto_bidid', 'cto_optout']);
      },
    };
  },
};
