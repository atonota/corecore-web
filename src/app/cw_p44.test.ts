/**
 * CW-P44: advertising measurement adapters (Google Ads, Meta Pixel, Criteo, AdRoll) with fake vendor endpoints (G-135).
 * Tests call the product entry points (`startAnalytics`, `trackPageView`, `track`, `trackPurchase`, `PanelMeasurement`, consent store).
 * Vendor ids come from settings, never from the repository. All comments are in English.
 */
import { act, fireEvent, screen, within } from '@testing-library/react';
import { createElement, Fragment } from 'react';
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  ANALYTICS_SETTINGS_META,
  GOOGLE_ADS_LAYER,
  VENDOR_IDS,
  adrollAdapter,
  criteoAdapter,
  createEvent,
  googleAdsAdapter,
  metaPixelAdapter,
  readAnalyticsSettings,
  readConsent,
  resetAnalyticsForTests,
  saveConsent,
  savePurposeConsent,
  startAnalytics,
  track,
  trackPageView,
  trackPurchase,
  vendorAdapters,
  withdrawConsent,
  type AnalyticsEvent,
  type AnalyticsSettings,
  type VendorAdapter,
  type VendorId,
} from '@/analytics';
import { createRuntime } from '@/analytics/runtime';
import { ConsentPanel } from '@/auth/product/ConsentPanel';
import { PanelMeasurement } from '@/shell/layout/PanelMeasurement';
import { panelRouteTemplate } from '@/shell/layout/panelRouteTemplate';
import { SidebarFooter } from '@/shell/sidebar/SidebarFooter';
import { renderInTurkish } from '@/shell/testing/renderInTurkish';
import { ViewDataProvider } from '@/shell/view-data';
import { render } from '@/shell/testing/turkish';

const FAKE = '/__sahte-satici';
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DOC_NAME = 'FTR-2026-0044';

const SETTINGS: AnalyticsSettings = {
  googleAds: { id: 'sahte-gads-1', scriptBase: FAKE },
  metaPixel: { id: 'sahte-meta-1', scriptBase: FAKE },
  criteo: { id: 'sahte-criteo-1', scriptBase: FAKE },
  adroll: { id: 'sahte-adroll-1', scriptBase: FAKE },
};

type Win = Window & Record<string, unknown>;
const win = () => window as unknown as Win;

interface NormalizedCall {
  event: string;
  route: string | undefined;
  conversionId: string | undefined;
  raw: unknown;
}

function vendorScripts(vendor?: VendorId): string[] {
  const selector = vendor
    ? `script[data-olcum-saticisi="${vendor}"]`
    : 'script[data-olcum-saticisi]';
  return Array.from(document.querySelectorAll<HTMLScriptElement>(selector)).map(
    (s) => s.getAttribute('src') ?? '',
  );
}

function readVendorCalls(vendor: VendorId): NormalizedCall[] {
  if (vendor === 'google-ads') {
    const layer = (win()[GOOGLE_ADS_LAYER] as IArguments[] | undefined) ?? [];
    return layer
      .map((a) => Array.from(a))
      .filter((a) => a[0] === 'event')
      .map((a) => {
        const payload = (a[2] ?? {}) as Record<string, unknown>;
        return {
          event: String(a[1]),
          route: typeof payload['page_path'] === 'string' ? payload['page_path'] : undefined,
          conversionId:
            typeof payload['transaction_id'] === 'string' ? payload['transaction_id'] : undefined,
          raw: a,
        };
      });
  }
  if (vendor === 'meta-pixel') {
    const fbq = win()['fbq'] as { queue?: IArguments[] } | undefined;
    const queue = (fbq?.queue ?? []).map((a) => Array.from(a));
    return queue
      .filter((a) => a[0] === 'track')
      .map((a) => {
        const name = String(a[1]);
        const params = (a[2] ?? {}) as Record<string, unknown>;
        const options = (a[3] ?? {}) as Record<string, unknown>;
        const mapped = name === 'PageView' ? 'page_view' : name === 'Purchase' ? 'purchase' : name;
        return {
          event: mapped,
          route: typeof params['page_path'] === 'string' ? params['page_path'] : undefined,
          conversionId: typeof options['eventID'] === 'string' ? options['eventID'] : undefined,
          raw: a,
        };
      });
  }
  if (vendor === 'criteo') {
    const queue = (win()['criteo_q'] as Record<string, unknown>[] | undefined) ?? [];
    return queue
      .filter(
        (item) =>
          typeof item === 'object' &&
          item !== null &&
          item['event'] !== 'setAccount' &&
          item['event'] !== 'setConsent',
      )
      .map((item) => {
        const rawEvent = String(item['event']);
        const mapped =
          rawEvent === 'viewPage'
            ? 'page_view'
            : rawEvent === 'trackTransaction'
              ? 'purchase'
              : rawEvent;
        const id =
          typeof item['id'] === 'string'
            ? item['id']
            : typeof item['event_id'] === 'string'
              ? item['event_id']
              : undefined;
        return {
          event: mapped,
          route: typeof item['page_path'] === 'string' ? item['page_path'] : undefined,
          conversionId: id,
          raw: item,
        };
      });
  }
  const adroll = win()['adroll'] as { _queue?: unknown[][] } | undefined;
  const queue = adroll?._queue ?? [];
  return queue
    .filter((a) => a[0] === 'track')
    .map((a) => {
      const rawEvent = String(a[1]);
      const payload = (a[2] ?? {}) as Record<string, unknown>;
      const mapped = rawEvent === 'pageView' ? 'page_view' : rawEvent;
      const id =
        typeof payload['order_id'] === 'string'
          ? payload['order_id']
          : typeof payload['event_id'] === 'string'
            ? payload['event_id']
            : undefined;
      return {
        event: mapped,
        route: typeof payload['page_path'] === 'string' ? payload['page_path'] : undefined,
        conversionId: id,
        raw: a,
      };
    });
}

function clearGlobals() {
  for (const key of [
    GOOGLE_ADS_LAYER,
    'fbq',
    '_fbq',
    'criteo_q',
    'adroll',
    'adroll_adv_id',
    'adroll_pix_id',
    'adroll_version',
    'adroll_consent',
    'ga-disable-sahte-gads-1',
    'atonotaMetaPixelDisable_sahte-meta-1',
    'atonotaCriteoDisable_sahte-criteo-1',
    'atonotaAdrollDisable_sahte-adroll-1',
  ]) {
    Reflect.deleteProperty(win(), key);
  }
  for (const name of ['_gcl_au', '_fbp', 'cto_bundle', '__adroll']) {
    document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
  }
}

beforeEach(() => {
  localStorage.clear();
  resetAnalyticsForTests();
  clearGlobals();
});

afterEach(() => {
  resetAnalyticsForTests();
  clearGlobals();
  document.head
    .querySelectorAll(`meta[name="${ANALYTICS_SETTINGS_META}"], script[data-olcum-saticisi]`)
    .forEach((el) => el.remove());
});

const ADAPTER_CASES: readonly {
  id: VendorId;
  adapter: VendorAdapter;
  realUrlPattern: RegExp;
  fakeUrlPattern: RegExp;
  cookieName: string;
  assertDisabled: () => void;
}[] = [
  {
    id: 'google-ads',
    adapter: googleAdsAdapter,
    realUrlPattern:
      /^https:\/\/www\.googletagmanager\.com\/gtag\/js\?id=AW-100&l=atonotaGoogleAdsKatmani$/,
    fakeUrlPattern: /^\/__sahte-satici\/gtag\/js\?id=sahte-gads-1&l=atonotaGoogleAdsKatmani$/,
    cookieName: '_gcl_au',
    assertDisabled: () => {
      expect(win()['ga-disable-sahte-gads-1']).toBe(true);
    },
  },
  {
    id: 'meta-pixel',
    adapter: metaPixelAdapter,
    realUrlPattern: /^https:\/\/connect\.facebook\.net\/en_US\/fbevents\.js$/,
    fakeUrlPattern: /^\/__sahte-satici\/en_US\/fbevents\.js$/,
    cookieName: '_fbp',
    assertDisabled: () => {
      expect(win()['atonotaMetaPixelDisable_sahte-meta-1']).toBe(true);
    },
  },
  {
    id: 'criteo',
    adapter: criteoAdapter,
    realUrlPattern: /^https:\/\/dynamic\.criteo\.com\/js\/ld\/ld\.js\?a=AW-100$/,
    fakeUrlPattern: /^\/__sahte-satici\/js\/ld\/ld\.js\?a=sahte-criteo-1$/,
    cookieName: 'cto_bundle',
    assertDisabled: () => {
      expect(win()['atonotaCriteoDisable_sahte-criteo-1']).toBe(true);
    },
  },
  {
    id: 'adroll',
    adapter: adrollAdapter,
    realUrlPattern: /^https:\/\/s\.adroll\.com\/j\/roundtrip\.js$/,
    fakeUrlPattern: /^\/__sahte-satici\/j\/roundtrip\.js$/,
    cookieName: '__adroll',
    assertDisabled: () => {
      expect(win()['atonotaAdrollDisable_sahte-adroll-1']).toBe(true);
      expect(win()['adroll_consent']).toBe(false);
    },
  },
];

describe('bağdaştırıcı sözleşmesi ve kapsam', () => {
  it('dört reklam bağdaştırıcısı aynı arayüzü uygular ve rıza amacı reklam ölçümüdür', () => {
    expect(VENDOR_IDS).toEqual([
      'yandex-metrica',
      'ga4',
      'gtm',
      'google-ads',
      'meta-pixel',
      'criteo',
      'adroll',
    ]);
    expect(vendorAdapters.map((a) => a.id)).toEqual([
      'yandex-metrica',
      'ga4',
      'gtm',
      'google-ads',
      'meta-pixel',
      'criteo',
      'adroll',
    ]);
    for (const { adapter, realUrlPattern } of ADAPTER_CASES) {
      expect(adapter.purpose).toBe('marketing');
      expect(adapter.surfaces).toEqual(['public', 'authenticated']);
      expect(typeof adapter.settingsKey).toBe('string');
      expect(typeof adapter.map).toBe('function');
      expect(typeof adapter.connect).toBe('function');
      expect(adapter.scriptUrl({ id: 'AW-100' })).toMatch(realUrlPattern);
    }
    // Out of scope vendors must not exist in this task.
    expect(VENDOR_IDS).not.toContain('clarity');
    expect(VENDOR_IDS).not.toContain('tiktok');
  });

  it('satıcı kimliği depoda yoktur; meta etiketinden veya ortam ayarından okunur', () => {
    expect(readAnalyticsSettings(document, '')).toEqual({});
    const meta = document.createElement('meta');
    meta.name = ANALYTICS_SETTINGS_META;
    meta.content = JSON.stringify({
      googleAds: { id: 'kiraci-gads' },
      metaPixel: { id: 'kiraci-meta' },
      criteo: { id: 'kiraci-criteo' },
      adroll: { id: 'kiraci-adroll' },
    });
    document.head.append(meta);
    expect(readAnalyticsSettings(document, JSON.stringify(SETTINGS))).toEqual({
      googleAds: { id: 'kiraci-gads' },
      metaPixel: { id: 'kiraci-meta' },
      criteo: { id: 'kiraci-criteo' },
      adroll: { id: 'kiraci-adroll' },
    });
  });
});

describe.each(ADAPTER_CASES)('$id bağdaştırıcısı (dört zorunlu davranış)', (entry) => {
  it('1. rıza: reklam rızası kapalıyken betik yüklenmez, rıza verilince sahte uçla yüklenir', async () => {
    savePurposeConsent('marketing', false);
    const stopClosed = startAnalytics({ surface: 'public', settings: SETTINGS });
    trackPageView('/atonota-login', '/atonota-login');
    trackPurchase('/atonota-login', { value: 100, currency: 'EUR', plan: 'plus-10' });
    await stopClosed.ready();
    expect(vendorScripts(entry.id)).toEqual([]);
    expect(readVendorCalls(entry.id)).toEqual([]);
    stopClosed();

    resetAnalyticsForTests();
    saveConsent({ [entry.id]: true });
    const stopOpen = startAnalytics({ surface: 'public', settings: SETTINGS });
    trackPageView('/atonota-login', '/atonota-login');
    await stopOpen.ready();
    expect(vendorScripts(entry.id)).toHaveLength(1);
    expect(vendorScripts(entry.id)[0]).toMatch(entry.fakeUrlPattern);
    expect(readVendorCalls(entry.id).map((c) => c.event)).toEqual(['page_view']);
    stopOpen();
  });

  it('2. rota: her rota değişiminde tek olay gider ve belge adı sızmaz', async () => {
    saveConsent({ [entry.id]: true });
    const stop = startAnalytics({ surface: 'authenticated', settings: SETTINGS });
    trackPageView('/', '/');
    trackPageView('/', '/');
    trackPageView('/:module/:doctype/:name', `/muhasebe/fatura/${DOC_NAME}`);
    trackPageView('/:module/:doctype/:name', `/muhasebe/fatura/${DOC_NAME}`);
    trackPageView('/account', '/account');
    await stop.ready();

    const calls = readVendorCalls(entry.id);
    expect(calls.map((c) => c.event)).toEqual(['page_view', 'page_view', 'page_view']);
    expect(calls.map((c) => c.route)).toEqual(['/', '/:module/:doctype/:name', '/account']);
    expect(JSON.stringify(calls)).not.toContain(DOC_NAME);
    stop();
  });

  it('3. tekilleştirme: dönüşüm kimliği rastgele UUID olur, belge adı olmaz ve aynı olay iki kez gitmez', () => {
    saveConsent({ [entry.id]: true });
    const runtime = createRuntime('authenticated', SETTINGS);
    runtime.sync();

    const purchase: AnalyticsEvent = createEvent(
      'purchase',
      '/:module/:doctype/:name',
      'authenticated',
      {
        plan: 'plus-10',
        value: 100,
        currency: 'EUR',
        // Attempt to smuggle a document name through untrusted runtime properties.
        ...({ documentName: DOC_NAME, transaction_id: DOC_NAME, name: DOC_NAME } as Record<
          string,
          unknown
        >),
      },
    );
    runtime.dispatch(purchase);
    // Dispatching the exact same event_id a second time must be deduplicated.
    runtime.dispatch(purchase);

    const secondPurchase = createEvent('purchase', '/:module/:doctype/:name', 'authenticated', {
      plan: 'plus-25',
      value: 200,
      currency: 'EUR',
    });
    runtime.dispatch(secondPurchase);

    const calls = readVendorCalls(entry.id).filter((c) => c.event === 'purchase');
    expect(calls).toHaveLength(2);
    expect(calls[0]?.conversionId).toMatch(UUID_V4);
    expect(calls[1]?.conversionId).toMatch(UUID_V4);
    expect(calls[0]?.conversionId).toBe(purchase.event_id);
    expect(calls[1]?.conversionId).toBe(secondPurchase.event_id);
    expect(calls[0]?.conversionId).not.toBe(calls[1]?.conversionId);
    expect(JSON.stringify(calls)).not.toContain(DOC_NAME);
    runtime.stop();
  });

  it('4. geri alma: rıza geri alınınca betik, kuyruk ve çerez temizlenir; yeniden izin verildikten sonra da tek olay gider', async () => {
    document.cookie = `${entry.cookieName}=ornek-deger; path=/`;
    saveConsent({ [entry.id]: true });
    const stop = startAnalytics({ surface: 'authenticated', settings: SETTINGS });
    trackPageView('/', '/');
    await stop.ready();
    expect(vendorScripts(entry.id)).toHaveLength(1);
    expect(readVendorCalls(entry.id)).toHaveLength(1);

    saveConsent({ [entry.id]: false });
    expect(vendorScripts(entry.id)).toEqual([]);
    expect(readVendorCalls(entry.id)).toEqual([]);
    entry.assertDisabled();
    expect(document.cookie).not.toContain(`${entry.cookieName}=ornek-deger`);

    trackPageView('/account', '/account');
    trackPurchase('/account', { value: 100, currency: 'EUR', plan: 'plus-10' });
    await stop.ready();
    expect(readVendorCalls(entry.id)).toEqual([]);

    // Re-granting consent in the same session does not replay cleared queues and sends 1 event per new action.
    saveConsent({ [entry.id]: true });
    trackPageView('/site-plan', '/site-plan');
    trackPurchase('/site-plan', { value: 200, currency: 'EUR', plan: 'plus-25' });
    await stop.ready();
    const afterReconsent = readVendorCalls(entry.id);
    expect(
      afterReconsent.filter((c) => c.route === '/site-plan' && c.event === 'page_view'),
    ).toHaveLength(1);
    expect(afterReconsent.filter((c) => c.event === 'purchase')).toHaveLength(1);
    stop();
  });
});

describe('CW-P44 kabul ölçütleri (ürün giriş noktalarından)', () => {
  it('CW-P44-A reklam ölçümü rızası kapalıyken dört satıcıya da istek gitmez', async () => {
    savePurposeConsent('marketing', false);
    const stop = startAnalytics({ surface: 'public', settings: SETTINGS });
    trackPageView('/atonota-login', '/atonota-login');
    track('sign_up', '/atonota-login', { method: 'google' });
    trackPurchase('/atonota-login', { value: 100, currency: 'EUR', plan: 'plus-10' });
    await stop.ready();

    expect(vendorScripts()).toEqual([]);
    for (const { id } of ADAPTER_CASES) {
      expect(readVendorCalls(id)).toEqual([]);
    }
    stop();
  });

  it('CW-P44-B satın alma olayında dört satıcı da rastgele dönüşüm kimliği alır ve belge adı kimlik olmaz', async () => {
    savePurposeConsent('marketing', true);
    const stop = startAnalytics({ surface: 'authenticated', settings: SETTINGS });
    await stop.ready();

    trackPurchase('/:module/:doctype/:name', {
      plan: 'plus-10',
      value: 100,
      currency: 'EUR',
      ...({ documentName: DOC_NAME, invoice: DOC_NAME } as Record<string, unknown>),
    });

    const conversionIds = new Set<string>();
    for (const { id } of ADAPTER_CASES) {
      const purchases = readVendorCalls(id).filter((c) => c.event === 'purchase');
      expect(purchases).toHaveLength(1);
      const cid = purchases[0]?.conversionId ?? '';
      expect(cid).toMatch(UUID_V4);
      expect(cid).not.toContain(DOC_NAME);
      expect(JSON.stringify(purchases)).not.toContain(DOC_NAME);
      conversionIds.add(cid);
    }
    // All four adapters receive the exact same random event_id for cross-channel deduplication.
    expect(conversionIds.size).toBe(1);
    stop();
  });

  it('CW-P44-C panel yönlendiricisinde rıza geri alınınca sonraki rotada dört satıcıya da olay gitmez', async () => {
    const meta = document.createElement('meta');
    meta.name = ANALYTICS_SETTINGS_META;
    meta.content = JSON.stringify(SETTINGS);
    document.head.append(meta);
    savePurposeConsent('marketing', true);

    const Layout = () =>
      createElement(Fragment, null, createElement(PanelMeasurement), createElement(Outlet));
    const router = createMemoryRouter(
      [
        {
          element: createElement(Layout),
          children: [
            { path: '/', element: createElement('p', null, 'home') },
            { path: '/:module/:doctype/:name', element: createElement('p', null, 'record') },
            { path: '/account', element: createElement('p', null, 'account') },
          ],
        },
      ],
      { initialEntries: ['/'] },
    );

    render(createElement(RouterProvider, { router }));
    await act(async () => {
      await import('@/analytics/runtime');
      await new Promise((r) => setTimeout(r, 0));
    });
    await act(() => router.navigate(`/muhasebe/fatura/${DOC_NAME}`));

    for (const { id } of ADAPTER_CASES) {
      expect(readVendorCalls(id).map((c) => c.route)).toEqual(['/', '/:module/:doctype/:name']);
      expect(JSON.stringify(readVendorCalls(id))).not.toContain(DOC_NAME);
    }

    withdrawConsent();
    expect(readConsent()).toEqual({});
    expect(vendorScripts()).toEqual([]);

    await act(() => router.navigate('/account'));
    trackPurchase('/account', { value: 100, currency: 'EUR', plan: 'plus-10' });

    for (const { id } of ADAPTER_CASES) {
      expect(readVendorCalls(id)).toEqual([]);
    }
  });

  it('kısmi satıcı ayarında amaç açıklaması yanlış sayı vermez ve alt liste programatik gruplanır', () => {
    render(
      createElement(ConsentPanel, {
        settings: {
          googleAds: { id: 'sahte-gads-1', scriptBase: FAKE },
          metaPixel: { id: 'sahte-meta-1', scriptBase: FAKE },
        },
      }),
    );
    const region = screen.getByRole('region', { name: 'Ölçüm izni' });
    expect(region.textContent).not.toContain('dört hizmet');
    const group = within(region).getByRole('group', { name: 'Reklam ölçümü' });
    expect(within(group).getAllByRole('checkbox')).toHaveLength(2);
  });

  it('yan çubukta geri alma sonrası yeniden izin verilince eski geri alındı iletisi temizlenir', () => {
    const meta = document.createElement('meta');
    meta.name = ANALYTICS_SETTINGS_META;
    meta.content = JSON.stringify(SETTINGS);
    document.head.append(meta);
    savePurposeConsent('marketing', true);

    renderInTurkish(createElement(SidebarFooter, { rail: false }));
    fireEvent.click(screen.getByRole('button', { name: 'Ölçüm iznini geri al' }));
    expect(screen.getByRole('status')).toHaveTextContent(/Ölçüm izni geri alındı/);

    act(() => {
      savePurposeConsent('marketing', true);
    });
    expect(screen.getByRole('button', { name: 'Ölçüm iznini geri al' })).toBeInTheDocument();
    expect(screen.queryByText(/Ölçüm izni geri alındı/)).not.toBeInTheDocument();
  });

  it('dar ray ve geniş yan çubukta geri alma odağı görünmez öğeye düşürmez ve dar rayda görsel onay çıkar', async () => {
    const meta = document.createElement('meta');
    meta.name = ANALYTICS_SETTINGS_META;
    meta.content = JSON.stringify(SETTINGS);
    document.head.append(meta);
    savePurposeConsent('marketing', true);

    renderInTurkish(
      createElement(ViewDataProvider, {
        value: {
          account: { fullName: 'Deneme Kullanıcı', user: 'deneme@example.test' },
          signOut: () => Promise.resolve(),
        },
        children: createElement(SidebarFooter, { rail: true }),
      }),
    );
    const withdrawBtn = screen.getByRole('button', { name: 'Ölçüm iznini geri al' });
    const statusNodesBefore = screen.getAllByRole('status');
    const withdrawStatusNode = statusNodesBefore[0];
    expect(withdrawStatusNode).toHaveTextContent('');
    withdrawBtn.focus();
    expect(document.activeElement).toBe(withdrawBtn);

    await act(async () => {
      fireEvent.click(withdrawBtn);
    });
    const signOutBtn = screen.getByRole('button', { name: 'Oturumu kapat' });
    expect(document.activeElement).toBe(signOutBtn);
    expect(document.activeElement?.closest('.shell-vh')).toBeNull();

    const text = 'Ölçüm izni geri alındı. Ölçüm hizmetlerine artık istek gitmez.';
    expect(withdrawStatusNode).toBeInTheDocument();
    expect(withdrawStatusNode).toHaveTextContent(text);
    const matches = await screen.findAllByText(text);
    expect(matches.some((node) => !node.closest('.shell-vh'))).toBe(true);
    expect(
      screen.getAllByRole('status').filter((n) => n.textContent?.includes('geri alındı')),
    ).toHaveLength(1);
  });

  it('panelRouteTemplate yüzde kodlamalı yakalayıcı (*) rotalarda belge adını sızdırmaz', () => {
    expect(
      panelRouteTemplate(`/FTR-2026-0044/a/b/c%20%20%20%20%20%20%20`, {
        '*': 'FTR-2026-0044/a/b/c       ',
      }),
    ).toBe('/*');
    expect(
      panelRouteTemplate(`/satis/fatura/${DOC_NAME}/ek%201%202%203%204%205%206%207`, {
        '*': `satis/fatura/${DOC_NAME}/ek 1 2 3 4 5 6 7`,
      }),
    ).toBe('/*');
    expect(
      panelRouteTemplate(`/satis/fatura/${DOC_NAME}/%C3%B6zet`, {
        '*': `satis/fatura/${DOC_NAME}/özet`,
      }),
    ).toBe('/*');
    expect(
      panelRouteTemplate(`/panel/ai/${DOC_NAME}%20ek`, {
        '*': `${DOC_NAME} ek`,
      }),
    ).toBe('/panel/ai/*');
  });
});
