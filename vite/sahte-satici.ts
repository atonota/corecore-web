/**
 * Fake measurement vendor (CW-P43). It runs only in e2e mode: `npm run dev:e2e` and the e2e preview.
 * The production build and server never contain it. No real vendor account is used.
 *
 * The vendor is on the panel's own origin under `/__sahte-satici/`. So the request passes the mock
 * server's worker and reaches this server in Chromium and WebKit alike.
 *
 * - `GET /__sahte-satici/metrika/tag.js`, `/gtag/js`, `/gtm.js`: fake vendor scripts. They read the
 *   same queues as the real scripts and send every event to `/collect`.
 * - `POST /__sahte-satici/collect`: records an event.
 * - `GET /__sahte-satici/kayit`: the record. With the `sahte_satici_oturum` cookie, only that
 *   browser's record is returned, so parallel tests do not mix.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';

import type { Connect, Plugin } from 'vite';

export const FAKE_VENDOR_PATH = '/__sahte-satici';
export const FAKE_VENDOR_COOKIE = 'sahte_satici_oturum';

/** e2e settings. The ids are fake and belong to no account. */
export const FAKE_VENDOR_SETTINGS = JSON.stringify({
  yandexMetrica: { id: 'sahte-ym-1', scriptBase: FAKE_VENDOR_PATH, sessionReplay: true },
  ga4: { id: 'sahte-ga4-1', scriptBase: FAKE_VENDOR_PATH },
  gtm: { id: 'sahte-gtm-1', scriptBase: FAKE_VENDOR_PATH },
});

export interface FakeVendorHit {
  session: string;
  method: string;
  path: string;
  vendor?: string;
  event?: string;
  event_id?: string;
  route?: string;
}

/** Shared browser part: sends a hit unless the vendor was disabled. */
const SEND = `
var base = new URL(document.currentScript.src).pathname.replace(/\\/(metrika\\/tag\\.js|gtag\\/js|gtm\\.js)$/, '');
function send(hit) {
  fetch(base + '/collect', { method: 'POST', body: JSON.stringify(hit), keepalive: true }).catch(function () {});
}
function path(u) { try { return new URL(u, location.href).pathname; } catch (e) { return String(u); } }
`;

const SCRIPTS: Record<string, string> = {
  '/metrika/tag.js': `(function () {${SEND}
var queue = (window.ym && window.ym.a) || [];
function handle(args) {
  var id = args[0], method = args[1];
  if (window['disableYaCounter' + id]) return;
  if (method === 'hit') send({ vendor: 'yandex-metrica', event: 'page_view', route: path(args[2]), event_id: args[3] && args[3].params && args[3].params.event_id });
  if (method === 'reachGoal') send({ vendor: 'yandex-metrica', event: args[2], route: args[3] && args[3].page_path, event_id: args[3] && args[3].event_id });
}
window.ym = function () { handle(arguments); };
queue.forEach(handle);
})();`,
  '/gtag/js': `(function () {${SEND}
var name = new URL(document.currentScript.src).searchParams.get('l') || 'dataLayer';
var id = new URL(document.currentScript.src).searchParams.get('id');
var layer = window[name] = window[name] || [];
function handle(args) {
  if (!args || args[0] !== 'event' || window['ga-disable-' + id]) return;
  var p = args[2] || {};
  send({ vendor: 'ga4', event: args[1], route: p.page_path, event_id: p.event_id });
}
Array.prototype.slice.call(layer).forEach(handle);
var push = layer.push;
layer.push = function (item) { handle(item); return push.apply(layer, arguments); };
})();`,
  '/gtm.js': `(function () {${SEND}
var layer = window.dataLayer = window.dataLayer || [];
function handle(item) {
  if (!item || typeof item.event !== 'string' || item.event.indexOf('gtm.') === 0) return;
  send({ vendor: 'gtm', event: item.event, route: item.page_path, event_id: item.event_id });
}
Array.prototype.slice.call(layer).forEach(handle);
var push = layer.push;
layer.push = function (item) { handle(item); return push.apply(layer, arguments); };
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
          for (const key of ['vendor', 'event', 'event_id', 'route'] as const) {
            if (typeof data[key] === 'string') record[key] = data[key];
          }
        } catch {
          // An unreadable body is still a request to the vendor. It is recorded as is.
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

/** Plugin: the fake vendor in e2e mode only. */
export function fakeVendorPlugin(): Plugin {
  const hits: FakeVendorHit[] = [];
  let on = false;
  return {
    name: 'atonota-sahte-satici',
    configResolved(config) {
      on = config.mode === 'e2e';
    },
    configureServer(server) {
      if (on) server.middlewares.use(fakeVendorMiddleware(hits));
    },
    configurePreviewServer(server) {
      if (on) server.middlewares.use(fakeVendorMiddleware(hits));
    },
  };
}
