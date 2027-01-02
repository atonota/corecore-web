import { fireEvent, render, screen } from '@testing-library/react';
import dayjs from 'dayjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  FALLBACK_LOCALE,
  LanguageProvider,
  UI_LOCALES,
  resolveLocale,
  useFormat,
  useLocale,
  useRequestedLocaleTag,
  useSetLanguage,
} from './index';

/** 27 November 2026 is a Friday. */
const FRIDAY = '2026-11-27';

function LocaleProbe() {
  const locale = useLocale();
  const format = useFormat();
  return (
    <>
      <output aria-label="Yerel ayar">{locale}</output>
      <output aria-label="Gün">{dayjs(FRIDAY).format('dddd')}</output>
      <output aria-label="Biçim dili">{format.intl}</output>
      <output aria-label="Sayı">{format.number(1234.5)}</output>
    </>
  );
}

function RequestedTagProbe() {
  return <output aria-label="İstenen etiket">{useRequestedLocaleTag()}</output>;
}

function PolishProfileButton() {
  const setLanguage = useSetLanguage();
  return (
    <button type="button" onClick={() => setLanguage('pl-PL', 'tr-CY')}>
      Açılış verisi
    </button>
  );
}

describe('resolveLocale: profil, sonra kiracı, sonra en-GB (AJA-1772)', () => {
  it('yedek yerel ayar en-GB olur (Karar 44)', () => {
    expect(FALLBACK_LOCALE).toBe('en-GB');
  });

  it.each([
    // Profile and tenant are empty: the fallback applies.
    ['', '', 'en-GB'],
    [undefined, undefined, 'en-GB'],
    [null, '   ', 'en-GB'],
    // The profile wins over the tenant.
    ['tr-TR', 'en-GB', 'tr-TR'],
    ['en-GB', 'tr-TR', 'en-GB'],
    // An empty profile falls back to the tenant setting.
    ['', 'tr-TR', 'tr-TR'],
    // A bare language code is matched to the offered tag.
    ['tr', '', 'tr-TR'],
    ['en', '', 'en-GB'],
    ['en-US', '', 'en-US'],
    ['en-NZ', '', 'en-GB'],
    ['de', '', 'de-DE'],
    // An unoffered language is skipped. A saved Polish choice gives the next valid one.
    ['pl-PL', 'tr-TR', 'tr-TR'],
    ['pl-PL', '', 'en-GB'],
    ['', 'pl', 'en-GB'],
    ['tr', 'pl-PL', 'tr-TR'],
  ])('profil %j, kiracı %j ise %s olur', (profile, tenant, expected) => {
    expect(resolveLocale(profile, tenant)).toBe(expected);
  });
});

describe('dil seçenekleri kendi dilindeki adıyla görünür', () => {
  it('her seçeneğin adı kendi dilindedir', () => {
    expect(UI_LOCALES.map(({ tag, name }) => [tag, name])).toEqual([
      ['tr-TR', 'Türkçe'],
      ['ru-RU', 'Русский'],
      ['en-GB', 'English (UK)'],
      ['en-US', 'English (US)'],
      ['en-CA', 'English (Canada)'],
      ['fr-CA', 'Français (Canada)'],
      ['de-CH', 'Deutsch (Schweiz)'],
      ['fr-CH', 'Français (Suisse)'],
      ['it-CH', 'Italiano (Svizzera)'],
      ['sv-SE', 'Svenska'],
      ['nb-NO', 'Norsk bokmål'],
      ['fi-FI', 'Suomi'],
      ['fr-FR', 'Français'],
      ['de-DE', 'Deutsch'],
      ['es-ES', 'Español'],
      ['en-AU', 'English (Australia)'],
    ]);
  });
});

describe('tarayıcı dili kayıtlı seçimi ezmez', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.lang = 'tr';
  });

  it('profil tr-TR, tarayıcı en-GB ise arayüz Türkçe açılır', () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-GB');
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB', 'en']);
    render(
      <LanguageProvider initialLanguage="tr-TR">
        <LocaleProbe />
      </LanguageProvider>,
    );
    expect(screen.getByRole('status', { name: 'Yerel ayar' })).toHaveTextContent('tr-TR');
    expect(screen.getByRole('status', { name: 'Gün' })).toHaveTextContent('Cuma');
    expect(screen.getByRole('status', { name: 'Biçim dili' })).toHaveTextContent('tr-TR');
    expect(screen.getByRole('status', { name: 'Sayı' })).toHaveTextContent('1.234,5');
    expect(document.documentElement.lang).toBe('tr-TR');
    expect(document.documentElement.dir).toBe('ltr');
  });

  it('profil pl-PL ise tarayıcı dili kullanılmaz, metin ve biçim en-GB olur', () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('tr-TR');
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['tr-TR', 'tr']);
    render(
      <LanguageProvider initialLanguage="pl-PL">
        <LocaleProbe />
        <RequestedTagProbe />
      </LanguageProvider>,
    );
    expect(screen.getByRole('status', { name: 'Yerel ayar' })).toHaveTextContent('en-GB');
    expect(screen.getByRole('status', { name: 'Gün' })).toHaveTextContent('Friday');
    expect(screen.getByRole('status', { name: 'Sayı' })).toHaveTextContent('1,234.5');
    // The server is not asked for a Polish text catalogue.
    expect(screen.getByRole('status', { name: 'İstenen etiket' })).toHaveTextContent('en-GB');
    expect(document.documentElement.lang).toBe('en-GB');
  });

  it('profil pl-PL, müşteri ayarı tr-CY ise metin Türkçe olur, bölge etiketi korunur', () => {
    render(
      <LanguageProvider>
        <LocaleProbe />
        <RequestedTagProbe />
        <PolishProfileButton />
      </LanguageProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Açılış verisi' }));
    expect(screen.getByRole('status', { name: 'Yerel ayar' })).toHaveTextContent('tr-TR');
    expect(screen.getByRole('status', { name: 'İstenen etiket' })).toHaveTextContent('tr-CY');
    expect(document.documentElement.lang).toBe('tr-TR');
  });

  it('profil boşsa tarayıcı dili kullanılmaz, arayüz en-GB açılır', () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('tr-TR');
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['tr-TR', 'tr']);
    render(
      <LanguageProvider initialLanguage="">
        <LocaleProbe />
      </LanguageProvider>,
    );
    expect(screen.getByRole('status', { name: 'Yerel ayar' })).toHaveTextContent('en-GB');
    expect(document.documentElement.lang).toBe('en-GB');
  });
});
