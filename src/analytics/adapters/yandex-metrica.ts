/**
 * Yandex Metrica adapter (CW-P43).
 * Session recording (webvisor) opens only on pages without a session and only if the settings allow it.
 * Input fields are masked before the counter starts.
 * Revoke: `disableYaCounter<id>` stops the counter, the script is removed.
 */
import type { VendorAdapter } from '../adapter';
import { maskInputFields } from '../mask';
import { clearVendorCookies, loadVendorScript, removeVendorScripts } from '../script';

const REAL_BASE = 'https://mc.yandex.ru';

type Ym = ((...args: unknown[]) => void) & { a?: unknown[]; l?: number };

export const yandexMetricaAdapter: VendorAdapter = {
  id: 'yandex-metrica',
  settingsKey: 'yandexMetrica',
  surfaces: ['public', 'authenticated'],
  purpose: 'analytics',
  scriptUrl: (s) => `${s.scriptBase ?? REAL_BASE}/metrika/tag.js`,
  map: (event, s, origin) =>
    event.name === 'page_view'
      ? [s.id, 'hit', `${origin}${event.route}`, { params: { event_id: event.event_id } }]
      : [
          s.id,
          'reachGoal',
          event.name,
          { event_id: event.event_id, page_path: event.route, ...event.params },
        ],
  connect(settings, { document, window, surface }) {
    const disable = `disableYaCounter${settings.id}`;
    window[disable] = false;
    if (typeof window['ym'] !== 'function') {
      const queue: Ym = Object.assign(
        function ym(..._args: unknown[]) {
          // eslint-disable-next-line prefer-rest-params
          (queue.a = queue.a ?? []).push(arguments);
        },
        { l: Date.now() },
      );
      window['ym'] = queue;
    }
    const call = (...args: readonly unknown[]) => (window['ym'] as Ym)(...args);
    const replay = surface === 'public' && settings.sessionReplay === true;
    const unmask = replay ? maskInputFields(document) : () => undefined;
    call(settings.id, 'init', {
      defer: true,
      webvisor: replay,
      clickmap: replay,
      trackLinks: false,
      accurateTrackBounce: false,
      trackHash: false,
    });
    loadVendorScript(document, 'yandex-metrica', yandexMetricaAdapter.scriptUrl(settings));
    let open = true;
    const origin = window.location.origin;
    return {
      send(event) {
        if (open) call(...yandexMetricaAdapter.map(event, settings, origin));
      },
      revoke() {
        if (!open) return;
        open = false;
        window[disable] = true;
        unmask();
        removeVendorScripts(document, 'yandex-metrica');
        clearVendorCookies(document, ['_ym']);
      },
    };
  },
};
