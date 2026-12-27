/**
 * Meta Pixel adapter (CW-P44, G-135).
 * Disables automatic history tracking so raw document addresses never leave the browser.
 * Passes the random `event.event_id` in the fourth `{ eventID }` deduplication option.
 */
import type { VendorAdapter } from '../adapter';
import type { EventName } from '../events';
import { clearVendorCookies, loadVendorScript, removeVendorScripts } from '../script';
import type { VendorSettings } from '../settings';

const REAL_BASE = 'https://connect.facebook.net';

const META_EVENTS: Readonly<Record<EventName, string>> = {
  page_view: 'PageView',
  sign_up: 'CompleteRegistration',
  trial_started: 'StartTrial',
  purchase: 'Purchase',
};

type Fbq = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue: unknown[];
  push?: unknown;
  loaded?: boolean;
  version?: string;
  disablePushState?: boolean;
};

function ensureFbq(win: Window & Record<string, unknown>): Fbq {
  const existing = win['fbq'];
  if (typeof existing === 'function') {
    const fn = existing as Fbq;
    fn.disablePushState = true;
    fn.queue ??= [];
    return fn;
  }
  const queue: unknown[] = [];
  const fbq = Object.assign(
    function fbqCall(..._args: unknown[]) {
      if (typeof fbq.callMethod === 'function') {
        // eslint-disable-next-line prefer-rest-params
        fbq.callMethod(...Array.from(arguments));
      } else {
        // eslint-disable-next-line prefer-rest-params
        queue.push(arguments);
      }
    },
    {
      queue,
      loaded: true,
      version: '2.0',
      disablePushState: true,
    },
  ) as Fbq;
  fbq.push = fbq;
  win['fbq'] = fbq;
  win['_fbq'] ??= fbq;
  return fbq;
}

export const metaPixelAdapter: VendorAdapter = {
  id: 'meta-pixel',
  settingsKey: 'metaPixel',
  surfaces: ['public', 'authenticated'],
  purpose: 'marketing',
  scriptUrl: (s: VendorSettings) => `${s.scriptBase ?? REAL_BASE}/en_US/fbevents.js`,
  map: (event) => [
    'track',
    META_EVENTS[event.name],
    { page_path: event.route, ...event.params },
    { eventID: event.event_id },
  ],
  connect(settings, { document, window }) {
    const disableKey = `atonotaMetaPixelDisable_${settings.id}`;
    window[disableKey] = false;
    const fbq = ensureFbq(window);
    fbq('consent', 'grant');
    fbq('init', settings.id);
    loadVendorScript(document, 'meta-pixel', metaPixelAdapter.scriptUrl(settings));
    let open = true;
    const origin = window.location.origin;
    return {
      send(event) {
        if (open) fbq(...metaPixelAdapter.map(event, settings, origin));
      },
      revoke() {
        if (!open) return;
        open = false;
        window[disableKey] = true;
        fbq('consent', 'revoke');
        fbq.queue.length = 0;
        removeVendorScripts(document, 'meta-pixel');
        clearVendorCookies(document, ['_fbp', '_fbc']);
      },
    };
  },
};
