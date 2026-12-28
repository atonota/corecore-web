/**
 * What the user sees while a language's text chunk loads and when it does not arrive.
 * The chunk store is replaced, so each test decides when a chunk arrives or fails.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createPlatformSession } from '@/auth';
import { SAMPLE_CSRF_TOKEN } from '@/mocks/fixtures';
import { mockState, resetMockState } from '@/mocks/handlers';
import { mockServer } from '@/mocks/node';

import { Root } from '../Root';

import { LanguageProvider, useMessage, type SaveLanguage } from './index';
import type * as Messages from './messages';
import { useLanguageChoice } from './useLanguageChoice';

const store = vi.hoisted(() => {
  const ready = new Set<string>();
  const listeners = new Set<() => void>();
  let requests: { name: string; resolve: () => void; reject: () => void }[] = [];
  const finish = (name: string, method: 'resolve' | 'reject') => {
    const waiting = requests.filter((request) => request.name === name);
    requests = requests.filter((request) => request.name !== name);
    if (method === 'resolve') ready.add(name);
    for (const request of waiting) request[method]();
    if (method === 'resolve') for (const listener of listeners) listener();
  };
  return {
    ready,
    listeners,
    load: (name: string) =>
      new Promise<void>((resolve, reject) => {
        requests.push({ name, resolve, reject: () => reject(new TypeError('import failed')) });
      }),
    waiting: (name: string) => requests.some((request) => request.name === name),
    arrive: (name: string) => finish(name, 'resolve'),
    fail: (name: string) => finish(name, 'reject'),
    reset: () => {
      ready.clear();
      requests = [];
    },
  };
});

vi.mock('./messages', async (importOriginal) => {
  const original = await importOriginal<typeof Messages>();
  return {
    ...original,
    isCatalogReady: (name: string) => store.ready.has(original.catalogNameFor(name) ?? name),
    loadBundledCatalog: (name: string) => store.load(original.catalogNameFor(name) ?? name),
    subscribeCatalog: (listener: () => void) => {
      store.listeners.add(listener);
      return () => store.listeners.delete(listener);
    },
  };
});

const SITE = 'https://kiraci.example.test';

function startRoot() {
  const session = createPlatformSession({
    env: { VITE_SITE_URL: SITE },
    origin: SITE,
    document,
    navigate: vi.fn(),
    currentPath: () => '/',
    csrfToken: SAMPLE_CSRF_TOKEN,
  });
  const check = vi.spyOn(session.auth, 'check');
  const boot = vi.spyOn(session.api, 'getBootstrap');
  render(
    <Root session={session} engines={false}>
      <PanelTitle />
    </Root>,
  );
  return { check, boot };
}

function PanelTitle() {
  return <h1>{useMessage()('localeDemo.title')}</h1>;
}

beforeAll(() => mockServer.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => store.reset());
afterEach(() => {
  mockServer.resetHandlers();
  resetMockState();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterAll(() => mockServer.close());

describe('ilk dil dosyası inmezse', () => {
  it.each([
    ['oturum açıkken Türkçe profil', true, 'tr', 'tr-TR', 'tr', 'Yeniden dene'],
    ['oturum açıkken İngilizce profil', true, 'en', 'en-GB', 'en', 'Try again'],
    ['oturum kapalıyken', false, 'tr', 'en-GB', 'tr', 'Yeniden dene'],
  ])(
    '%s hata iletisi görünür, yeniden deneme ekranı açar',
    async (_name, signedIn, profile, chunk, lang, label) => {
      mockState.signedIn = signedIn;
      mockState.userLanguage = profile;
      const { check } = startRoot();
      await waitFor(() => expect(store.waiting(chunk)).toBe(true));
      await act(async () => store.fail(chunk));

      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent(
        lang === 'tr' ? 'Panelin metinleri yüklenemedi.' : 'The panel text did not load.',
      );
      expect(alert.closest('[lang]')).toHaveAttribute('lang', lang);
      fireEvent.click(screen.getByRole('button', { name: label }));
      expect(store.waiting(chunk)).toBe(true);
      await act(async () => store.arrive(chunk));
      expect(await screen.findByRole('heading', { level: 1 })).toBeVisible();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(check).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    ['ağ varken sayfa yenilenir', true, 1],
    ['ağ yokken ileti kalır, düğme yeniden çalışır', false, 0],
  ])('yeniden deneme de başarısızsa %s', async (_name, onLine, reloads) => {
    mockState.signedIn = false;
    const reload = vi.fn();
    startRoot();
    await waitFor(() => expect(store.waiting('en-GB')).toBe(true));
    await act(async () => store.fail('en-GB'));
    vi.stubGlobal('location', { reload });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(onLine);

    fireEvent.click(screen.getByRole('button', { name: 'Yeniden dene' }));
    await act(async () => store.fail('en-GB'));
    expect(reload).toHaveBeenCalledTimes(reloads);
    expect(screen.getByRole('alert')).toBeVisible();
    if (!onLine) {
      // The loading icon may still be leaving, so the name is matched loosely.
      fireEvent.click(screen.getByRole('button', { name: /Yeniden dene/ }));
      expect(store.waiting('en-GB')).toBe(true);
    }
  });
});

describe('ilk dil dosyası inerken', () => {
  it('bekleme yazısı kalır, oturum ve açılış verisi birer kez istenir', async () => {
    mockState.userLanguage = 'tr';
    const { check, boot } = startRoot();
    const waitingText = await screen.findByText('Oturum denetleniyor.');
    await waitFor(() => expect(store.waiting('tr-TR')).toBe(true));
    expect(screen.getByRole('status')).toHaveTextContent('Oturum denetleniyor.');
    expect(screen.queryByRole('heading')).toBeNull();
    expect(waitingText).toBeDefined();

    await act(async () => store.arrive('tr-TR'));
    expect(await screen.findByRole('heading', { name: 'Teklif özeti' })).toBeVisible();
    expect(check).toHaveBeenCalledTimes(1);
    expect(boot).toHaveBeenCalledTimes(1);
  });

  it('oturum kapalıyken giriş ekranı metin gelince açılır, oturum bir kez denetlenir', async () => {
    mockState.signedIn = false;
    const { check } = startRoot();
    await waitFor(() => expect(store.waiting('en-GB')).toBe(true));
    expect(screen.getByRole('status')).toHaveTextContent('Oturum denetleniyor.');
    expect(screen.queryByRole('heading')).toBeNull();

    await act(async () => store.arrive('en-GB'));
    expect(await screen.findByRole('heading', { name: 'Oturum açın' })).toBeVisible();
    expect(check).toHaveBeenCalledTimes(1);
  });
});

describe('panel açıkken yeni dilin dosyası inmezse', () => {
  const save: SaveLanguage = () => Promise.resolve();

  function Panel() {
    const [profile, setProfile] = useState('en');
    const { choose, error } = useLanguageChoice(
      async (code, signal) => {
        await save(code, signal);
        setProfile(code);
      },
      ['en', 'tr'],
      profile,
    );
    return (
      <>
        <PanelTitle />
        <button type="button" onClick={() => choose('tr-TR')}>
          Türkçe
        </button>
        <button type="button" onClick={() => choose('en-GB')}>
          English
        </button>
        {error ? <p role="alert">{error}</p> : null}
      </>
    );
  }

  async function chooseTurkishAndFail() {
    store.ready.add('en-GB');
    render(
      <LanguageProvider initialLanguage="en">
        <Panel />
      </LanguageProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Türkçe' }));
    await waitFor(() => expect(store.waiting('tr-TR')).toBe(true));
    // The old language's text stays while the new text loads.
    expect(screen.getByRole('heading')).toHaveTextContent('Offer summary');
    await act(async () => store.fail('tr-TR'));
  }

  it('eski dil bütün kalır ve kullanıcı hatayı görür', async () => {
    await chooseTurkishAndFail();
    expect(screen.getByRole('alert')).toHaveTextContent('The new language did not load.');
    expect(document.documentElement.lang).toBe('en-GB');
    expect(screen.getByRole('heading')).toHaveTextContent('Offer summary');
  });

  it('aynı dil yeniden seçilince yükleme yeniden başlar', async () => {
    await chooseTurkishAndFail();
    fireEvent.click(screen.getByRole('button', { name: 'Türkçe' }));
    await waitFor(() => expect(store.waiting('tr-TR')).toBe(true));
    expect(screen.queryByRole('alert')).toBeNull();
    await act(async () => store.arrive('tr-TR'));
    expect(document.documentElement.lang).toBe('tr-TR');
    expect(screen.getByRole('heading')).toHaveTextContent('Teklif özeti');
  });

  it('eski dil yeniden seçilince hata kalkar', async () => {
    await chooseTurkishAndFail();
    fireEvent.click(screen.getByRole('button', { name: 'English' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(document.documentElement.lang).toBe('en-GB');
  });
});
