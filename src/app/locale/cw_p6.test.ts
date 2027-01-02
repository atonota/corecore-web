import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import dayjs from 'dayjs';
import localeData from 'dayjs/plugin/localeData';
import weekday from 'dayjs/plugin/weekday';
import { createElement } from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import { AppProviders } from '../AppProviders';
import LocaleDemoPage from '../LocaleDemoPage';

import { UI_LOCALES, createFormatter, localeBundle, resolveLocale } from './index';
import { CATALOG_LANGUAGES } from './language';
import { CATALOGS, catalogNameFor, translateIn, variantChainFor } from './messages';

const EXPECTED_LOCALES = [
  ['tr-TR', 'Türkçe', 'tr'],
  ['ru-RU', 'Русский', 'en'],
  ['en-GB', 'English (UK)', 'en'],
  ['en-US', 'English (US)', 'en'],
  ['en-CA', 'English (Canada)', 'en'],
  ['fr-CA', 'Français (Canada)', 'en'],
  ['de-CH', 'Deutsch (Schweiz)', 'en'],
  ['fr-CH', 'Français (Suisse)', 'en'],
  ['it-CH', 'Italiano (Svizzera)', 'en'],
  ['sv-SE', 'Svenska', 'en'],
  ['nb-NO', 'Norsk bokmål', 'en'],
  ['fi-FI', 'Suomi', 'en'],
  ['fr-FR', 'Français', 'en'],
  ['de-DE', 'Deutsch', 'en'],
  ['es-ES', 'Español', 'en'],
  ['en-AU', 'English (Australia)', 'en'],
] as const;

async function chooseDemoLocale(optionName: string) {
  const combobox = screen.getByRole('combobox');
  fireEvent.mouseDown(combobox);
  const matches = await screen.findAllByText(optionName, {
    selector: '.ant-select-item-option-content *, .ant-select-item-option-content',
  });
  fireEvent.click(matches[matches.length - 1]!);
}

beforeAll(() => {
  dayjs.extend(localeData);
  dayjs.extend(weekday);
});

/** First weekday of the Day.js locale that the page's calendar reads (`DatePicker.lang.locale`). */
const pickerWeekStart = (container: HTMLElement) => {
  const name = container.querySelector('[data-picker-locale]')?.getAttribute('data-picker-locale');
  return dayjs()
    .locale(name ?? 'none')
    .localeData()
    .firstDayOfWeek();
};

/** The `@page` rules of the document. The print page size is one of them. */
const pageRules = () =>
  Array.from(document.querySelectorAll('style'), (style) => style.textContent ?? '')
    .filter((text) => text.startsWith('@page'))
    .join(' ');

afterEach(() => {
  cleanup();
  window.history.replaceState({}, '', '/');
});

describe('CW-P6: 16 target market locale tags and 10 catalogue languages', () => {
  it('lists the 10 catalogue languages and 16 locale tags in target market order with native names', () => {
    expect(CATALOG_LANGUAGES).toEqual(['tr', 'en', 'ru', 'de', 'fr', 'it', 'sv', 'nb', 'fi', 'es']);
    expect(UI_LOCALES.map(({ tag, name, language }) => [tag, name, language])).toEqual(
      EXPECTED_LOCALES,
    );
  });

  it('resolves exact variant tags and maps bare root codes to their canonical locale tag', () => {
    expect(resolveLocale('en-US')).toBe('en-US');
    expect(resolveLocale('en-CA')).toBe('en-CA');
    expect(resolveLocale('en-AU')).toBe('en-AU');
    expect(resolveLocale('fr-CA')).toBe('fr-CA');
    expect(resolveLocale('fr-CH')).toBe('fr-CH');
    expect(resolveLocale('de-CH')).toBe('de-CH');
    expect(resolveLocale('it-CH')).toBe('it-CH');
    expect(resolveLocale('de')).toBe('de-DE');
    expect(resolveLocale('fr')).toBe('fr-FR');
    expect(resolveLocale('en')).toBe('en-GB');
    expect(resolveLocale('it')).toBe('it-CH');
    expect(resolveLocale('nb')).toBe('nb-NO');
  });
});

describe('CW-P6-A: en-US and region US give Sunday week start and Letter print page size', () => {
  it('sets Sunday on Ant Design DatePicker and Day.js and writes Letter @page rule on /_demo/locale', async () => {
    window.history.replaceState({}, '', '/_demo/locale?region=US&currency=USD&tz=America/New_York');
    const { container } = render(
      createElement(AppProviders, { engines: false, children: createElement(LocaleDemoPage) }),
    );

    expect(container.querySelector('select')).toBeNull();
    await chooseDemoLocale('English (US)');

    await waitFor(() => {
      expect(screen.getByRole('status', { name: 'Format locale' })).toHaveTextContent('en-US');
    });

    expect(dayjs().localeData().firstDayOfWeek()).toBe(0);
    expect(pageRules()).toBe('@page { size: Letter; }');

    // Vitest gives antd its own Day.js copy, so the browser test reads the calendar header.
    expect(pickerWeekStart(container)).toBe(0);
  }, 15_000);

  it('prefers region over locale tag for week start and uses Letter only in US and CA', async () => {
    window.history.replaceState({}, '', '/_demo/locale?region=CA&currency=CAD');
    render(
      createElement(AppProviders, { engines: false, children: createElement(LocaleDemoPage) }),
    );

    await waitFor(() => {
      expect(dayjs().localeData().firstDayOfWeek()).toBe(0);
      expect(pageRules()).toBe('@page { size: Letter; }');
    });

    cleanup();
    window.history.replaceState({}, '', '/_demo/locale?region=GB&currency=GBP');
    render(
      createElement(AppProviders, { engines: false, children: createElement(LocaleDemoPage) }),
    );
    await chooseDemoLocale('English (US)');

    await waitFor(() => {
      expect(screen.getByRole('status', { name: 'Format locale' })).toHaveTextContent('en-US');
      expect(dayjs().localeData().firstDayOfWeek()).toBe(1);
    });
    expect(pageRules()).toBe('@page { size: A4; }');
  }, 15_000);
});

describe('CW-P6-B: de-CH number formatting, Monday week start and variant diff inheritance', () => {
  it('formats 1234567.89 with apostrophe thousands separator and dot decimal separator and starts week on Monday', async () => {
    window.history.replaceState({}, '', '/_demo/locale');
    const { container } = render(
      createElement(AppProviders, { engines: false, children: createElement(LocaleDemoPage) }),
    );

    await chooseDemoLocale('Deutsch (Schweiz)');

    await waitFor(() => {
      expect(screen.getByRole('status', { name: 'Format locale' })).toHaveTextContent('de-CH');
    });

    const formatted = createFormatter({ language: 'en', locale: 'de-CH' }).number(1234567.89);
    expect(formatted).toMatch(/^1['\u2019]234['\u2019]567\.89$/);
    expect(screen.getByText(/1['\u2019]234['\u2019]567\.89/)).toBeInTheDocument();

    expect(dayjs().localeData().firstDayOfWeek()).toBe(1);
    // Without a region the browser keeps its own paper size.
    expect(pageRules()).toBe('');

    // Vitest gives antd its own Day.js copy, so the browser test reads the calendar header.
    expect(pickerWeekStart(container)).toBe(1);
  }, 15_000);

  it('keeps only variant differences in de-CH and inherits shared German lines from de', () => {
    const deCatalog = CATALOGS['de'] ?? {};
    const deChCatalog = CATALOGS['de-CH'] ?? {};
    const deChKeys = Object.keys(deChCatalog);
    expect(deChKeys.length).toBeGreaterThan(0);
    for (const key of deChKeys) {
      expect(deChCatalog[key as keyof typeof deChCatalog]).not.toBe(
        deCatalog[key as keyof typeof deCatalog],
      );
      expect(String(deChCatalog[key as keyof typeof deChCatalog])).not.toContain('ß');
    }
  });
});

describe('CW-P6-C: fr-CA fallback chain resolves full tag, then root language fr, then en-GB', () => {
  it('looks up fr-CA, then fr, then en-GB in the product catalogues', () => {
    expect(variantChainFor('fr-CA')).toEqual(['fr-CA', 'fr', 'en-GB']);
    expect(variantChainFor('fr-CH')).toEqual(['fr-CH', 'fr', 'en-GB']);
    expect(catalogNameFor('ru-RU')).toBe('ru');
    expect(CATALOGS['fr-CA']?.['localeDemo.language']).toBeUndefined();
    expect(translateIn('fr-CA', 'localeDemo.due')).toBe('Date d’échéance');
    expect(translateIn('fr-CA', 'localeDemo.language')).toBe('Langue');
    expect(translateIn('fr-CA', 'localeDemo.draft')).toBe('Draft');
  });

  it('renders fr and en-GB fallback messages on /_demo/locale when fr-CA misses keys', async () => {
    window.history.replaceState({}, '', '/_demo/locale');
    render(
      createElement(AppProviders, { engines: false, children: createElement(LocaleDemoPage) }),
    );

    await chooseDemoLocale('Français (Canada)');

    await waitFor(() => {
      expect(screen.getByRole('status', { name: /Format locale/ })).toHaveTextContent('fr-CA');
    });

    expect(screen.getByText('Langue')).toBeInTheDocument();
    expect(screen.getByText('Draft')).toBeInTheDocument();
  });
});

describe('CW-P6-D: lazy locale chunk loading within the size limit', () => {
  it('loads only the Turkish and British antd files lazily and imports no Day.js language file', () => {
    const source = readFileSync(join(import.meta.dirname, 'locale-map.ts'), 'utf8');
    expect(source).not.toMatch(/^\s*import\s+[\w*{}\s,]+\s+from\s+['"]antd\/(?:es\/)?locale\//m);
    expect(source).toMatch(/import\(\s*['"]antd\/es\/locale\/tr_TR['"]\)/);
    expect(source).toMatch(/import\(\s*['"]antd\/es\/locale\/en_GB['"]\)/);
    expect(source).not.toMatch(/dayjs\/locale\//);
  });

  it('provides an antd and Day.js bundle for all 16 locales including de-CH, en-CA and en-AU', () => {
    expect(UI_LOCALES).toHaveLength(16);
    for (const { tag } of UI_LOCALES) {
      const bundle = localeBundle(tag);
      expect(bundle.intl).toBe(tag);
      expect(bundle.antd.locale).toBeTruthy();
      expect(bundle.dayjs).toBeTruthy();
    }
  });

  it('builds the Day.js words and first weekday of a tag from Intl', () => {
    const words = (tag: (typeof UI_LOCALES)[number]['tag']) =>
      dayjs.Ls[localeBundle(tag).dayjs] as ILocale;
    expect(words('de-CH').months?.[2]).toBe('März');
    expect(words('de-CH').weekStart).toBe(1);
    expect(words('fi-FI').weekdaysMin?.[1]).toBe('ma');
    expect(words('ru-RU').monthsShort).toHaveLength(12);
    expect(words('en-CA').weekStart).toBe(0);
    expect(words('en-AU').weekStart).toBe(1);
  });
});
