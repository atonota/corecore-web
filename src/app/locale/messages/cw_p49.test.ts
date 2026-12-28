import { describe, expect, it } from 'vitest';

import { documentLanguageFromLocale } from '../document-language';
import { createFormatter } from '../format';
import { UI_LOCALES } from '../language';
import { criticalKeys, CRITICAL_MESSAGES, missingCriticalMessages } from './critical';
import { enGB } from './en-GB';
import { messageArguments } from './format-message';
import {
  CATALOGS,
  SOURCE_CATALOG,
  VARIANT_CATALOGS,
  catalogNameFor,
  reviewOf,
  translate,
  variantProblems,
  type VariantCatalog,
} from './index';

/**
 * CW-P49: English variant catalogues for en-US, en-CA and en-AU.
 * A variant holds only the rows that differ from its root catalogue (CW-P5).
 * Every variant is a machine draft that waits for a human review.
 */
const VARIANTS = ['en-US', 'en-CA', 'en-AU'] as const;
const DRAFT_NOTE = 'makine taslağı, insan incelemesi bekler';

describe('CW-P49 İngilizce varyant katalogları', () => {
  it('üç varyant dil düğmesinde kendi adıyla görünür', () => {
    const names = Object.fromEntries(UI_LOCALES.map(({ tag, name }) => [tag, name]));
    expect(names['en-US']).toBe('English (US)');
    expect(names['en-CA']).toBe('English (Canada)');
    expect(names['en-AU']).toBe('English (Australia)');
  });

  it.each(VARIANTS)('%s kataloğu en-GB köküne bağlı makine taslağıdır', (tag) => {
    const variant = VARIANT_CATALOGS[tag];
    expect(variant?.root).toBe(SOURCE_CATALOG);
    expect(variant?.review).toEqual({ status: 'machine-draft', note: DRAFT_NOTE });
  });

  it.each(VARIANTS)(
    '%s kataloğunda kökle aynı satır, fazla anahtar ya da yer tutucu farkı yok',
    (tag) => {
      const variant = VARIANT_CATALOGS[tag];
      expect(variant).toBeDefined();
      expect(variantProblems(variant!, CATALOGS[SOURCE_CATALOG]!)).toEqual([]);
      for (const [key, message] of Object.entries(variant!.messages)) {
        const source = (enGB as Record<string, string>)[key] ?? '';
        expect(messageArguments(message as string).sort(), `${tag}: ${key}`).toEqual(
          messageArguments(source).sort(),
        );
      }
    },
  );

  it('CW-P49-A en-US seçilince colour yerine color görünür', () => {
    expect(translate('en-GB', 'languageDemo.spelling')).toContain('colour');
    const us = translate('en-US', 'languageDemo.spelling');
    expect(us).toContain('color');
    expect(us).not.toContain('colour');
  });

  it('en-CA colour yazar, -ize ekini kullanır', () => {
    const ca = translate('en-CA', 'languageDemo.spelling');
    expect(ca).toContain('colour');
    expect(ca).toContain('organize');
  });

  it('CW-P49-B kökle aynı satır taşıyan varyant denetimi düşürür', () => {
    const duplicate: VariantCatalog<string> = {
      root: SOURCE_CATALOG,
      review: { status: 'machine-draft', note: DRAFT_NOTE },
      messages: { 'controls.switch.status.on': enGB['controls.switch.status.on'] },
    };
    expect(variantProblems(duplicate, CATALOGS[SOURCE_CATALOG]!)).toEqual([
      { key: 'controls.switch.status.on', reason: 'same-as-root' },
    ]);
  });

  it('kökte olmayan anahtar ve farklı yer tutucu da denetimi düşürür', () => {
    const broken: VariantCatalog<string> = {
      root: SOURCE_CATALOG,
      review: { status: 'machine-draft', note: DRAFT_NOTE },
      messages: {
        'nowhere.key.name': 'Nothing',
        'demo.idempotency.requestCount': 'Requests sent: {total}',
      },
    };
    expect(variantProblems(broken, CATALOGS[SOURCE_CATALOG]!)).toEqual([
      { key: 'demo.idempotency.requestCount', reason: 'placeholders' },
      { key: 'nowhere.key.name', reason: 'not-in-root' },
    ]);
  });

  it('CW-P49-C en-AU kataloğunda olmayan anahtar en-GB kataloğundan gelir', () => {
    const au = VARIANT_CATALOGS['en-AU']!;
    expect('languageDemo.spelling' in au.messages).toBe(false);
    expect(translate('en-AU', 'languageDemo.spelling')).toBe(
      translate('en-GB', 'languageDemo.spelling'),
    );
    expect(reviewOf('en-AU', 'languageDemo.spelling')).toBeUndefined();
  });

  it('kritik ileti de taslağa girer ve taslak işareti onu kapsar', () => {
    const key = 'genui.json.unknownBlock';
    expect(criticalKeys([key], CRITICAL_MESSAGES)).toEqual([key]);
    expect(translate('en-US', key)).toBe('This block was not recognized. Showing the raw data.');
    expect(reviewOf('en-US', key)).toEqual({ status: 'machine-draft', note: DRAFT_NOTE });
  });

  it('açık varyant dili kritik ileti denetiminde eksik saymaz', () => {
    expect(
      missingCriticalMessages({
        catalogs: CATALOGS,
        source: SOURCE_CATALOG,
        openLocales: [...VARIANTS],
        critical: CRITICAL_MESSAGES,
        catalogFor: catalogNameFor,
      }),
    ).toEqual([]);
  });

  it('çevrilmeyecek ad varyantta aynen kalır', () => {
    expect(translate('en-US', 'aiStudio.notConnected.title')).toBe('AI Studio is not connected');
  });
});

describe('CW-P49 sayfa dili varyantı izler', () => {
  it.each([
    ['en-US', 'en-US'],
    ['en-CA', 'en-CA'],
    ['en-AU', 'en-AU'],
    ['en-GB', 'en-GB'],
    ['tr-TR', 'tr-TR'],
  ] as const)('%s seçilince <html lang> %s olur', (locale, lang) => {
    expect(documentLanguageFromLocale(locale).lang).toBe(lang);
  });
});

describe('CW-P49 tarih ve sayı biçimi katalogdan değil Intl ile gelir', () => {
  it.each(['en-GB', 'en-US', 'en-CA', 'en-AU'] as const)(
    '%s biçimi Intl çıktısıyla aynıdır',
    (locale) => {
      const format = createFormatter({ language: 'en', locale, timeZone: 'UTC' });
      const day = new Intl.DateTimeFormat(locale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      });
      expect(format.date('2026-11-27')).toBe(day.format(new Date(Date.UTC(2026, 10, 27))));
      expect(format.number(1234.5)).toBe(new Intl.NumberFormat(locale).format(1234.5));
    },
  );

  it('varyant katalogları tarih ya da sayı biçimi tutmaz', () => {
    for (const [tag, variant] of Object.entries(VARIANT_CATALOGS))
      for (const message of Object.values(variant.messages))
        expect(message, tag).not.toMatch(/\b(?:date|number|time)\b\s*,|\d{1,2}\/\d{1,2}\/\d{2,4}/);
  });
});
