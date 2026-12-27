/**
 * CW-P43: measurement event bus and the first three vendor adapters (G-135).
 * The tests use a fake vendor address. No real vendor account is used.
 * The tests call the product entry points: `startAnalytics`, `trackPageView`, `track` and the consent store.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  ANALYTICS_SETTINGS_META,
  EVENT_NAMES,
  createEvent,
  ga4Adapter,
  gtmAdapter,
  readAnalyticsSettings,
  readConsent,
  resetAnalyticsForTests,
  saveConsent,
  startAnalytics,
  track,
  trackPageView,
  vendorAdapters,
  withdrawConsent,
  yandexMetricaAdapter,
  type AnalyticsSettings,
} from '@/analytics';

const FAKE = '/__sahte-satici';
const SETTINGS: AnalyticsSettings = {
  yandexMetrica: { id: 'sahte-ym-1', scriptBase: FAKE, sessionReplay: true },
  ga4: { id: 'sahte-ga4-1', scriptBase: FAKE },
  gtm: { id: 'sahte-gtm-1', scriptBase: FAKE },
};

type Win = Window & Record<string, unknown>;
const win = () => window as unknown as Win;

/** Vendor script tags the adapters added. */
function vendorScripts(): string[] {
  return Array.from(
    document.querySelectorAll<HTMLScriptElement>('script[data-olcum-saticisi]'),
  ).map((s) => s.getAttribute('src') ?? '');
}

/** Calls each vendor queue received. The fake vendor reads the same queues. */
function ga4Events(): unknown[][] {
  const layer = (win()['atonotaGa4Katmani'] as IArguments[] | undefined) ?? [];
  return layer.map((a) => Array.from(a)).filter((a) => a[0] === 'event');
}
function gtmEvents(): Record<string, unknown>[] {
  const layer = (win()['dataLayer'] as Record<string, unknown>[] | undefined) ?? [];
  return layer.filter(
    (e) => typeof e['event'] === 'string' && !String(e['event']).startsWith('gtm.'),
  );
}
function ymCalls(): unknown[][] {
  const ym = win()['ym'] as { a?: IArguments[] } | undefined;
  return (ym?.a ?? []).map((a) => Array.from(a));
}

beforeEach(() => {
  localStorage.clear();
  resetAnalyticsForTests();
});

afterEach(() => {
  resetAnalyticsForTests();
  for (const key of ['atonotaGa4Katmani', 'dataLayer', 'ym', 'gtag'])
    Reflect.deleteProperty(win(), key);
  document.head
    .querySelectorAll(`meta[name="${ANALYTICS_SETTINGS_META}"]`)
    .forEach((m) => m.remove());
});

describe('olay şeması', () => {
  it('örnek olaylar şemadadır', () => {
    expect(EVENT_NAMES).toEqual(['page_view', 'sign_up', 'trial_started', 'purchase']);
  });

  it('her olay rastgele event_id taşır, adres yerine rota şablonu gönderir', () => {
    const a = createEvent('page_view', '/:module/:doctype', 'authenticated');
    const b = createEvent('page_view', '/:module/:doctype', 'authenticated');
    expect(a.event_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(a.event_id).not.toBe(b.event_id);
    expect(a.route).toBe('/:module/:doctype');
  });

  it('şablon olmayan, belge adı taşıyan adresi reddeder', () => {
    expect(() => createEvent('page_view', 'https://x.example.test/a', 'public')).toThrow();
    expect(() => createEvent('page_view', '/a?b=1', 'public')).toThrow();
  });
});

describe('bağdaştırıcı arayüzü', () => {
  it('her bağdaştırıcı ayar anahtarı, yüzey, rıza amacı, eşleme ve geri alma tanımlar', () => {
    expect(vendorAdapters.map((a) => a.id)).toEqual([
      'yandex-metrica',
      'ga4',
      'gtm',
      'google-ads',
      'meta-pixel',
      'criteo',
      'adroll',
    ]);
    for (const adapter of vendorAdapters) {
      expect(typeof adapter.settingsKey).toBe('string');
      expect(adapter.surfaces.length).toBeGreaterThan(0);
      expect(['analytics', 'marketing']).toContain(adapter.purpose);
      expect(typeof adapter.map).toBe('function');
      expect(typeof adapter.connect).toBe('function');
    }
  });

  it('kiracının GTM kapsayıcısı oturumlu sayfada açılmaz', () => {
    expect(gtmAdapter.surfaces).toEqual(['public']);
    expect(ga4Adapter.surfaces).toContain('authenticated');
    expect(yandexMetricaAdapter.surfaces).toContain('authenticated');
  });

  it('ürün varsayılanı gerçek satıcı adresidir, test adresi ayardan gelir', () => {
    expect(ga4Adapter.scriptUrl({ id: 'G-1' })).toMatch(
      /^https:\/\/www\.googletagmanager\.com\/gtag\/js\?/,
    );
    expect(gtmAdapter.scriptUrl({ id: 'GTM-1' })).toMatch(
      /^https:\/\/www\.googletagmanager\.com\/gtm\.js\?/,
    );
    expect(yandexMetricaAdapter.scriptUrl({ id: '1' })).toBe('https://mc.yandex.ru/metrika/tag.js');
    expect(ga4Adapter.scriptUrl({ id: 'G-1', scriptBase: FAKE })).toMatch(
      /^\/__sahte-satici\/gtag\/js\?/,
    );
  });
});

describe('ayarlar', () => {
  it('satıcı kimliği sunucunun yazdığı ayardan gelir', () => {
    const meta = document.createElement('meta');
    meta.name = ANALYTICS_SETTINGS_META;
    meta.content = JSON.stringify({ ga4: { id: 'kiraci-ga4' } });
    document.head.append(meta);
    expect(readAnalyticsSettings(document, JSON.stringify(SETTINGS))).toEqual({
      ga4: { id: 'kiraci-ga4' },
    });
  });

  it('ayar yoksa platform ayarı kullanılır, bozuk ayar yok sayılır', () => {
    expect(readAnalyticsSettings(document, JSON.stringify({ gtm: { id: 'p-1' } }))).toEqual({
      gtm: { id: 'p-1' },
    });
    expect(readAnalyticsSettings(document, '{bozuk')).toEqual({});
    expect(readAnalyticsSettings(document, JSON.stringify({ gtm: { id: 'a b"<' } }))).toEqual({});
    expect(
      readAnalyticsSettings(
        document,
        JSON.stringify({ gtm: { id: 'x', scriptBase: 'http://a.test' } }),
      ),
    ).toEqual({});
  });
});

describe('CW-P43-A rıza yok', () => {
  it('rıza verilmezse satıcı kodu yüklenmez ve olay gitmez', async () => {
    const stop = startAnalytics({ surface: 'public', settings: SETTINGS });
    trackPageView('/atonota-login', '/atonota-login');
    track('sign_up', '/atonota-login');
    await stop.ready();
    expect(vendorScripts()).toEqual([]);
    expect(ga4Events()).toEqual([]);
    expect(gtmEvents()).toEqual([]);
    expect(ymCalls()).toEqual([]);
    stop();
  });
});

describe('CW-P43-B rota başına tek page_view', () => {
  it('yeniden çizim ikinci page_view göndermez, yeni rota gönderir', async () => {
    saveConsent({ ga4: true });
    const stop = startAnalytics({ surface: 'authenticated', settings: SETTINGS });
    trackPageView('/', '/');
    trackPageView('/', '/');
    trackPageView('/:module/:doctype', '/satis/fatura');
    trackPageView('/:module/:doctype', '/satis/fatura');
    await stop.ready();
    const views = ga4Events().filter((e) => e[1] === 'page_view');
    expect(views.map((e) => (e[2] as { page_path: string }).page_path)).toEqual([
      '/',
      '/:module/:doctype',
    ]);
    // The document name ("fatura") is never sent.
    expect(JSON.stringify(ga4Events())).not.toContain('fatura');
    stop();
  });
});

describe('CW-P43-C rıza geri alma', () => {
  it('rıza geri alınınca satıcıya olay gitmez ve kod kaldırılır', async () => {
    saveConsent({ ga4: true, 'yandex-metrica': true });
    const stop = startAnalytics({ surface: 'authenticated', settings: SETTINGS });
    trackPageView('/', '/');
    await stop.ready();
    expect(vendorScripts()).toHaveLength(2);
    const before = ga4Events().length + ymCalls().length;
    withdrawConsent();
    expect(readConsent()).toEqual({});
    trackPageView('/account', '/account');
    track('purchase', '/account', { value: 10, currency: 'TRY' });
    await stop.ready();
    expect(ga4Events().length + ymCalls().length).toBe(before);
    expect(vendorScripts()).toEqual([]);
    expect(win()['ga-disable-sahte-ga4-1']).toBe(true);
    expect(win()['disableYaCountersahte-ym-1']).toBe(true);
    stop();
  });
});

describe('CW-P43-D aynı olay iki bağdaştırıcıda', () => {
  it('iki satıcı aynı event_id değerini alır', async () => {
    saveConsent({ ga4: true, gtm: true });
    const stop = startAnalytics({ surface: 'public', settings: SETTINGS });
    trackPageView('/atonota-login', '/atonota-login');
    await stop.ready();
    const ga4Id = (ga4Events()[0]?.[2] as { event_id: string }).event_id;
    const gtmId = gtmEvents()[0]?.['event_id'];
    expect(ga4Id).toMatch(/^[0-9a-f-]{36}$/);
    expect(gtmId).toBe(ga4Id);
    stop();
  });
});

describe('oturum kaydı', () => {
  it('yalnız oturumsuz sayfada açılır, giriş alanları maskelidir', async () => {
    saveConsent({ 'yandex-metrica': true });
    const input = document.createElement('input');
    document.body.append(input);
    let stop = startAnalytics({ surface: 'public', settings: SETTINGS });
    await stop.ready();
    const init = ymCalls().find((c) => c[1] === 'init')?.[2] as { webvisor: boolean };
    expect(init.webvisor).toBe(true);
    expect(input.classList.contains('ym-disable-keys')).toBe(true);
    expect(input.classList.contains('ym-hide-content')).toBe(true);
    stop();
    resetAnalyticsForTests();
    Reflect.deleteProperty(win(), 'ym');

    stop = startAnalytics({ surface: 'authenticated', settings: SETTINGS });
    await stop.ready();
    const init2 = ymCalls().find((c) => c[1] === 'init')?.[2] as { webvisor: boolean };
    expect(init2.webvisor).toBe(false);
    stop();
    input.remove();
  });

  it('GTM oturumlu sayfada rıza olsa da yüklenmez', async () => {
    saveConsent({ gtm: true });
    const stop = startAnalytics({ surface: 'authenticated', settings: SETTINGS });
    trackPageView('/', '/');
    await stop.ready();
    expect(vendorScripts()).toEqual([]);
    expect(gtmEvents()).toEqual([]);
    stop();
  });
});
