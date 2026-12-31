import { act, render, screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';

import { createPlatformSession } from '@/auth';
import { SAMPLE_CSRF_TOKEN, sampleBootstrap } from '@/mocks/fixtures';
import { resetMockState } from '@/mocks/handlers';
import { mockServer } from '@/mocks/node';

import { useFormat, useMessage } from './locale';
import { UI_LOCALES } from './locale/language';
import { shortDate } from './locale/short-date';
import { Root } from './Root';

vi.mock('./App', () => {
  function Amount() {
    const format = useFormat();
    return (
      <>
        <output aria-label="Tutar">{format.currency(1234.5)}</output>
        <output aria-label="Biçim">
          {[
            useMessage()('record.saveAction'),
            format.date('2026-12-27'),
            shortDate(format, '2026-12-27'),
            format.time(new Date('2026-12-27T14:30:00Z')),
            format.number(1234567.5),
          ].join(' | ')}
        </output>
      </>
    );
  }
  return { AppContent: Amount };
});

const SITE = 'https://kiraci.example.test';

beforeAll(() => mockServer.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  mockServer.resetHandlers();
  resetMockState();
  vi.restoreAllMocks();
});
afterAll(() => mockServer.close());

it.each([
  ['ülke biçimi varsa', { number_format: '#.###,##', currency: 'BRL' }, '€1.234,50'],
  ['formats yoksa region ile', undefined, '€1.234,50', 'DE'],
  ['ikisi de yoksa bugünkü gibi', undefined, '€1,234.50', ''],
  ['eski sunucuda', undefined, '€1,234.50'],
])(
  '%s ekrandaki tutar doğru yazılır; para birimi işlemindir',
  async (_name, formats, shown, region?: string) => {
    const platform = createPlatformSession({
      env: { VITE_SITE_URL: SITE },
      origin: SITE,
      document,
      navigate: vi.fn(),
      currentPath: () => '/',
      csrfToken: SAMPLE_CSRF_TOKEN,
    });
    const boot = {
      ...sampleBootstrap,
      user: { ...sampleBootstrap.user, language: 'en' },
      formatting: { ...sampleBootstrap.formatting, currency: 'EUR' },
      ...((formats || region !== undefined) && { locale: { formats, region } }),
    };
    vi.spyOn(platform.api, 'getBootstrap').mockResolvedValue(
      boot as unknown as typeof sampleBootstrap,
    );
    render(<Root session={platform} engines={false} />);
    await waitFor(() =>
      expect(screen.getByRole('status', { name: 'Tutar' })).toHaveTextContent(shown),
    );
  },
);

// German is no longer a UI language. The formats never come from the list of UI languages.
it.each([
  [
    'formats',
    {
      language_tag: 'en-GB',
      region: 'GB',
      formats: {
        locale: 'de-DE',
        date_format: 'dd.mm.yyyy',
        time_format: 'HH:mm',
        hour_cycle: 'h23',
        number_format: '#.###,##',
        currency: 'EUR',
        first_day_of_the_week: 'Monday',
        paper_size: 'A4',
      },
    },
  ],
  ['region', { language_tag: 'en-GB', region: 'DE' }],
])(
  'Almanca kayıtlı, Almanya’daki kullanıcı İngilizce metin ve Almanya biçimi görür (%s)',
  async (_source, locale) => {
    expect(UI_LOCALES.map(({ tag }) => tag)).not.toContain('de-DE');
    const platform = createPlatformSession({
      env: { VITE_SITE_URL: SITE },
      origin: SITE,
      document,
      navigate: vi.fn(),
      currentPath: () => '/',
      csrfToken: SAMPLE_CSRF_TOKEN,
    });
    vi.spyOn(platform.api, 'getBootstrap').mockResolvedValue({
      ...sampleBootstrap,
      user: { ...sampleBootstrap.user, language: 'de' },
      formatting: { ...sampleBootstrap.formatting, time_zone: 'UTC' },
      locale,
    } as unknown as typeof sampleBootstrap);
    render(<Root session={platform} engines={false} />);
    await waitFor(() =>
      expect(screen.getByRole('status', { name: 'Biçim' })).toHaveTextContent(
        'Save | Sunday, 27 December 2026 | 27.12.2026 | 14:30 | 1.234.567,5',
      ),
    );
    expect(document.documentElement).toHaveAttribute('lang', 'en-GB');
  },
);

it('yeni kullanıcının açılış verisi okunamazsa önceki kullanıcının ülke biçimi kalmaz', async () => {
  const platform = createPlatformSession({
    env: { VITE_SITE_URL: SITE },
    origin: SITE,
    document,
    navigate: vi.fn(),
    currentPath: () => '/',
    csrfToken: SAMPLE_CSRF_TOKEN,
  });
  const boot = {
    ...sampleBootstrap,
    user: { ...sampleBootstrap.user, language: 'en' },
    locale: { formats: { number_format: '#.###,##', time_format: 'HH:mm' } },
  };
  const getBootstrap = vi
    .spyOn(platform.api, 'getBootstrap')
    .mockResolvedValue(boot as unknown as typeof sampleBootstrap);
  let state: ReturnType<typeof platform.auth.getState> = {
    status: 'signed_in',
    user: sampleBootstrap.user.name,
  };
  const listeners = new Set<() => void>();
  vi.spyOn(platform.auth, 'getState').mockImplementation(() => state);
  vi.spyOn(platform.auth, 'subscribe').mockImplementation((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  });
  render(<Root session={platform} engines={false} />);
  const amount = () => screen.findByRole('status', { name: 'Tutar' });
  await waitFor(async () => expect(await amount()).toHaveTextContent('1.234,50'));

  getBootstrap.mockRejectedValue(new Error('offline'));
  act(() => {
    state = { status: 'signed_in', user: 'ikinci@example.test' };
    listeners.forEach((listener) => listener());
  });
  // The previous user's currency is gone too.
  await waitFor(async () => expect((await amount()).textContent).toBe('1,234.5'));
});
