import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DatePicker } from 'antd';
import dayjs from 'dayjs';
import localeData from 'dayjs/plugin/localeData';
import weekday from 'dayjs/plugin/weekday';
import { createElement } from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import { AppProviders } from '../AppProviders';
import LocaleDemoPage from '../LocaleDemoPage';

import {
  SUPPORTED_LANGUAGES,
  UI_LOCALES,
  createFormatter,
  localeBundle,
  resolveLocale,
} from './index';
import { preloadAllLocaleBundles, registerDayjsLocaleFn } from './locale-map';
import { CATALOGS } from './messages';
import { createTranslator } from './messages/format-message';

const EXPECTED_LOCALES = [
  ['tr-TR', 'Türkçe', 'tr'],
  ['ru-RU', 'Русский', 'ru'],
  ['en-GB', 'English (UK)', 'en'],
  ['en-US', 'English (US)', 'en'],
  ['en-CA', 'English (Canada)', 'en'],
  ['fr-CA', 'Français (Canada)', 'fr'],
  ['de-CH', 'Deutsch (Schweiz)', 'de'],
  ['fr-CH', 'Français (Suisse)', 'fr'],
  ['it-CH', 'Italiano (Svizzera)', 'it'],
  ['sv-SE', 'Svenska', 'sv'],
  ['nb-NO', 'Norsk bokmål', 'nb'],
  ['fi-FI', 'Suomi', 'fi'],
  ['fr-FR', 'Français', 'fr'],
  ['de-DE', 'Deutsch', 'de'],
  ['es-ES', 'Español', 'es'],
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

beforeAll(async () => {
  dayjs.extend(localeData);
  dayjs.extend(weekday);
  await preloadAllLocaleBundles();
  // Sync Vitest's pre-bundled `antd` internal Day.js locale registry with the app's Day.js registry.
  const probeView = render(
    createElement(DatePicker, {
      open: true,
      disabledDate: (probe) => {
        const fn = (probe as unknown as { $utils?: () => { l?: typeof dayjs.locale } }).$utils?.()
          .l;
        if (fn) registerDayjsLocaleFn(fn);
        return false;
      },
    }),
  );
  probeView.unmount();
  cleanup();
});

afterEach(() => {
  cleanup();
  window.history.replaceState({}, '', '/');
  document.getElementById('corecore-print-page')?.remove();
  document.documentElement.removeAttribute('data-print-page');
});

describe('CW-P6: 16 target market locale tags and 10 catalogue languages', () => {
  it('lists the 10 catalogue languages and 16 locale tags in target market order with native names', () => {
    expect(SUPPORTED_LANGUAGES).toEqual([
      'tr',
      'en',
      'ru',
      'de',
      'fr',
      'it',
      'sv',
      'nb',
      'fi',
      'es',
    ]);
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
    expect(document.getElementById('corecore-print-page')?.textContent).toContain(
      '@page { size: Letter; }',
    );
    expect(document.documentElement.getAttribute('data-print-page')).toBe('Letter');

    const pickerInput = container.querySelector<HTMLElement>('.ant-picker input');
    expect(pickerInput).not.toBeNull();
    fireEvent.mouseDown(pickerInput!);
    fireEvent.click(pickerInput!);

    await waitFor(() => {
      const headers = Array.from(document.querySelectorAll('.ant-picker-content thead th')).map(
        (th) => th.textContent?.trim(),
      );
      expect(headers[0]).toBe('Su');
    });
  }, 15_000);

  it('prefers region over locale tag for week start and uses Letter only in US and CA', async () => {
    window.history.replaceState({}, '', '/_demo/locale?region=CA&currency=CAD');
    render(
      createElement(AppProviders, { engines: false, children: createElement(LocaleDemoPage) }),
    );

    await waitFor(() => {
      expect(dayjs().localeData().firstDayOfWeek()).toBe(0);
    });
    expect(document.getElementById('corecore-print-page')?.textContent).toContain(
      '@page { size: Letter; }',
    );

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
    expect(document.getElementById('corecore-print-page')?.textContent).toContain(
      '@page { size: A4; }',
    );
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

    const formatted = createFormatter({ language: 'de' as never, locale: 'de-CH' as never }).number(
      1234567.89,
    );
    expect(formatted).toMatch(/^1['\u2019]234['\u2019]567\.89$/);
    expect(screen.getByText(/1['\u2019]234['\u2019]567\.89/)).toBeInTheDocument();

    expect(dayjs().localeData().firstDayOfWeek()).toBe(1);
    expect(document.getElementById('corecore-print-page')?.textContent).toContain(
      '@page { size: A4; }',
    );

    const pickerInput = container.querySelector<HTMLElement>('.ant-picker input');
    expect(pickerInput).not.toBeNull();
    fireEvent.mouseDown(pickerInput!);
    fireEvent.click(pickerInput!);

    await waitFor(() => {
      const headers = Array.from(document.querySelectorAll('.ant-picker-content thead th')).map(
        (th) => th.textContent?.trim(),
      );
      expect(headers[0]).toBe('Mo');
    });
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
  it('falls back from fr-CA to fr and then to en-GB in createTranslator', () => {
    const sample = createTranslator({
      source: 'en-GB',
      catalogs: {
        'en-GB': {
          'item.variant': 'Colour',
          'item.root': 'Summary',
          'item.source': 'Draft',
        },
        fr: {
          'item.variant': 'Couleur (France)',
          'item.root': 'Résumé',
        },
        'fr-CA': {
          'item.variant': 'Couleur (Canada)',
        },
      },
    });

    expect(sample('fr-CA', 'item.variant')).toBe('Couleur (Canada)');
    expect(sample('fr-CA', 'item.root')).toBe('Résumé');
    expect(sample('fr-CA', 'item.source')).toBe('Draft');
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

describe('CW-P6-D: lazy locale chunk loading and root antd fallback', () => {
  it('does not statically import antd or Day.js locale files in locale-map.ts', () => {
    const source = readFileSync(join(import.meta.dirname, 'locale-map.ts'), 'utf8');
    expect(source).not.toMatch(/^\s*import\s+[\w*{}\s,]+\s+from\s+['"]antd\/(?:es\/)?locale\//m);
    expect(source).not.toMatch(/^\s*import\s+['"]dayjs\/locale\//m);
    expect(source).toMatch(/import\(\s*['"]antd\/(?:es\/)?locale\//);
    expect(source).toMatch(/import\(\s*['"]dayjs\/locale\//);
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
});
