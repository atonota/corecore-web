import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { createPlatformSession } from '@/auth';
import { SAMPLE_CSRF_TOKEN, sampleBootstrap, sampleLocaleFormats } from '@/mocks/fixtures';
import { getActiveTenantTerms } from '@/app/locale';
import { MISSING_KEYS_PATH, translateIn } from '@/app/locale/messages';
import { mockState, resetMockState } from '@/mocks/handlers';
import { mockServer } from '@/mocks/node';

import { Root } from './Root';

vi.mock('./App', async () => {
  const { useFormat } = await import('./locale');
  const { SidebarFooter } = await import('@/shell/sidebar/SidebarFooter');
  const { ViewDataProvider } = await import('@/shell/view-data');
  return {
    AppContent: ({ viewData }: { viewData: Parameters<typeof ViewDataProvider>[0]['value'] }) => {
      const { timeZone, currencyCode } = useFormat();
      return (
        <ViewDataProvider value={viewData}>
          <SidebarFooter rail={false} />
          <output aria-label="Saat dilimi ve para birimi">
            {timeZone} {currencyCode}
          </output>
          <output aria-label="Profile language">{viewData?.profileLanguageCode}</output>
          <output aria-label="Translation report">
            {viewData?.help?.reportTranslation ? 'on' : 'off'}
          </output>
          <output aria-label="Environment">
            {viewData?.modules &&
              `${viewData.modules.mode} ${{ true: 'test', false: 'plain', undefined: 'unknown' }[`${viewData.testSite}`]}`}
          </output>
        </ViewDataProvider>
      );
    },
  };
});

const SITE = 'https://kiraci.example.test';

type Rgba = [number, number, number, number];

function parseColor(value: string): Rgba {
  const match = /rgba?\(([^)]+)\)/.exec(value);
  if (match?.[1]) {
    const parts = match[1]
      .split(/[\s,/]+/)
      .filter(Boolean)
      .map(Number);
    return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 1];
  }
  const hex = /^#([0-9a-f]{6})$/i.exec(value.trim());
  if (hex?.[1]) {
    const n = Number.parseInt(hex[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  throw new Error(`Renk okunamadı: ${value}`);
}

function luminance([r, g, b]: Rgba): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(fg: string, bg: string): number {
  const base = parseColor(bg);
  const top = parseColor(fg);
  const a = top[3];
  const mixed: Rgba = [
    top[0] * a + base[0] * (1 - a),
    top[1] * a + base[1] * (1 - a),
    top[2] * a + base[2] * (1 - a),
    1,
  ];
  const [hi, lo] = [luminance(mixed), luminance(base)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

function session() {
  return createPlatformSession({
    env: { VITE_SITE_URL: SITE },
    origin: SITE,
    document,
    navigate: vi.fn(),
    currentPath: () => '/',
    csrfToken: SAMPLE_CSRF_TOKEN,
  });
}

beforeAll(() => mockServer.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  mockServer.resetHandlers();
  resetMockState();
});
afterAll(() => mockServer.close());

describe('Root: giriş ekranı tema içinde çizilir', () => {
  it.each(['light', 'dark'] as const)(
    '%s temada başlık ve metin zeminle en az 4.5:1 kontrast verir',
    async (choice) => {
      mockState.signedIn = false;
      render(<Root session={session()} initialThemeChoice={choice} engines={false} />);
      const title = await screen.findByRole('heading', { level: 1, name: 'Oturum açın' });
      const body = screen.getByText('Paneli açmak için oturum açın.');
      const background = document.body.style.backgroundColor;
      expect(background).not.toBe('');
      expect(document.documentElement.getAttribute('data-theme')).toBe(choice);
      expect(contrast(getComputedStyle(title).color, background)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(getComputedStyle(body).color, background)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it('giriş yerleşimi dar form sütununu kullanır', async () => {
    mockState.signedIn = false;
    render(<Root session={session()} initialThemeChoice="light" engines={false} />);
    const section = await screen.findByRole('main', { name: 'Oturum açın' });
    expect(section.style.maxWidth).toBe('var(--form-max-width)');
  });
});

it('geç gelen açılış yanıtı gelene kadar profil seçimini bekletir', async () => {
  const platform = session();
  let respond!: (value: typeof sampleBootstrap) => void;
  const bootstrap = new Promise<typeof sampleBootstrap>((resolve) => {
    respond = resolve;
  });
  vi.spyOn(platform.api, 'getBootstrap').mockReturnValue(bootstrap);
  const save = vi.spyOn(platform.api, 'requestDocument');
  render(<Root session={platform} engines={false} />);

  const select = await screen.findByRole('combobox', { name: 'Language' });
  expect(select).toBeDisabled();
  fireEvent.mouseDown(select);
  expect(save).not.toHaveBeenCalled();

  await act(async () =>
    respond({
      ...sampleBootstrap,
      formatting: { ...sampleBootstrap.formatting, time_zone: 'Europe/Paris', currency: 'EUR' },
    }),
  );
  expect(screen.getByLabelText('Saat dilimi ve para birimi')).toHaveTextContent('Europe/Paris EUR');
  fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Dil' }));
  fireEvent.click(
    await screen.findByText('English (UK)', { selector: '.ant-select-item-option-content span' }),
  );
  await waitFor(() => expect(document.documentElement.lang).toBe('en-GB'));
  expect(mockState.userLanguage).toBe('en');
});

it('Türkçe seçimi profil kaydına sitenin tr kodunu gönderir', async () => {
  mockState.userLanguage = 'en';
  render(<Root session={session()} engines={false} />);
  const select = await screen.findByRole('combobox', { name: 'Language' });
  await waitFor(() => expect(select).toBeEnabled());
  fireEvent.mouseDown(select);
  fireEvent.click(
    await screen.findByText('Türkçe', { selector: '.ant-select-item-option-content span' }),
  );
  await waitFor(() => expect(document.documentElement.lang).toBe('tr-TR'));
  expect(mockState.userLanguage).toBe('tr');
});

it('dil kaydedilince kurumun yeni dildeki terimleri hemen gelir', async () => {
  mockState.userLanguage = 'en';
  mockState.termOverrides = [
    {
      language: 'en',
      source_text: 'Customer',
      context: null,
      translated_text: 'Patient',
    },
    {
      language: 'tr',
      source_text: 'Customer',
      context: null,
      translated_text: 'Hasta',
    },
  ];
  render(<Root session={session()} engines={false} />);
  const terms = () => getActiveTenantTerms()?.overrides.map((item) => item.translated_text);
  await waitFor(() => expect(terms()).toEqual(['Patient']));
  const select = await screen.findByRole('combobox', { name: 'Language' });
  await waitFor(() => expect(select).toBeEnabled());
  fireEvent.mouseDown(select);
  fireEvent.click(
    await screen.findByText('Türkçe', { selector: '.ant-select-item-option-content span' }),
  );
  await waitFor(() => expect(terms()).toEqual(['Hasta']));
  expect(document.documentElement.lang).toBe('tr-TR');
});

it('the shell sees the new profile language only after the server saved it', async () => {
  const platform = session();
  let saved: () => void = () => undefined;
  vi.spyOn(platform.api, 'requestDocument').mockReturnValue(
    new Promise((resolve) => {
      saved = () => resolve({ ok: true, status: 200, etag: undefined, body: { data: {} } });
    }),
  );
  render(<Root session={platform} engines={false} />);
  const select = await screen.findByRole('combobox', { name: 'Dil' });
  await waitFor(() => expect(select).toBeEnabled());
  // The shell reads the server menu and the help again when this value changes.
  expect(screen.getByLabelText('Profile language')).toHaveTextContent('tr');
  fireEvent.mouseDown(select);
  fireEvent.click(
    await screen.findByText('English (UK)', { selector: '.ant-select-item-option-content span' }),
  );
  await waitFor(() => expect(platform.api.requestDocument).toHaveBeenCalledTimes(1));
  expect(screen.getByLabelText('Profile language')).toHaveTextContent('tr');
  await act(async () => saved());
  await waitFor(() => expect(screen.getByLabelText('Profile language')).toHaveTextContent('en'));
});

it('dil listesi, site Almancayı açık gönderse de Almancayı göstermez', async () => {
  const platform = session();
  vi.spyOn(platform.api, 'getBootstrap').mockResolvedValue({
    ...sampleBootstrap,
    languages: [...sampleBootstrap.languages, { code: 'de', name: 'Deutsch' }],
  });
  render(<Root session={platform} engines={false} />);
  fireEvent.mouseDown(await screen.findByRole('combobox', { name: 'Dil' }));
  const selector = '.ant-select-item-option-content span';
  expect(await screen.findByText('English (UK)', { selector })).toBeVisible();
  expect(screen.getByText('Türkçe', { selector })).toBeVisible();
  expect(screen.queryByText('Deutsch', { selector })).toBeNull();
});

it.each([
  // The server already picked German for the screen. The user's own profile is the next choice.
  ['tr', 'tr-TR', 'Dil'],
  ['de', 'en-GB', 'Language'],
])('açılış dili de-DE, profil %s ise ekran %s olur', async (language, lang, label) => {
  const platform = session();
  vi.spyOn(platform.api, 'getBootstrap').mockResolvedValue({
    ...sampleBootstrap,
    user: { ...sampleBootstrap.user, language },
    locale: { language_tag: 'de-DE' },
  } as typeof sampleBootstrap);
  const save = vi.spyOn(platform.api, 'requestDocument');
  render(<Root session={platform} engines={false} />);
  await waitFor(() => expect(screen.getByRole('combobox', { name: label })).toBeEnabled());
  expect(document.documentElement.lang).toBe(lang);
  // The saved profile is not changed without the user's own choice.
  expect(save).not.toHaveBeenCalled();
});

it('örnek sunucu sitede açık olmayan dilin kaydını reddeder', async () => {
  const response = await session().api.requestDocument({
    method: 'PUT',
    path: `/api/v2/document/User/${encodeURIComponent(sampleBootstrap.user.name)}`,
    body: { language: 'de-DE' },
  });
  expect(response).toMatchObject({ ok: false, error: { status: 417 } });
  expect(mockState.userLanguage).toBe(sampleBootstrap.user.language);
});

it.each([
  ['en-US', 1],
  ['en-GB', 0],
] as const)('profil %s iken İngilizce seçimi %i kayıt isteği gönderir', async (language, count) => {
  const platform = session();
  vi.spyOn(platform.api, 'getBootstrap').mockResolvedValue({
    ...sampleBootstrap,
    user: { ...sampleBootstrap.user, language },
    languages: [
      { code: 'en-US', name: 'English (US)' },
      { code: 'en-GB', name: 'English (UK)' },
    ],
  });
  const save = vi.spyOn(platform.api, 'requestDocument').mockResolvedValue({
    ok: true,
    status: 200,
    etag: undefined,
    body: { data: { language: 'en-GB' } },
  });
  render(<Root session={platform} engines={false} />);

  const select = await screen.findByRole('combobox', { name: 'Language' });
  const chooseEnglish = async () => {
    fireEvent.mouseDown(select);
    fireEvent.click(
      await screen.findByText('English (UK)', { selector: '.ant-select-item-option-content span' }),
    );
  };
  await waitFor(() => expect(select).toBeEnabled());
  await chooseEnglish();
  await waitFor(() => expect(save).toHaveBeenCalledTimes(count));
  if (count) {
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ body: { language: 'en-GB' } }));
  }
  await waitFor(() => expect(select).toBeEnabled());
  await chooseEnglish();
  expect(save).toHaveBeenCalledTimes(count);
});

it('profilde kayıtlı Türkçeyi seçince ekran yeni kayıt isteği olmadan Türkçe olur', async () => {
  const platform = session();
  const bootstrap = {
    ...sampleBootstrap,
    user: { ...sampleBootstrap.user, language: 'tr' },
    locale: {
      language: 'en',
      language_tag: 'en-GB',
      time_zone: sampleBootstrap.formatting.time_zone,
      transaction_currency: sampleBootstrap.formatting.currency,
      region: null,
      billing_country: null,
      measurement_system: 'metric' as const,
      selected_market: null,
      open_markets: [],
      content_language: 'en',
      fallback_chain: ['en-GB', 'en-001', 'en'],
      formats: sampleLocaleFormats,
      formatting_preferences: {},
      jurisdiction: null,
      density_hint: 'comfortable' as const,
      display_currency: null,
      reporting_currency: null,
      settlement_currency: null,
      text_direction: 'ltr' as const,
      trend_colors: { increase: 'green' as const, decrease: 'red' as const },
    },
  };
  vi.spyOn(platform.api, 'getBootstrap').mockResolvedValue(bootstrap);
  const save = vi.spyOn(platform.api, 'requestDocument');
  render(<Root session={platform} engines={false} />);

  const select = await screen.findByRole('combobox', { name: 'Language' });
  await waitFor(() => expect(select).toBeEnabled());
  expect(document.documentElement.lang).toBe('en-GB');
  fireEvent.mouseDown(select);
  fireEvent.click(
    await screen.findByText('Türkçe', { selector: '.ant-select-item-option-content span' }),
  );

  expect(save).not.toHaveBeenCalled();
  expect(await screen.findByRole('combobox', { name: 'Dil' })).toBeEnabled();
  expect(document.documentElement.lang).toBe('tr-TR');
  expect(save).not.toHaveBeenCalled();
});

it.each([
  ['test', 'live test'],
  ['live', 'live plain'],
  [undefined, 'live plain'],
])('site environment %s reaches the shell and keeps the data mode live', async (value, shown) => {
  const platform = session();
  vi.spyOn(platform.api, 'getBootstrap').mockResolvedValue({
    ...sampleBootstrap,
    ...(value ? { environment: value } : {}),
  } as typeof sampleBootstrap);
  render(<Root session={platform} engines={false} />);
  // The profile language is filled only after the boot data is processed.
  await waitFor(() =>
    expect(screen.getByLabelText('Profile language')).toHaveTextContent(
      sampleBootstrap.user.language,
    ),
  );
  await waitFor(() => expect(screen.getByLabelText('Environment')).toHaveTextContent(shown));
});

it.each([
  [true, true],
  [undefined, false],
])('message_catalog %s: catalogue requested is %s', async (flag, requested) => {
  const platform = session();
  vi.spyOn(platform.api, 'getBootstrap').mockResolvedValue({
    ...sampleBootstrap,
    ...(flag ? { message_catalog: flag } : {}),
  } as typeof sampleBootstrap);
  const urls: string[] = [];
  const record = ({ request }: { request: Request }) => {
    if (request.url.includes('get_message_catalog')) urls.push(request.url);
  };
  mockServer.events.on('request:start', record);
  try {
    render(<Root session={platform} engines={false} />);
    await waitFor(() =>
      expect(screen.getByLabelText('Profile language')).toHaveTextContent(
        sampleBootstrap.user.language,
      ),
    );
    // Returning to the tab must not start the request either.
    if (requested) await waitFor(() => expect(urls).not.toEqual([]));
    else {
      fireEvent.focus(window);
      await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
      expect(urls).toEqual([]);
    }
  } finally {
    mockServer.events.removeListener('request:start', record);
  }
});

// CW-P20: the count and report endpoints (CC-P317, CC-P312) are not in the contract yet.
// The panel uses them only when the server says it has them. Otherwise the button stays hidden.
it.each([
  [true, 'on', 1],
  [undefined, 'off', 0],
])(
  'translation feedback flag %s: report button %s, %i count request',
  async (flag, shown, sent) => {
    const beacon = vi.fn<(url: string, data?: BodyInit | null) => boolean>(() => true);
    Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: beacon });
    const platform = session();
    vi.spyOn(platform.api, 'getBootstrap').mockResolvedValue({
      ...sampleBootstrap,
      ...(flag ? { missing_key_report: flag, translation_report: flag } : {}),
    } as typeof sampleBootstrap);
    render(<Root session={platform} engines={false} />);
    await waitFor(() =>
      expect(screen.getByLabelText('Profile language')).toHaveTextContent(
        sampleBootstrap.user.language,
      ),
    );
    await waitFor(() =>
      expect(screen.getByLabelText('Translation report')).toHaveTextContent(shown),
    );
    translateIn('fi-FI', 'controls.switch.status.on');
    window.dispatchEvent(new Event('pagehide'));
    expect(beacon).toHaveBeenCalledTimes(sent);
    if (sent) {
      expect(beacon.mock.calls[0]![0]).toBe(`${SITE}${MISSING_KEYS_PATH}`);
      const body = JSON.parse(await (beacon.mock.calls[0]![1] as Blob).text()) as {
        csrf_token: string;
      };
      // The beacon follows the project's CSRF rule: the session token goes with the request.
      expect(body.csrf_token).toBe(SAMPLE_CSRF_TOKEN);
    }
  },
);
