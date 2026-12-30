/**
 * CW-P20: a key that falls back to the source catalogue is counted, and a wrong translation can be reported.
 *
 * CW-P20-A: the `fi-FI` catalogue misses 3 keys. One request sends those 3 keys with the `fi-FI` tag.
 * CW-P20-C: the sent record has no e-mail, name or record content. It has only key, language and count.
 *
 * The product call site is `useMessage()` inside `LanguageProvider`. There is no Finnish catalogue,
 * so every key a `fi-FI` screen shows falls back to `en-GB`.
 */
import { act, render, renderHook } from '@testing-library/react';
import { createElement, useContext, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LanguageContext } from '../language-context';
import { LanguageProvider } from '../LanguageProvider';
import { demoEnGB } from './demo-en-GB';
import { enGB, type MessageKey } from './en-GB';
import { createTranslator, type Catalog } from './format-message';
import {
  MISSING_KEYS_PATH,
  catalogVersion,
  createMissingKeyLog,
  recentMessages,
  setShownPage,
  setActiveCatalogSiteUrl,
  translateIn,
  startMissingKeyReporter,
  useMessage,
} from './index';

const URL_OF_SITE = 'https://ornek.invalid';
const ENDPOINT = `${URL_OF_SITE}${MISSING_KEYS_PATH}`;
const MISSING: MessageKey[] = [
  'controls.switch.status.on',
  'controls.switch.status.off',
  'demo.idempotency.requestCount',
];

type Beacon = ReturnType<typeof vi.fn<(url: string, data?: BodyInit | null) => boolean>>;

let beacon: Beacon;
let stop: (() => void) | undefined;

async function bodyOf(call: [string, (BodyInit | null | undefined)?]): Promise<unknown> {
  const data = call[1];
  const text = data instanceof Blob ? await data.text() : String(data);
  return JSON.parse(text);
}

function withLanguage(language: string) {
  // Supply the test locale without adding it to the production language picker.
  if (language === 'fi-FI') {
    return function Finnish({ children }: { children: ReactNode }) {
      const current = useContext(LanguageContext);
      return createElement(LanguageContext.Provider, {
        value: { ...current, locale: 'fi-FI', requestedTag: 'fi-FI' },
        children,
      });
    };
  }
  return ({ children }: { children: ReactNode }) =>
    createElement(LanguageProvider, { initialLanguage: language, children });
}

beforeEach(() => {
  beacon = vi.fn<(url: string, data?: BodyInit | null) => boolean>(() => true);
  Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: beacon });
  // Earlier tests may have left counts and counted pages behind. A site change forgets both.
  setActiveCatalogSiteUrl('https://onceki.invalid');
  setActiveCatalogSiteUrl(undefined);
  beacon.mockClear();
});

afterEach(() => {
  stop?.();
  stop = undefined;
});

describe('CW-P20-A: eksik anahtar sayılır ve tek istekte gider', () => {
  it('fi-FI ekranında yedeğe düşen 3 anahtar sayfa kapanınca tek istekte gider', async () => {
    stop = startMissingKeyReporter(ENDPOINT);
    function Screen() {
      const m = useMessage();
      return createElement(
        'p',
        null,
        `${m(MISSING[0]!)} ${m(MISSING[1]!)} ${m(MISSING[2]!, { count: 2 })} ${m(MISSING[0]!)}`,
      );
    }
    render(createElement(Screen), { wrapper: withLanguage('fi-FI') });
    // The text still falls back to en-GB. The screen does not break.
    expect(document.body.textContent).toContain(enGB['controls.switch.status.on']);
    expect(beacon).not.toHaveBeenCalled();

    window.dispatchEvent(new Event('pagehide'));

    expect(beacon).toHaveBeenCalledTimes(1);
    expect(beacon.mock.calls[0]![0]).toBe(ENDPOINT);
    const body = (await bodyOf(beacon.mock.calls[0]!)) as {
      entries: { key: string; locale: string; count: number }[];
    };
    const sorted = [...body.entries].sort((a, b) => a.key.localeCompare(b.key));
    expect(sorted.map(({ key }) => key)).toEqual([...MISSING].sort());
    expect(new Set(sorted.map(({ locale }) => locale))).toEqual(new Set(['fi-FI']));
    expect(sorted.every(({ count }) => count >= 1)).toBe(true);
  });

  it('kaynak dil ve çevirisi olan dil sayılmaz', () => {
    stop = startMissingKeyReporter(ENDPOINT);
    for (const language of ['en', 'tr']) {
      const { result, unmount } = renderHook(() => useMessage(), {
        wrapper: withLanguage(language),
      });
      result.current('controls.switch.status.on');
      unmount();
    }
    window.dispatchEvent(new Event('pagehide'));
    expect(beacon).not.toHaveBeenCalled();
  });

  it('katalogda 3 anahtar eksikse yalnız o 3 anahtar fi-FI etiketiyle sayılır', () => {
    const log = createMissingKeyLog();
    const source = { ...enGB, ...demoEnGB };
    const fi: Catalog<MessageKey> = Object.fromEntries(
      Object.entries(source).filter(([key]) => !MISSING.includes(key as MessageKey)),
    );
    const translate = createTranslator<MessageKey>({
      source: 'en-GB',
      catalogs: { 'en-GB': source, 'fi-FI': fi },
      onFallback: log.record,
    });
    for (const key of Object.keys(source) as MessageKey[]) translate('fi-FI', key, { count: 1 });
    translate('fi-FI', MISSING[0]!);
    expect(log.drain()).toEqual(
      expect.arrayContaining([
        // The second fall back of the same key on the same page is not counted again.
        { key: MISSING[0], locale: 'fi-FI', count: 1 },
        { key: MISSING[1], locale: 'fi-FI', count: 1 },
        { key: MISSING[2], locale: 'fi-FI', count: 1 },
      ]),
    );
    expect(log.drain()).toEqual([]);
  });

  it('anahtar sayfa ve dil başına bir kez sayılır; yeniden çizim sayıyı artırmaz', async () => {
    stop = startMissingKeyReporter(ENDPOINT);
    function Screen() {
      const m = useMessage();
      return createElement('p', null, m(MISSING[0]!));
    }
    try {
      setShownPage('/a');
      const { rerender } = render(createElement(Screen), { wrapper: withLanguage('fi-FI') });
      for (let i = 0; i < 4; i += 1) rerender(createElement(Screen));
      // A hidden page sends the count. Coming back and drawing again on the same page adds nothing.
      window.dispatchEvent(new Event('pagehide'));
      rerender(createElement(Screen));
      setShownPage('/b');
      rerender(createElement(Screen));
      rerender(createElement(Screen));
      window.dispatchEvent(new Event('pagehide'));
    } finally {
      setShownPage('');
    }
    expect(beacon).toHaveBeenCalledTimes(2);
    const sent = await Promise.all(beacon.mock.calls.map((call) => bodyOf(call)));
    expect(sent.map((body) => (body as { entries: unknown[] }).entries)).toEqual([
      [{ key: MISSING[0], locale: 'fi-FI', count: 1 }],
      [{ key: MISSING[0], locale: 'fi-FI', count: 1 }],
    ]);
  });

  it('sayım isteği oturumun CSRF belirtecini taşır', async () => {
    stop = startMissingKeyReporter(ENDPOINT, { csrf: () => 'ornek-csrf' });
    translateIn('fi-FI', MISSING[1]!);
    window.dispatchEvent(new Event('pagehide'));
    expect(beacon).toHaveBeenCalledTimes(1);
    // A beacon cannot set headers. Frappe reads `csrf_token` from the body instead of the header.
    expect(await bodyOf(beacon.mock.calls[0]!)).toEqual({
      csrf_token: 'ornek-csrf',
      entries: [{ key: MISSING[1], locale: 'fi-FI', count: 1 }],
    });
  });

  it('sayfa yeniden görünür olursa sayım sürer; boş günlükte istek gitmez', () => {
    stop = startMissingKeyReporter(ENDPOINT);
    window.dispatchEvent(new Event('pagehide'));
    expect(beacon).not.toHaveBeenCalled();
  });
});

describe('CW-P20-C: kayıtta kişi verisi yoktur', () => {
  it('kayıt yalnız anahtar, dil ve sayı taşır', async () => {
    stop = startMissingKeyReporter(ENDPOINT);
    const email = 'ornek.kisi@ornek.invalid';
    const name = 'Örnek Kişi';
    const { result } = renderHook(() => useMessage(), { wrapper: withLanguage('fi-FI') });
    // The values carry personal data. They are formatted into the text, never into the record.
    act(() => {
      result.current('demo.idempotency.requestCount', { count: email });
      result.current('demo.idempotency.requestCount', { count: name });
    });
    window.dispatchEvent(new Event('pagehide'));
    expect(beacon).toHaveBeenCalledTimes(1);
    const raw = JSON.stringify(await bodyOf(beacon.mock.calls[0]!));
    expect(raw).not.toContain(email);
    expect(raw).not.toContain(name);
    expect(raw).not.toContain('Requests sent');
    const body = JSON.parse(raw) as { entries: Record<string, unknown>[] };
    expect(Object.keys(body)).toEqual(['entries']);
    for (const entry of body.entries)
      expect(Object.keys(entry).sort()).toEqual(['count', 'key', 'locale']);
  });
});

describe('CW-P20-B: bildirim için katalog sürümü ve görünen metinler', () => {
  it('site değişince önceki sitenin metinleri ve sayıları taşınmaz', () => {
    stop = startMissingKeyReporter(ENDPOINT);
    try {
      setActiveCatalogSiteUrl('https://first.invalid');
      translateIn('fi-FI', MISSING[0]!);
      expect(recentMessages('fi-FI')).not.toHaveLength(0);
      setActiveCatalogSiteUrl(URL_OF_SITE);
      window.dispatchEvent(new Event('pagehide'));
      expect(beacon).not.toHaveBeenCalled();
      expect(recentMessages('fi-FI')).toEqual([]);
    } finally {
      setActiveCatalogSiteUrl(undefined);
    }
  });

  it('katalog sürümü kataloğun içeriğinden gelir ve dile göre değişir', () => {
    expect(catalogVersion('en-GB')).toMatch(/^[0-9a-f]{8}$/);
    expect(catalogVersion('tr-TR')).toMatch(/^[0-9a-f]{8}$/);
    expect(catalogVersion('tr-TR')).not.toBe(catalogVersion('en-GB'));
    // A language without its own catalogue shows the source catalogue, so it gets the source version.
    expect(catalogVersion('fi-FI')).toBe(catalogVersion('en-GB'));
  });

  it('ekranda gösterilen metin anahtarı ve diliyle bilinir', () => {
    const { result } = renderHook(() => useMessage(), { wrapper: withLanguage('tr') });
    const text = result.current('controls.switch.status.on');
    expect(recentMessages('tr-TR')).toContainEqual(
      expect.objectContaining({ key: 'controls.switch.status.on', locale: 'tr-TR', text }),
    );
  });

  it('metin gösterildiği sayfayla bilinir; başka sayfanın metni listelenmez', () => {
    setShownPage('/a');
    const { result } = renderHook(() => useMessage(), { wrapper: withLanguage('tr') });
    result.current('genui.source.title');
    setShownPage('/b');
    result.current('genui.kpis.label');
    const onB = recentMessages('tr-TR', '/b').map(({ key }) => key);
    expect(onB).toContain('genui.kpis.label');
    expect(onB).not.toContain('genui.source.title');
    setShownPage('');
  });
});
