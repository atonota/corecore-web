// CW-P4: billing, data transfer and provider texts live in the shared catalogue.
// - A: the `en-GB` language shows the three pages in English.
// - B: a billing error text missing in an open language fails the release gate (`critical.test.ts`).
// - C: country names come from `Intl.DisplayNames` in the chosen language. The catalogue has none.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CATALOGS, SOURCE_CATALOG, catalogNameFor, translate } from '@/app/locale/messages';
import { enGB } from '@/app/locale/messages/en-GB';
import { tr } from '@/app/locale/messages/tr';
import {
  CRITICAL_MESSAGES,
  criticalKeys,
  missingCriticalMessages,
} from '@/app/locale/messages/critical';

import ProvidersPage from '../ai-providers/Page';
import DataTransferPage from '../data-transfer/Page';
import { ModuleProvider, type ModuleClient } from '../runtime';
import { serverCountryFormat } from './demo/fake-billing-server';
import type { BillingClient } from './model';
import BillingPage from './Page';

afterEach(cleanup);

const billing: BillingClient = {
  getCountryFormat: vi.fn((country: string) => Promise.resolve(serverCountryFormat(country))),
  saveBillingDraft: vi.fn().mockResolvedValue({ tax_id_check: null }),
  // The terms never arrive in these tests. The page shows its loading text.
  getTerms: vi.fn().mockReturnValue(new Promise(vi.fn())),
  acceptTerms: vi.fn(),
};

function renderModule(page: () => JSX.Element, locale: 'en' | 'tr', client: ModuleClient = {}) {
  return render(
    createElement(ModuleProvider, {
      value: { tenant: 'example-site', user: 'example-user', mode: 'example', locale, client },
      children: createElement(page),
    }),
  );
}

const BILLING_ERRORS = [
  'billing.error.name',
  'billing.error.country',
  'billing.error.formatFailed',
  'billing.error.line1',
  'billing.error.line2',
  'billing.error.district',
  'billing.error.province',
  'billing.error.city',
  'billing.error.region',
  'billing.error.postalCode',
  'billing.error.postalCodeInvalid',
  'billing.error.saveFailed',
  'billing.error.taxIdInvalid',
  'billing.error.taxInvalid',
  'billing.error.termsFailed',
  'billing.error.acceptFailed',
] as const;

describe('CW-P4-A: the three pages read the shared catalogue', () => {
  it('the catalogue holds the page texts under their area prefix', () => {
    expect(translate('en', 'billing.title')).toBe('Billing details');
    expect(translate('tr', 'billing.title')).toBe('Fatura bilgileri');
    expect(translate('en', 'dataTransfer.title')).toBe('Data transfer');
    expect(translate('tr', 'dataTransfer.title')).toBe('Veri aktarımı');
    expect(translate('en', 'providers.title')).toBe('AI providers');
    expect(translate('tr', 'providers.title')).toBe('Yapay zekâ sağlayıcıları');
  });

  it('every new key has a Turkish translation', () => {
    const own = Object.keys(enGB).filter((key) => /^(billing|dataTransfer|providers)\./.test(key));
    expect(own.length).toBeGreaterThan(100);
    for (const key of own) expect(tr[key as keyof typeof tr], key).toBeTruthy();
  });

  it('en-GB shows the billing page in English', async () => {
    renderModule(BillingPage, 'en', { billing: () => Promise.resolve(billing) });
    expect(await screen.findByText('Billing address')).toBeTruthy();
    expect(screen.getByText('Save draft')).toBeTruthy();
    expect(screen.queryByText('Fatura adresi')).toBeNull();
  });

  it('en-GB shows the data transfer page in English', () => {
    renderModule(DataTransferPage, 'en');
    expect(screen.getByRole('heading', { name: 'Data transfer' })).toBeTruthy();
    expect(screen.queryByText('Veri aktarımı')).toBeNull();
  });

  it('en-GB shows the provider page in English', () => {
    renderModule(ProvidersPage, 'en');
    expect(screen.getByRole('heading', { name: 'AI providers' })).toBeTruthy();
    expect(screen.queryByText('Yapay zekâ sağlayıcıları')).toBeNull();
  });
});

describe('CW-P4-B: billing errors are critical messages', () => {
  it('the critical list holds every billing error text', () => {
    expect(criticalKeys(Object.keys(enGB), CRITICAL_MESSAGES)).toEqual(
      expect.arrayContaining([...BILLING_ERRORS]),
    );
  });

  it.each(BILLING_ERRORS)('a missing Turkish %s fails the release gate', (key) => {
    const name = catalogNameFor('tr') as string;
    const gaps = missingCriticalMessages({
      catalogs: { ...CATALOGS, [name]: { ...CATALOGS[name], [key]: undefined } },
      source: SOURCE_CATALOG,
      openLocales: ['en-GB', 'tr'],
      critical: CRITICAL_MESSAGES,
      catalogFor: catalogNameFor,
    });
    expect(gaps).toEqual([{ locale: 'tr', key }]);
  });
});

describe('CW-P4-C: country names follow the chosen language', () => {
  async function countryOptions(locale: 'en' | 'tr', label: string) {
    renderModule(BillingPage, locale, { billing: () => Promise.resolve(billing) });
    fireEvent.mouseDown(await screen.findByLabelText(label));
    return (await screen.findAllByRole('option')).length;
  }

  it('tr-TR shows Almanya', async () => {
    await countryOptions('tr', 'Ülke veya bölge');
    expect(
      await screen.findAllByText('Almanya', { selector: '.ant-select-item-option-content' }),
    ).not.toHaveLength(0);
    expect(screen.queryByText('Germany')).toBeNull();
  });

  it('en-GB shows Germany', async () => {
    await countryOptions('en', 'Country or region');
    expect(
      await screen.findAllByText('Germany', { selector: '.ant-select-item-option-content' }),
    ).not.toHaveLength(0);
    expect(screen.queryByText('Almanya')).toBeNull();
  });

  it('the catalogue holds no country name', () => {
    for (const catalog of Object.values(CATALOGS)) {
      const texts = Object.values(catalog);
      for (const name of ['Germany', 'Almanya', 'United Kingdom', 'Birleşik Krallık'])
        expect(texts, name).not.toContain(name);
    }
  });
});
