import { describe, expect, it } from 'vitest';

import shellContract from '../../../../contracts/openapi/platform_core-shell.openapi.yaml?raw';

import { FALLBACK_LOCALE, openLanguageCodes } from '../language';
import { CATALOGS, SOURCE_CATALOG, catalogNameFor } from './index';
import { enGB } from './en-GB';
import { CRITICAL_MESSAGES, criticalKeys, missingCriticalMessages } from './critical';

/**
 * Boot data from the server contract (AJA-1732, AJA-4772). The contract file is a copy of the
 * backend contract. Its example response is the boot data of a real site.
 * The open languages are the `languages` list of this data. The test has no hand-written language list.
 */
const BOOT: unknown =
  JSON.parse(shellContract).paths['/api/method/platform_core.api.shell.get_bootstrap'].get
    .responses['200'].content['application/json'].example.message;
const OPEN_LOCALES = openLanguageCodes(BOOT);

/** The same boot data with one more open language. */
const bootWith = (code: string, name: string) => ({
  ...(BOOT as object),
  languages: [...(BOOT as { languages: unknown[] }).languages, { code, name }],
});

const SAMPLE = {
  'en-GB': {
    'auth.signIn.failed': 'Sign-in failed.',
    'payment.card.declined': 'The card was declined.',
    'list.empty.title': 'Nothing here yet.',
    'export.error.tooLarge': 'The file is too large.',
  },
  'tr-TR': {
    'auth.signIn.failed': 'Giriş yapılamadı.',
    'list.empty.title': 'Henüz kayıt yok.',
  },
};
const SAMPLE_CRITICAL = { areas: ['auth', 'payment'], keys: ['export.error.tooLarge'] };

describe('open languages from the boot data', () => {
  it('reads every code of the boot data language list', () => {
    expect(OPEN_LOCALES.length).toBeGreaterThan(0);
    expect(OPEN_LOCALES).toEqual(
      (BOOT as { languages: { code: string }[] }).languages.map((entry) => entry.code),
    );
  });

  it('skips broken entries and missing lists', () => {
    expect(openLanguageCodes({ languages: [{ code: 'tr' }, { name: 'x' }, null, 'en'] })).toEqual([
      'tr',
    ]);
    expect(openLanguageCodes({})).toEqual([]);
    expect(openLanguageCodes(undefined)).toEqual([]);
  });

  it('the default language stays en-GB', () => {
    expect(FALLBACK_LOCALE).toBe('en-GB');
    expect(SOURCE_CATALOG).toBe('en-GB');
  });
});

describe('critical message list', () => {
  it('lists error, payment and sign-in areas', () => {
    expect(CRITICAL_MESSAGES.areas).toEqual(expect.arrayContaining(['auth', 'error', 'payment']));
  });

  it('every listed key is in the source catalogue', () => {
    for (const key of CRITICAL_MESSAGES.keys) expect(key in enGB, key).toBe(true);
  });

  it('a key is critical by its area or by name', () => {
    expect(criticalKeys(Object.keys(SAMPLE['en-GB']), SAMPLE_CRITICAL).sort()).toEqual([
      'auth.signIn.failed',
      'export.error.tooLarge',
      'payment.card.declined',
    ]);
  });
});

describe('test 5: release gate for critical messages', () => {
  it('fails when a critical key is missing in an open language', () => {
    expect(
      missingCriticalMessages({
        catalogs: SAMPLE,
        source: 'en-GB',
        openLocales: OPEN_LOCALES,
        critical: SAMPLE_CRITICAL,
        catalogFor: catalogNameFor,
      }),
    ).toEqual([
      { locale: 'tr', key: 'export.error.tooLarge' },
      { locale: 'tr', key: 'payment.card.declined' },
    ]);
  });

  it('a non-critical gap does not fail the gate', () => {
    const gaps = missingCriticalMessages({
      catalogs: {
        'en-GB': SAMPLE['en-GB'],
        'tr-TR': { ...SAMPLE['en-GB'], 'list.empty.title': undefined },
      },
      source: 'en-GB',
      openLocales: OPEN_LOCALES,
      critical: SAMPLE_CRITICAL,
      catalogFor: catalogNameFor,
    });
    expect(gaps).toEqual([]);
  });

  it('an empty translation counts as missing', () => {
    const gaps = missingCriticalMessages({
      catalogs: {
        'en-GB': SAMPLE['en-GB'],
        'tr-TR': { ...SAMPLE['en-GB'], 'auth.signIn.failed': '  ' },
      },
      source: 'en-GB',
      openLocales: OPEN_LOCALES,
      critical: SAMPLE_CRITICAL,
      catalogFor: catalogNameFor,
    });
    expect(gaps).toEqual([{ locale: 'tr', key: 'auth.signIn.failed' }]);
  });

  it('an open language without a catalogue misses every critical key', () => {
    const gaps = missingCriticalMessages({
      catalogs: SAMPLE,
      source: 'en-GB',
      openLocales: openLanguageCodes(bootWith('pt', 'Português')).filter((code) => code === 'pt'),
      critical: SAMPLE_CRITICAL,
      catalogFor: catalogNameFor,
    });
    expect(gaps.map((gap) => gap.key).sort()).toEqual([
      'auth.signIn.failed',
      'export.error.tooLarge',
      'payment.card.declined',
    ]);
  });

  it('the product catalogues have every critical message in every open language', () => {
    expect(
      missingCriticalMessages({
        catalogs: CATALOGS,
        source: SOURCE_CATALOG,
        openLocales: OPEN_LOCALES,
        critical: CRITICAL_MESSAGES,
        catalogFor: catalogNameFor,
      }),
    ).toEqual([]);
  });

  it('fails when a critical key is missing in any open language of the boot data', () => {
    const [key] = criticalKeys(Object.keys(enGB), CRITICAL_MESSAGES).sort();
    expect(key).toBeDefined();
    for (const locale of OPEN_LOCALES) {
      const name = catalogNameFor(locale);
      expect(name, locale).toBeDefined();
      const gaps = missingCriticalMessages({
        catalogs: {
          ...CATALOGS,
          [name as string]: { ...CATALOGS[name as string], [key as string]: undefined },
        },
        source: SOURCE_CATALOG,
        openLocales: OPEN_LOCALES,
        critical: CRITICAL_MESSAGES,
        catalogFor: catalogNameFor,
      });
      expect(gaps, locale).toContainEqual({ locale, key });
    }
  });

  it('fails when the boot data opens a language without a catalogue', () => {
    const gaps = missingCriticalMessages({
      catalogs: CATALOGS,
      source: SOURCE_CATALOG,
      openLocales: openLanguageCodes(bootWith('pt', 'Português')),
      critical: CRITICAL_MESSAGES,
      catalogFor: catalogNameFor,
    });
    expect(gaps.length).toBeGreaterThan(0);
    expect(new Set(gaps.map((gap) => gap.locale))).toEqual(new Set(['pt']));
  });

  it('every open language of the boot data maps to a catalogue', () => {
    for (const locale of OPEN_LOCALES) expect(catalogNameFor(locale), locale).toBeDefined();
    expect(catalogNameFor('pt')).toBeUndefined();
    // Draft catalogues (CW-P50) map a bare code to their tag.
    expect(catalogNameFor('de')).toBe('de-DE');
  });
});
