import { describe, expect, it } from 'vitest';

import { CATALOGS, SOURCE_CATALOG, catalogNameFor } from './index';
import { enGB } from './en-GB';
import { CRITICAL_MESSAGES, criticalKeys, missingCriticalMessages } from './critical';

/**
 * The open language list does not exist yet (AJA-4042). Until the boot data carries it,
 * the release test uses this stand-in list.
 */
const OPEN_LOCALES = ['en-GB', 'tr'];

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
const sampleCatalogFor = (locale: string) =>
  ({ 'en-GB': 'en-GB', tr: 'tr-TR' })[locale] as string | undefined;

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
        catalogFor: sampleCatalogFor,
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
      catalogFor: sampleCatalogFor,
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
      catalogFor: sampleCatalogFor,
    });
    expect(gaps).toEqual([{ locale: 'tr', key: 'auth.signIn.failed' }]);
  });

  it('an open language without a catalogue misses every critical key', () => {
    const gaps = missingCriticalMessages({
      catalogs: SAMPLE,
      source: 'en-GB',
      openLocales: ['de'],
      critical: SAMPLE_CRITICAL,
      catalogFor: sampleCatalogFor,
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

  it('open languages map to their catalogues', () => {
    expect(catalogNameFor('en-GB')).toBe('en-GB');
    expect(catalogNameFor('tr')).toBe('tr-TR');
    expect(catalogNameFor('de')).toBeUndefined();
  });
});
