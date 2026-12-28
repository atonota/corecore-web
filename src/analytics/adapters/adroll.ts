/**
 * AdRoll Pixel adapter (CW-P44, G-135).
 * Maps `purchase` to `adroll.track('purchase', { order_id: event.event_id, ... })` with a random UUID.
 */
import type { VendorAdapter } from '../adapter';
import type { AnalyticsEvent } from '../events';
import { clearVendorCookies, loadVendorScript, removeVendorScripts } from '../script';
import type { VendorSettings } from '../settings';

const REAL_BASE = 'https://s.adroll.com';

interface AdrollStub {
  _queue: unknown[][];
  track(eventName: string, payload: Record<string, unknown>): void;
}

function ensureAdroll(win: Window & Record<string, unknown>): AdrollStub {
  const existing = win['adroll'] as Partial<AdrollStub> | undefined;
  if (existing && typeof existing.track === 'function' && Array.isArray(existing._queue)) {
    return existing as AdrollStub;
  }
  const queue: unknown[][] = Array.isArray(existing?._queue) ? existing._queue : [];
  const stub: AdrollStub = {
    _queue: queue,
    track(eventName, payload) {
      queue.push(['track', eventName, payload]);
    },
  };
  win['adroll'] = stub;
  return stub;
}

function mapAdroll(event: AnalyticsEvent): readonly [string, Record<string, unknown>] {
  if (event.name === 'page_view') {
    return ['pageView', { event_id: event.event_id, page_path: event.route }];
  }
  if (event.name === 'purchase') {
    return [
      'purchase',
      {
        order_id: event.event_id,
        event_id: event.event_id,
        page_path: event.route,
        ...(event.params.value !== undefined ? { conversion_value: event.params.value } : {}),
        ...(event.params.currency ? { currency: event.params.currency } : {}),
        ...(event.params.plan ? { plan: event.params.plan } : {}),
      },
    ];
  }
  return [
    event.name,
    {
      conversion_id: event.event_id,
      event_id: event.event_id,
      page_path: event.route,
      ...event.params,
    },
  ];
}

export const adrollAdapter: VendorAdapter = {
  id: 'adroll',
  settingsKey: 'adroll',
  surfaces: ['public', 'authenticated'],
  purpose: 'marketing',
  scriptUrl: (s: VendorSettings) => `${s.scriptBase ?? REAL_BASE}/j/roundtrip.js`,
  map: (event) => mapAdroll(event),
  connect(settings, { document, window }) {
    const disableKey = `atonotaAdrollDisable_${settings.id}`;
    window[disableKey] = false;
    window['adroll_adv_id'] = settings.id;
    window['adroll_pix_id'] = settings.pixelId ?? settings.id;
    window['adroll_version'] = '2.0';
    window['adroll_consent'] = true;
    const adroll = ensureAdroll(window);
    loadVendorScript(document, 'adroll', adrollAdapter.scriptUrl(settings));
    let open = true;
    return {
      send(event) {
        if (!open) return;
        const [name, payload] = mapAdroll(event);
        adroll.track(name, payload);
      },
      revoke() {
        if (!open) return;
        open = false;
        window['adroll_consent'] = false;
        window[disableKey] = true;
        adroll._queue.length = 0;
        Reflect.deleteProperty(window, 'adroll_adv_id');
        Reflect.deleteProperty(window, 'adroll_pix_id');
        removeVendorScripts(document, 'adroll');
        clearVendorCookies(document, ['__adroll', '__ar_v4']);
      },
    };
  },
};
