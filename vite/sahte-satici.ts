/**
 * Fake measurement vendor endpoints for e2e mode (CW-P43, CW-P44, G-135).
 * Active only when `config.mode === 'e2e'`. Never enters production bundles.
 *
 * Serves fake vendor scripts on the same origin under `/__sahte-satici/` so both Chromium and
 * WebKit service-worker requests reach this middleware cleanly. Hooks are idempotent across
 * consent revoke/re-grant cycles so queues and `.push` wrappers never double-fire.
 *
 * - `GET /__sahte-satici/...`: fake vendor scripts for Yandex Metrica, GA4, GTM, Google Ads,
 *   Meta Pixel, Criteo and AdRoll.
 * - `POST /__sahte-satici/collect`: records an event hit.
 * - `GET /__sahte-satici/kayit`: returns hits filtered by `sahte_satici_oturum` session cookie.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';

import type { Connect, Plugin } from 'vite';

export const FAKE_VENDOR_PATH = '/__sahte-satici';
export const FAKE_VENDOR_COOKIE = 'sahte_satici_oturum';

/** Fake vendor configuration injected into `VITE_OLCUM_AYARLARI` during e2e mode only. */
export const FAKE_VENDOR_SETTINGS = JSON.stringify({
  yandexMetrica: { id: 'sahte-ym-1', scriptBase: FAKE_VENDOR_PATH, sessionReplay: true },
  ga4: { id: 'sahte-ga4-1', scriptBase: FAKE_VENDOR_PATH },
  gtm: { id: 'sahte-gtm-1', scriptBase: FAKE_VENDOR_PATH },
  googleAds: { id: 'sahte-gads-1', scriptBase: FAKE_VENDOR_PATH },
  metaPixel: { id: 'sahte-meta-1', scriptBase: FAKE_VENDOR_PATH },
  criteo: { id: 'sahte-criteo-1', scriptBase: FAKE_VENDOR_PATH },
  adroll: { id: 'sahte-adroll-1', scriptBase: FAKE_VENDOR_PATH },
});

export interface FakeVendorHit {
  session: string;
  method: string;
  path: string;
  vendor?: string;
  event?: string;
  event_id?: string;
  conversion_id?: string;
  route?: string;
}

const SEND = `
var base = '${FAKE_VENDOR_PATH}';
function send(hit) {
  fetch(base + '/collect', { method: 'POST', body: JSON.stringify(hit), keepalive: true }).catch(function () {});
}
`;

const SCRIPTS: Record<string, string> = {
  '/metrika/tag.js': `(function () {${SEND}
function path(u) { try { return new URL(u, location.href).pathname; } catch (e) { return String(u); } }
var prev = window.ym;
var queue = (prev && prev.a) || [];
var seen = (prev && prev.__sahteSeen) || new WeakSet();
function handle(args) {
  if (!args || typeof args !== 'object' || seen.has(args)) return;
  seen.add(args);
  var id = args[0], method = args[1];
  if (window['disableYaCounter' + id]) return;
  if (method === 'hit') {
    var hitId = args[3] && args[3].params && args[3].params.event_id;
    send({
      vendor: 'yandex-metrica',
      event: 'page_view',
      route: path(args[2]),
      event_id: hitId,
      conversion_id: hitId
    });
  }
  if (method === 'reachGoal') {
    var goalParams = args[3] || {};
    send({
      vendor: 'yandex-metrica',
      event: args[2],
      route: goalParams.page_path,
      event_id: goalParams.event_id,
      conversion_id: goalParams.event_id
    });
  }
}
var next = function () { queue.push(arguments); handle(arguments); };
next.a = queue;
Object.defineProperty(next, '__sahteSeen', { value: seen });
window.ym = next;
Array.prototype.slice.call(queue).forEach(handle);
})();`,
  '/gtag/js': `(function () {${SEND}
var src = new URL(document.currentScript.src);
var name = src.searchParams.get('l') || 'dataLayer';
var id = src.searchParams.get('id') || '';
var vendor = name === 'atonotaGoogleAdsKatmani' ? 'google-ads' : 'ga4';
var layer = window[name] = window[name] || [];
layer.__sahteId = id;
if (layer.__sahteHooked) {
  Array.prototype.slice.call(layer).forEach(layer.__sahteHandle);
  return;
}
var seen = new WeakSet();
function handle(args) {
  if (!args || typeof args !== 'object' || seen.has(args)) return;
  seen.add(args);
  var currentId = layer.__sahteId || id;
  if (args[0] !== 'event' || window['ga-disable-' + currentId]) return;
  var p = args[2] || {};
  send({
    vendor: vendor,
    event: args[1],
    route: p.page_path,
    event_id: p.event_id,
    conversion_id: p.transaction_id || p.event_id
  });
}
Object.defineProperty(layer, '__sahteHooked', { value: true });
Object.defineProperty(layer, '__sahteHandle', { value: handle });
Array.prototype.slice.call(layer).forEach(handle);
var push = layer.push;
layer.push = function () {
  for (var i = 0; i < arguments.length; i += 1) handle(arguments[i]);
  return push.apply(layer, arguments);
};
})();`,
  '/gtm.js': `(function () {${SEND}
var layer = window.dataLayer = window.dataLayer || [];
if (layer.__sahteHooked) {
  Array.prototype.slice.call(layer).forEach(layer.__sahteHandle);
  return;
}
var seen = new WeakSet();
function handle(item) {
  if (!item || typeof item !== 'object' || seen.has(item)) return;
  seen.add(item);
  if (typeof item.event !== 'string' || item.event.indexOf('gtm.') === 0) return;
  send({
    vendor: 'gtm',
    event: item.event,
    route: item.page_path,
    event_id: item.event_id,
    conversion_id: item.event_id
  });
}
Object.defineProperty(layer, '__sahteHooked', { value: true });
Object.defineProperty(layer, '__sahteHandle', { value: handle });
Array.prototype.slice.call(layer).forEach(handle);
var push = layer.push;
layer.push = function () {
  for (var i = 0; i < arguments.length; i += 1) handle(arguments[i]);
  return push.apply(layer, arguments);
};
})();`,
  '/en_US/fbevents.js': `(function () {${SEND}
var fbq = window.fbq;
if (!fbq) return;
var q = fbq.queue = fbq.queue || [];
if (fbq.__sahteHooked) {
  Array.prototype.slice.call(q).forEach(fbq.__sahteHandle);
  return;
}
var seen = new WeakSet();
var pixelId = '';
var granted = true;
function mapName(raw) {
  if (raw === 'PageView') return 'page_view';
  if (raw === 'Purchase') return 'purchase';
  if (raw === 'CompleteRegistration') return 'sign_up';
  if (raw === 'StartTrial') return 'trial_started';
  return raw;
}
function handle(args) {
  if (!args || typeof args !== 'object' || seen.has(args)) return;
  seen.add(args);
  var cmd = args[0];
  if (cmd === 'consent') { granted = args[1] === 'grant'; return; }
  if (cmd === 'init') { pixelId = String(args[1] || ''); return; }
  if (cmd !== 'track' || !granted || (pixelId && window['atonotaMetaPixelDisable_' + pixelId])) return;
  var params = args[2] || {};
  var opts = args[3] || {};
  send({
    vendor: 'meta-pixel',
    event: mapName(String(args[1] || '')),
    route: params.page_path,
    event_id: opts.eventID,
    conversion_id: opts.eventID
  });
}
Object.defineProperty(fbq, '__sahteHooked', { value: true });
Object.defineProperty(fbq, '__sahteHandle', { value: handle });
Array.prototype.slice.call(q).forEach(handle);
fbq.callMethod = function () {
  q.push(arguments);
  handle(arguments);
};
})();`,
  '/js/ld/ld.js': `(function () {${SEND}
var q = window.criteo_q = window.criteo_q || [];
var initialAccount = new URL(document.currentScript.src).searchParams.get('a') || '';
if (initialAccount) q.__sahteAccount = initialAccount;
if (q.__sahteHooked) {
  Array.prototype.slice.call(q).forEach(q.__sahteHandle);
  return;
}
var seen = new WeakSet();
var consented = true;
function handle(item) {
  if (!item || typeof item !== 'object') return;
  if (Array.isArray(item)) { item.forEach(handle); return; }
  if (seen.has(item)) return;
  seen.add(item);
  if (item.event === 'setAccount') { q.__sahteAccount = String(item.account || q.__sahteAccount || ''); return; }
  if (item.event === 'setConsent') { consented = item.consent !== false; return; }
  var accountId = q.__sahteAccount || '';
  if (!consented || (accountId && window['atonotaCriteoDisable_' + accountId])) return;
  var ev = item.event === 'viewPage' ? 'page_view' : item.event === 'trackTransaction' ? 'purchase' : String(item.event || '');
  var cid = item.id || item.event_id;
  send({
    vendor: 'criteo',
    event: ev,
    route: item.page_path,
    event_id: item.event_id || cid,
    conversion_id: cid
  });
}
Object.defineProperty(q, '__sahteHooked', { value: true });
Object.defineProperty(q, '__sahteHandle', { value: handle });
Array.prototype.slice.call(q).forEach(handle);
var push = q.push;
q.push = function () {
  for (var i = 0; i < arguments.length; i += 1) handle(arguments[i]);
  return push.apply(q, arguments);
};
})();`,
  '/j/roundtrip.js': `(function () {${SEND}
var adroll = window.adroll = window.adroll || {};
var q = adroll._queue = adroll._queue || [];
if (q.__sahteHooked) {
  Array.prototype.slice.call(q).forEach(q.__sahteHandle);
  return;
}
var seen = new WeakSet();
function handle(entry) {
  if (!Array.isArray(entry) || seen.has(entry)) return;
  seen.add(entry);
  if (entry[0] !== 'track') return;
  var advId = window.adroll_adv_id || '';
  if (!advId || window.adroll_consent === false || window['atonotaAdrollDisable_' + advId]) return;
  var raw = String(entry[1] || '');
  var ev = raw === 'pageView' ? 'page_view' : raw;
  var p = entry[2] || {};
  var cid = p.order_id || p.conversion_id || p.event_id;
  send({
    vendor: 'adroll',
    event: ev,
    route: p.page_path,
    event_id: p.event_id || cid,
    conversion_id: cid
  });
}
Object.defineProperty(q, '__sahteHooked', { value: true });
Object.defineProperty(q, '__sahteHandle', { value: handle });
Array.prototype.slice.call(q).forEach(handle);
var push = q.push;
q.push = function () {
  for (var i = 0; i < arguments.length; i += 1) handle(arguments[i]);
  return push.apply(q, arguments);
};
})();`,
};

function sessionOf(request: IncomingMessage): string {
  const cookie = request.headers.cookie ?? '';
  const match = new RegExp(`(?:^|;\\s*)${FAKE_VENDOR_COOKIE}=([^;]+)`).exec(cookie);
  return match?.[1] ?? '';
}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let body = '';
    request.on('data', (chunk: Buffer) => {
      if (body.length < 4096) body += chunk.toString('utf8');
    });
    request.on('end', () => resolve(body));
  });
}

export function fakeVendorMiddleware(hits: FakeVendorHit[]): Connect.NextHandleFunction {
  return (request: IncomingMessage, response: ServerResponse, next: Connect.NextFunction) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (!url.pathname.startsWith(`${FAKE_VENDOR_PATH}/`)) {
      next();
      return;
    }
    const sub = url.pathname.slice(FAKE_VENDOR_PATH.length);
    const session = sessionOf(request);
    if (sub === '/kayit') {
      response.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      response.end(
        JSON.stringify(
          hits.filter((h) => !session || h.session === session),
          null,
          2,
        ),
      );
      return;
    }
    const record: FakeVendorHit = { session, method: request.method ?? 'GET', path: sub };
    if (sub === '/collect' && request.method === 'POST') {
      void readBody(request).then((body) => {
        try {
          const data = JSON.parse(body) as Record<string, unknown>;
          for (const key of ['vendor', 'event', 'event_id', 'conversion_id', 'route'] as const) {
            if (typeof data[key] === 'string') record[key] = data[key];
          }
        } catch {
          // Unreadable payload is still recorded as a raw hit.
        }
        hits.push(record);
        response.writeHead(204);
        response.end();
      });
      return;
    }
    hits.push(record);
    const script = SCRIPTS[sub];
    if (!script) {
      response.writeHead(404);
      response.end();
      return;
    }
    response.writeHead(200, {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    response.end(script);
  };
}

/** Vite plugin registering the fake vendor middleware in `e2e` mode only. */
export function fakeVendorPlugin(): Plugin {
  const hits: FakeVendorHit[] = [];
  let enabled = false;
  return {
    name: 'atonota-sahte-satici',
    configResolved(config) {
      enabled = config.mode === 'e2e';
    },
    configureServer(server) {
      if (enabled) server.middlewares.use(fakeVendorMiddleware(hits));
    },
    configurePreviewServer(server) {
      if (enabled) server.middlewares.use(fakeVendorMiddleware(hits));
    },
  };
}
