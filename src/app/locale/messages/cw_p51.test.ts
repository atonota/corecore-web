import { act, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';

import {
  LanguageProvider,
  SUPPORTED_LANGUAGES,
  UI_LOCALES,
  matchLocale,
  resolveDocumentLanguage,
  resolveLanguage,
  useApplyLocale,
  useLocale,
  type LocaleTag,
} from '../index';
import { CRITICAL_MESSAGES, criticalKeys, missingCriticalMessages } from './critical';
import { enGB, type MessageKey } from './en-GB';
import { messageArguments } from './format-message';
import {
  CATALOGS,
  DRAFT_CATALOGS,
  MACHINE_DRAFT,
  SOURCE_CATALOG,
  catalogNameFor,
  catalogReviewOf,
  reviewOf,
  translate,
  useMessage,
} from './index';

/**
 * CW-P51: Swedish (`sv`), Norwegian Bokmal (`nb`) and Finnish (`fi`) machine-draft catalogues.
 */
const DRAFT_LANGUAGES = ['sv', 'nb', 'fi'] as const;
const DRAFT_TAGS = ['sv-SE', 'nb-NO', 'fi-FI'] as const;
const DRAFT_NOTE = 'makine taslağı, insan incelemesi bekler';
const EXPECTED_REVIEW = { status: 'machine-draft', note: DRAFT_NOTE } as const;
const INVARIANT_OR_COGNATE_KEYS = new Set<MessageKey>([
  'aiStudio.step.plan',
  'aiStudio.title',
  'billing.field.region',
  'billing.party.person',
  'billing.regionLabel.region',
  'billing.taxLabel.abn',
  'billing.taxLabel.bn',
  'billing.taxLabel.ein',
  'billing.taxLabel.inn',
  'billing.taxLabel.mva',
  'billing.taxLabel.nif',
  'billing.taxLabel.uid',
  'billing.taxLabel.ustIdnr',
  'billing.terms.version',
  'collection.cell.date',
  'collection.kanban.lane',
  'collection.tags.filter',
  'collection.toolbar.filter',
  'collection.toolbar.filterCount',
  'collection.viewType.option.gantt',
  'collection.viewType.option.kanban',
  'collection.viewType.option.pivot',
  'dataTransfer.start',
  'genui.chart.bar',
  'genui.chart.summary',
  'modules.plan.paymentMethod.swish',
  'modules.plan.paymentMethod.twint',
  'providers.status',
  'record.colorPlaceholder',
  'record.navigatorPosition',
  'record.readOnlyEmpty',
]);

function ProductLocaleProbe({ nextTag }: { nextTag: LocaleTag }) {
  const locale = useLocale();
  const applyLocale = useApplyLocale();
  const m = useMessage();
  return createElement(
    'div',
    null,
    createElement('output', { 'aria-label': 'Active locale' }, locale),
    createElement('output', { 'aria-label': 'Offer title' }, m('localeDemo.title')),
    createElement('output', { 'aria-label': 'Save action' }, m('tourDemo.form.save')),
    createElement('output', { 'aria-label': 'AI Studio title' }, m('aiStudio.notConnected.title')),
    createElement('output', { 'aria-label': 'Critical block' }, m('genui.json.unknownBlock')),
    createElement(
      'output',
      { 'aria-label': 'Rows singular' },
      m('genui.table.rowCount', { count: 1 }),
    ),
    createElement(
      'output',
      { 'aria-label': 'Rows plural' },
      m('genui.table.rowCount', { count: 3 }),
    ),
    createElement(
      'output',
      { 'aria-label': 'Requests sent' },
      m('demo.idempotency.requestCount', { count: 2 }),
    ),
    createElement(
      'button',
      { type: 'button', onClick: () => applyLocale(nextTag) },
      'Switch locale',
    ),
  );
}

describe('CW-P51-C: sv, nb ve fi taslak kataloglari ve machine-draft isareti', () => {
  it('dil dugmesi Svenska, Norsk bokmal ve Suomi seceneklerini sunar', () => {
    const names = Object.fromEntries(UI_LOCALES.map(({ tag, name }) => [tag, name]));
    expect(names['sv-SE']).toBe('Svenska');
    expect(names['nb-NO']).toBe('Norsk bokmål');
    expect(names['fi-FI']).toBe('Suomi');
  });

  it.each([
    ['sv', 'sv-SE'],
    ['nb', 'nb-NO'],
    ['fi', 'fi-FI'],
  ] as const)('%s dili %s kataloguna eslenir ve machine-draft isaretini tasir', (lang, tag) => {
    expect(MACHINE_DRAFT).toEqual(EXPECTED_REVIEW);
    expect(catalogNameFor(lang)).toBe(tag);
    expect(catalogNameFor(tag)).toBe(tag);
    expect(CATALOGS[tag]).toBeDefined();
    expect(DRAFT_CATALOGS[tag]?.review).toEqual(EXPECTED_REVIEW);
    expect(catalogReviewOf(lang)).toEqual(EXPECTED_REVIEW);
    expect(catalogReviewOf(tag)).toEqual(EXPECTED_REVIEW);
  });

  it('kaynak ve Turkce kataloglar machine-draft isareti tasimaz', () => {
    expect(catalogReviewOf('en-GB')).toBeUndefined();
    expect(catalogReviewOf('tr-TR')).toBeUndefined();
    expect(reviewOf('en-GB', 'localeDemo.title')).toBeUndefined();
    expect(reviewOf('tr-TR', 'localeDemo.title')).toBeUndefined();
  });

  it.each(DRAFT_TAGS)(
    '%s katalogu en-GB icindeki tum anahtarlari eksiksiz, ayni yer tutucularla ve cevrilmis tasir',
    (tag) => {
      const catalog = CATALOGS[tag];
      expect(catalog).toBeDefined();
      const sourceKeys = Object.keys(enGB) as MessageKey[];
      expect(Object.keys(catalog ?? {}).sort()).toEqual([...sourceKeys].sort());

      for (const key of sourceKeys) {
        const message = catalog?.[key];
        expect(typeof message, `${tag}: ${key}`).toBe('string');
        expect((message ?? '').trim().length, `${tag}: ${key}`).toBeGreaterThan(0);
        if (!INVARIANT_OR_COGNATE_KEYS.has(key)) {
          expect(message, `${tag}: ${key} kaynakla ayni kalmamali`).not.toBe(enGB[key]);
        }
        expect(messageArguments(message ?? '').sort(), `${tag}: ${key}`).toEqual(
          messageArguments(enGB[key]).sort(),
        );
        expect(reviewOf(tag, key), `${tag}: ${key} review`).toEqual(EXPECTED_REVIEW);
      }
    },
  );

  it('kritik iletiler uc taslak katalogda da bulunur ve machine-draft isareti bunlari kapsar', () => {
    const critical = criticalKeys(Object.keys(enGB), CRITICAL_MESSAGES) as MessageKey[];
    expect(critical.length).toBeGreaterThan(0);

    expect(
      missingCriticalMessages({
        catalogs: CATALOGS,
        source: SOURCE_CATALOG,
        openLocales: [...DRAFT_LANGUAGES, ...DRAFT_TAGS],
        critical: CRITICAL_MESSAGES,
        catalogFor: catalogNameFor,
      }),
    ).toEqual([]);

    for (const locale of [...DRAFT_LANGUAGES, ...DRAFT_TAGS]) {
      for (const key of critical) {
        expect(reviewOf(locale, key)).toEqual(EXPECTED_REVIEW);
      }
    }
  });
});

describe('CW-P51-B: nb-NO secimi, nb etiketi kurali ve urun cagri noktasi', () => {
  it('Norvecce icin yalniz nb kullanilir; no etiketi kullanilmaz', () => {
    expect(SUPPORTED_LANGUAGES).toContain('nb');
    expect(SUPPORTED_LANGUAGES).not.toContain('no');
    expect(UI_LOCALES.some(({ tag }) => tag.toLowerCase().startsWith('no'))).toBe(false);
    expect(Object.keys(CATALOGS).some((key) => key.toLowerCase().startsWith('no'))).toBe(false);
    expect(matchLocale('nb')).toBe('nb-NO');
    expect(matchLocale('nb-NO')).toBe('nb-NO');
    expect(matchLocale('no')).toBeUndefined();
    expect(matchLocale('no-NO')).toBeUndefined();
    expect(catalogNameFor('no')).toBeUndefined();
    expect(catalogNameFor('no-NO')).toBeUndefined();
    expect(resolveLanguage('nb-NO')).toBe('nb');
    expect(resolveLanguage('no')).toBe('en');
  });

  it('kullanici nb-NO sectiginde metin urun cagri noktasinda nb katalogundan gelir', () => {
    render(
      createElement(LanguageProvider, {
        initialLanguage: 'en-GB',
        children: createElement(ProductLocaleProbe, { nextTag: 'nb-NO' }),
      }),
    );

    expect(screen.getByRole('status', { name: 'Offer title' })).toHaveTextContent('Offer summary');

    act(() => {
      screen.getByRole('button', { name: 'Switch locale' }).click();
    });

    expect(document.documentElement.lang).toBe('nb-NO');
    expect(screen.getByRole('status', { name: 'Active locale' })).toHaveTextContent('nb-NO');
    expect(screen.getByRole('status', { name: 'Offer title' })).toHaveTextContent(
      'Tilbudsoversikt',
    );
    expect(screen.getByRole('status', { name: 'Save action' })).toHaveTextContent('Lagre');
    expect(screen.getByRole('status', { name: 'AI Studio title' })).toHaveTextContent(
      'AI Studio er ikke tilkoblet',
    );
    expect(screen.getByRole('status', { name: 'Critical block' })).toHaveTextContent(
      'Denne blokken ble ikke gjenkjent. Viser rådata.',
    );
    expect(screen.getByRole('status', { name: 'Rows singular' })).toHaveTextContent('1 rad');
    expect(screen.getByRole('status', { name: 'Rows plural' })).toHaveTextContent('3 rader');
    expect(screen.getByRole('status', { name: 'Requests sent' })).toHaveTextContent(
      'Sendte forespørsler: 2',
    );
  });
});

describe('CW-P51 dil kurallari: cevrilmeyecek adlar, Fince yalin sayi yapisi ve belge dili', () => {
  it('cevrilmeyecek AI Studio adi sv, nb ve fi kataloglarinda korunur', () => {
    for (const lang of DRAFT_LANGUAGES) {
      const title = translate(lang, 'aiStudio.notConnected.title');
      expect(title).toContain('AI Studio');
      expect(title).not.toBe(enGB['aiStudio.notConnected.title']);
    }
  });

  it('Fince sayili iletilerde sayiya veya yer tutucuya ek eklenmez', () => {
    const fiCatalog = CATALOGS['fi-FI'] ?? {};
    expect(Object.keys(fiCatalog).length).toBe(Object.keys(enGB).length);
    for (const [key, message] of Object.entries(fiCatalog)) {
      expect(message, key).not.toMatch(/(?:\{[A-Za-z0-9_]+\}|#)[:-]?[\p{L}]/u);
    }

    expect(translate('fi', 'demo.idempotency.requestCount', { count: 1 })).toBe(
      'Lähetetyt pyynnöt: 1',
    );
    expect(translate('fi', 'demo.idempotency.requestCount', { count: 5 })).toBe(
      'Lähetetyt pyynnöt: 5',
    );
    expect(translate('fi', 'genui.table.rowCount', { count: 1 })).toBe('1 rivi');
    expect(translate('fi', 'genui.table.rowCount', { count: 3 })).toBe('3 riviä');
  });

  it.each([
    ['sv-SE', 'sv', 'sv-SE'],
    ['nb-NO', 'nb', 'nb-NO'],
    ['fi-FI', 'fi', 'fi-FI'],
  ] as const)(
    'resolveDocumentLanguage(%s) dil ve <html lang> degerini kurar',
    (raw, language, lang) => {
      expect(resolveDocumentLanguage(raw)).toEqual({
        locale: lang,
        language,
        lang,
        dir: 'ltr',
      });
    },
  );
});
