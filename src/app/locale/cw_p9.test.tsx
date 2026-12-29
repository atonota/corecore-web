import { act, render, screen, waitFor } from '@testing-library/react';
import { http } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { createPlatformSession } from '@/auth';
import { SAMPLE_CSRF_TOKEN, sampleBootstrap } from '@/mocks/fixtures';
import { resetMockState } from '@/mocks/handlers';
import { mockServer } from '@/mocks/node';

import { displayCell } from '@/views/collection/presentation';

import { AppProviders } from '../AppProviders';
import { Root } from '../Root';
import { loadUserLocale } from '../view-data';
import { localeBundle } from './locale-map';

import { createFormatter } from './format';
import {
  ContentText,
  LanguageProvider,
  readFormatPreferences,
  useFormat,
  useLocale,
  useSetContentLanguage,
  useSetLanguage,
} from './index';

/**
 * CW-P9: the format preference is a separate axis from the language tag's `-u-` keywords.
 * The content language is a separate axis from the UI language.
 */

/** 14:30 UTC. */
const AFTERNOON = new Date('2026-11-27T14:30:00Z');
const DUE_DAY = '2026-11-27';
const SAVED = '2026-11-27 14:30:00';

function Probe() {
  const format = useFormat();
  const locale = useLocale();
  return (
    <>
      <output aria-label="Saat">{format.time(AFTERNOON)}</output>
      <output aria-label="Tarih">{format.date(DUE_DAY)}</output>
      <output aria-label="Biçim dili">{locale}</output>
      <output aria-label="Hafta başı">{format.firstDayOfWeek}</output>
      <ContentText as="p" aria-label="Kayıt metni">
        Lieferung bis Freitag
      </ContentText>
    </>
  );
}

describe('CW-P9 biçim tercihi dil etiketinden okunur', () => {
  it('Intl.Locale ile hc, fw, ca ve nu ayrı alan olur', () => {
    expect(readFormatPreferences('en-GB-u-hc-h23-fw-mon-ca-islamic-nu-arab')).toEqual({
      hourCycle: 'h23',
      firstDay: 'mon',
      calendar: 'islamic',
      numberingSystem: 'arab',
    });
    expect(readFormatPreferences('en-GB')).toEqual({});
    expect(readFormatPreferences('en-GB-u-ca-mars')).toEqual({});
    expect(readFormatPreferences('!!')).toEqual({});
  });

  it('CW-P9-A: en-GB-u-hc-h12 saati "2:30 pm" yazar', () => {
    render(
      <AppProviders
        engines={false}
        initialLanguage="en-GB-u-hc-h12"
        initialFormatting={{ time_zone: 'UTC' }}
      >
        <Probe />
      </AppProviders>,
    );
    expect(screen.getByRole('status', { name: 'Saat' })).toHaveTextContent(/^2:30\spm$/);
    expect(screen.getByRole('status', { name: 'Biçim dili' })).toHaveTextContent('en-GB');
  });

  it('uses the requested hour cycle in list timestamps without a country date pattern', () => {
    const format = createFormatter({
      language: 'en',
      locale: 'en-GB',
      timeZone: 'UTC',
      preferences: readFormatPreferences('en-GB-u-hc-h12'),
    });
    const row = { name: '1', modified: SAVED };
    const displayed = displayCell(
      row,
      {
        fieldname: 'modified',
        fieldtype: 'Datetime',
        label: 'Modified',
        component: null,
        sensitivity: 'standard',
        choices: [],
        filterable: false,
      },
      format,
      () => '',
    );
    expect(displayed).toMatch(/2:30\spm$/);
    expect(row.modified).toBe(SAVED);
  });

  it('uzantısız en-GB saati 24 saat düzeninde yazar', () => {
    render(
      <AppProviders
        engines={false}
        initialLanguage="en-GB"
        initialFormatting={{ time_zone: 'UTC' }}
      >
        <Probe />
      </AppProviders>,
    );
    expect(screen.getByRole('status', { name: 'Saat' })).toHaveTextContent(/^14:30$/);
  });

  it('CW-P9-B: -u-ca-islamic tarihi Hicri yazar, saklanan değer Miladi kalır', () => {
    const format = createFormatter({
      language: 'en',
      locale: 'en-GB',
      timeZone: 'Europe/Istanbul',
      preferences: readFormatPreferences('en-GB-u-ca-islamic'),
    });
    expect(format.date(DUE_DAY)).toMatch(/1448/);
    expect(format.date(DUE_DAY)).not.toMatch(/2026/);
    // The value read back from the server and sent to it stays Gregorian.
    const plain = createFormatter({ language: 'en', locale: 'en-GB', timeZone: 'Europe/Istanbul' });
    expect(format.parseDocumentDatetime(SAVED)?.toISOString()).toBe(
      plain.parseDocumentDatetime(SAVED)?.toISOString(),
    );
    expect(format.parseDocumentDatetime(SAVED)?.toISOString()).toBe('2026-11-27T11:30:00.000Z');
  });

  it('-u-fw-mon hafta başını pazartesi yapar, -u-nu-arab rakamı değiştirir', () => {
    const format = createFormatter({
      language: 'en',
      locale: 'en-GB',
      preferences: readFormatPreferences('en-GB-u-fw-sun-nu-arab'),
    });
    expect(format.firstDayOfWeek).toBe(7);
    expect(format.number(12)).toBe('١٢');
  });
});

describe('CW-P9-C içerik dili ayrı eksendir', () => {
  it('arayüz en-GB, içerik dili de ise kayıt metni lang="de" taşır', () => {
    render(
      <LanguageProvider initialLanguage="en-GB" initialContentLanguage="de">
        <Probe />
      </LanguageProvider>,
    );
    expect(screen.getByLabelText('Kayıt metni')).toHaveAttribute('lang', 'de');
    expect(document.documentElement).toHaveAttribute('lang', 'en-GB');
  });

  it('içerik dili arayüz diliyle aynıysa lang yazılmaz', () => {
    render(
      <LanguageProvider initialLanguage="en-GB" initialContentLanguage="en">
        <Probe />
      </LanguageProvider>,
    );
    expect(screen.getByLabelText('Kayıt metni')).not.toHaveAttribute('lang');
  });

  it('içerik dili değişince arayüz dili ve biçim tercihi değişmez', () => {
    function Controls() {
      const setContent = useSetContentLanguage();
      const setLanguage = useSetLanguage();
      return (
        <>
          <button type="button" onClick={() => setContent('de')}>
            content-de
          </button>
          <button type="button" onClick={() => setLanguage('en-GB-u-hc-h23')}>
            tag-h23
          </button>
        </>
      );
    }
    render(
      <LanguageProvider initialLanguage="en-GB-u-hc-h12" initialFormatting={{ time_zone: 'UTC' }}>
        <Controls />
        <Probe />
      </LanguageProvider>,
    );
    expect(screen.getByLabelText('Kayıt metni')).not.toHaveAttribute('lang');
    act(() => screen.getByRole('button', { name: 'content-de' }).click());
    expect(screen.getByLabelText('Kayıt metni')).toHaveAttribute('lang', 'de');
    expect(screen.getByRole('status', { name: 'Saat' })).toHaveTextContent(/^2:30\spm$/);
    act(() => screen.getByRole('button', { name: 'tag-h23' }).click());
    expect(screen.getByRole('status', { name: 'Saat' })).toHaveTextContent(/^14:30$/);
    expect(screen.getByLabelText('Kayıt metni')).toHaveAttribute('lang', 'de');
  });
});

const SITE = 'https://kiraci.example.test';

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

describe('Root: açılış verisindeki dil etiketinin -u- uzantısı biçime geçer', () => {
  beforeAll(() => mockServer.listen({ onUnhandledFrame: 'error' }));
  afterEach(() => {
    mockServer.resetHandlers();
    resetMockState();
  });
  afterAll(() => mockServer.close());

  it('language_tag en-GB-u-hc-h12 saati 12 saat düzeninde yazar', async () => {
    mockServer.use(
      http.get('*/api/method/platform_core.api.shell.get_bootstrap', () =>
        Response.json({
          message: {
            ...sampleBootstrap,
            user: { ...sampleBootstrap.user, language: 'en' },
            formatting: { ...sampleBootstrap.formatting, time_zone: 'UTC' },
            locale: {
              language_tag: 'en-GB-u-hc-h12-fw-mon',
              formatting_preferences: { fw: 'sun' },
              content_language: 'de',
              language: 'en',
              region: 'GB',
              time_zone: 'UTC',
              transaction_currency: null,
              billing_country: null,
              measurement_system: 'metric',
              selected_market: null,
              open_markets: ['TR'],
            },
          },
        }),
      ),
    );
    render(
      <Root session={session()} engines={false}>
        <Probe />
      </Root>,
    );
    await waitFor(() =>
      expect(screen.getByRole('status', { name: 'Saat' })).toHaveTextContent(/^2:30\spm$/),
    );
    expect(screen.getByRole('status', { name: 'Hafta başı' })).toHaveTextContent('7');
    expect(screen.getByLabelText('Kayıt metni')).toHaveAttribute('lang', 'de');
  });
});

it('applies profile overrides to the record date and calendar only for the signed-in user', async () => {
  const getBootstrap = vi.fn().mockResolvedValue({
    ...sampleBootstrap,
    locale: {
      language_tag: 'en-GB-u-fw-mon-hc-h12',
      region: 'GB',
      formatting_preferences: { fw: 'wed', ca: 'islamic' },
      content_language: 'de',
    },
  });
  expect(await loadUserLocale({ getBootstrap }, 'other')).toBeUndefined();
  const data = await loadUserLocale({ getBootstrap }, sampleBootstrap.user.name);
  expect(data?.country?.fieldText('en-GB', DUE_DAY)).toContain('1448');
  expect(data?.country?.fieldText('en-GB', '14:30:00')).toMatch(/^2:30\spm$/);
  expect(localeBundle('en', data?.country).dayjs).toBe('en-gb-wed');
});
