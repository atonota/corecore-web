// Billing address, subdivision selector, postal code rule and country tax ID label for 13 markets (CW-P17).
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createApiClient, createCsrfStore, readApiConfig } from '@/api';

import { createModuleClient } from '../client';
import { ModuleProvider, type ModuleEnvironment, type RequestOptions } from '../runtime';
import {
  BILLING_COUNTRIES,
  type AddressField,
  type BillingClient,
  type TermsQuery,
  type TermsText,
} from './model';
import BillingPage from './Page';

afterEach(cleanup);

interface SubdivisionItem {
  code: string;
  name: string;
}

interface ServerCountryFormat {
  billing_country: string;
  format_key: string;
  fields: readonly AddressField[];
  required: readonly AddressField[];
  postal_code_pattern: string | null;
  postal_code_kind?: 'postal_code' | 'zip';
  region_kind?: 'region' | 'state' | 'province';
  subdivisions?: readonly SubdivisionItem[];
  tax_id_rule?: {
    kind:
      | 'default'
      | 'vkn_tckn'
      | 'inn'
      | 'vat'
      | 'ein'
      | 'bn'
      | 'uid'
      | 'mva'
      | 'alv'
      | 'tva'
      | 'ust_idnr'
      | 'nif'
      | 'abn';
    pattern: string | null;
  } | null;
}

type ExtendedBillingClient = BillingClient & {
  getCountryFormat: (country: string, options: RequestOptions) => Promise<ServerCountryFormat>;
};

const sampleTerms: Record<'en' | 'tr', TermsText> = {
  en: {
    terms_id: 'terms-of-use',
    terms_version: '2026-11-01',
    jurisdiction: 'US',
    locale: 'en-GB',
    document_type: 'terms_of_use',
    text: 'You use the service under these terms.',
    text_sha256: '0'.repeat(64),
  },
  tr: {
    terms_id: 'terms-of-use',
    terms_version: '2026-11-01',
    jurisdiction: 'TR',
    locale: 'tr',
    document_type: 'terms_of_use',
    text: 'Hizmeti bu koşullarla kullanırsınız.',
    text_sha256: '0'.repeat(64),
  },
};

const FORMATS: Record<string, ServerCountryFormat> = {
  US: {
    billing_country: 'US',
    format_key: 'US',
    fields: ['line1', 'line2', 'city', 'region', 'postal_code'],
    required: ['line1', 'city', 'region', 'postal_code'],
    postal_code_pattern: '^[0-9]{5}(?:[ -][0-9]{4})?$',
    postal_code_kind: 'zip',
    region_kind: 'state',
    subdivisions: [
      { code: 'CA', name: 'California' },
      { code: 'NY', name: 'New York' },
    ],
    tax_id_rule: { kind: 'ein', pattern: '^[0-9]{2}-?[0-9]{7}$' },
  },
  CA: {
    billing_country: 'CA',
    format_key: 'CA',
    fields: ['line1', 'line2', 'city', 'region', 'postal_code'],
    required: ['line1', 'city', 'region', 'postal_code'],
    postal_code_pattern:
      '^[ABCEGHJ-NPRSTVXY][0-9][ABCEGHJ-NPRSTV-Z][ -]?[0-9][ABCEGHJ-NPRSTV-Z][0-9]$',
    postal_code_kind: 'postal_code',
    region_kind: 'province',
    subdivisions: [
      { code: 'ON', name: 'Ontario' },
      { code: 'QC', name: 'Quebec' },
    ],
    tax_id_rule: { kind: 'bn', pattern: '^[0-9]{9}(?: ?[A-Z]{2} ?[0-9]{4})?$' },
  },
  CH: {
    billing_country: 'CH',
    format_key: 'CH',
    fields: ['line1', 'line2', 'postal_code', 'city'],
    required: ['line1', 'postal_code', 'city'],
    postal_code_pattern: '^[1-9][0-9]{3}$',
    tax_id_rule: {
      kind: 'uid',
      pattern: '^(?:CHE-?[0-9]{3}\\.?[0-9]{3}\\.?[0-9]{3})(?: ?(?:MWST|TVA|IVA))?$',
    },
  },
  AU: {
    billing_country: 'AU',
    format_key: 'AU',
    fields: ['line1', 'line2', 'city', 'region', 'postal_code'],
    required: ['line1', 'city', 'region', 'postal_code'],
    postal_code_pattern: '^[0-9]{4}$',
    region_kind: 'state',
    subdivisions: [
      { code: 'NSW', name: 'New South Wales' },
      { code: 'VIC', name: 'Victoria' },
    ],
    tax_id_rule: { kind: 'abn', pattern: '^(?:[0-9]{2} ?[0-9]{3} ?[0-9]{3} ?[0-9]{3})$' },
  },
  SE: {
    billing_country: 'SE',
    format_key: 'SE',
    fields: ['line1', 'postal_code', 'city'],
    required: ['line1', 'postal_code', 'city'],
    postal_code_pattern: '^(?:SE-)?[0-9]{3} ?[0-9]{2}$',
    tax_id_rule: { kind: 'vat', pattern: '^(?:SE ?)?[0-9]{6}-?[0-9]{4}01$' },
  },
};

function makeClient(overrides: Partial<ExtendedBillingClient> = {}): ExtendedBillingClient {
  return {
    getCountryFormat: vi.fn((country: string) => {
      const found = FORMATS[country];
      if (!found) return Promise.reject(new Error(`Unknown format: ${country}`));
      return Promise.resolve(found);
    }),
    saveBillingDraft: vi.fn().mockResolvedValue({ tax_id_check: null }),
    getTerms: vi.fn((_id: string, query: TermsQuery) =>
      Promise.resolve({
        ...(query.locale.startsWith('tr') ? sampleTerms.tr : sampleTerms.en),
        jurisdiction: query.country,
      }),
    ),
    acceptTerms: vi.fn().mockImplementation((body) =>
      Promise.resolve({
        acceptance_id: 'acc-0001',
        ...body,
        user: 'example-sub',
        accepted_at: '2026-12-26T09:30:00Z',
      }),
    ),
    ...overrides,
  };
}

function renderBilling(
  billing: ExtendedBillingClient,
  options: { locale?: 'en' | 'tr'; languageTag?: string } = { locale: 'tr', languageTag: 'tr-TR' },
) {
  const value = {
    tenant: 'example-site',
    user: 'example-user',
    mode: 'example',
    ...(options.locale ? { locale: options.locale } : {}),
    ...(options.languageTag ? { languageTag: options.languageTag } : {}),
    client: { billing: () => Promise.resolve(billing as BillingClient) },
  } as ModuleEnvironment;
  return render(createElement(ModuleProvider, { value, children: createElement(BillingPage) }));
}

async function choose(label: string | RegExp, option: string) {
  const selectInput = await screen.findByLabelText(label);
  fireEvent.mouseDown(selectInput);
  const items = await screen.findAllByText(option, {
    selector: '.ant-select-item-option-content',
  });
  fireEvent.click(items[items.length - 1]!);
}

function changeField(label: string | RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe('CW-P17 billing form for 13 target markets', () => {
  it('offers the exact 13 markets in Ülke veya bölge with Intl.DisplayNames and branded Select', async () => {
    expect(BILLING_COUNTRIES).toEqual([
      'TR',
      'RU',
      'GB',
      'US',
      'CA',
      'CH',
      'SE',
      'NO',
      'FI',
      'FR',
      'DE',
      'ES',
      'AU',
    ]);

    const billing = makeClient();
    const { container } = renderBilling(billing, { locale: 'tr', languageTag: 'tr-TR' });
    const countryInput = await screen.findByLabelText('Ülke veya bölge');
    expect(countryInput).toHaveAttribute('role', 'combobox');
    expect(countryInput.closest('.atonota-select')).not.toBeNull();
    expect(container.querySelector('select')).toBeNull();

    fireEvent.mouseDown(countryInput);
    const trNames = new Intl.DisplayNames(['tr-TR'], { type: 'region' });
    for (const code of ['TR', 'US', 'CA', 'CH', 'AU']) {
      const expectedName = trNames.of(code)!;
      expect(
        await screen.findAllByText(expectedName, { selector: '.ant-select-item-option-content' }),
      ).not.toHaveLength(0);
    }
  });

  it('CW-P17-A: US shows a branded state Select and a ZIP code field from the server format', async () => {
    const billing = makeClient();
    const { container } = renderBilling(billing, { locale: 'tr', languageTag: 'tr-TR' });
    const usName = new Intl.DisplayNames(['tr-TR'], { type: 'region' }).of('US')!;
    await choose('Ülke veya bölge', usName);

    expect(billing.getCountryFormat).toHaveBeenCalledWith('US', expect.anything());
    const stateSelect = await screen.findByLabelText('Eyalet');
    expect(stateSelect).toHaveAttribute('role', 'combobox');
    expect(stateSelect.closest('.atonota-select')).not.toBeNull();
    expect(container.querySelector('select')).toBeNull();

    const zipInput = screen.getByLabelText('ZIP kodu');
    expect(zipInput).toHaveAttribute('aria-required', 'true');

    await choose('Eyalet', 'California');
    changeField(/^Ad ya da şirket unvanı/, 'Örnek Şirket');
    changeField(/^Adres$/, '100 Main Street');
    changeField(/^Şehir$/, 'San Francisco');
    changeField('ZIP kodu', '94105');

    fireEvent.click(screen.getByRole('button', { name: 'Taslağı kaydet' }));
    await waitFor(() => expect(billing.saveBillingDraft).toHaveBeenCalledTimes(1));
    const [saved] = vi.mocked(billing.saveBillingDraft!).mock.calls[0]!;
    expect(saved.billing_address).toEqual({
      billing_country: 'US',
      line1: '100 Main Street',
      line2: null,
      city: 'San Francisco',
      region: 'CA',
      postal_code: '94105',
    });
  });

  it('CW-P17-B: CA validates postal code immediately against server rule and accepts K1A 0B1', async () => {
    const billing = makeClient();
    renderBilling(billing, { locale: 'tr', languageTag: 'tr-TR' });
    const caName = new Intl.DisplayNames(['tr-TR'], { type: 'region' }).of('CA')!;
    await choose('Ülke veya bölge', caName);

    const postalInput = await screen.findByLabelText('Posta kodu');
    changeField('Posta kodu', '12345');
    expect(
      await screen.findByText('Seçilen ülke için geçerli bir posta kodu yazın.'),
    ).toBeInTheDocument();
    expect(postalInput).toHaveAttribute('aria-invalid', 'true');

    changeField('Posta kodu', 'K1A 0B1');
    await waitFor(() =>
      expect(
        screen.queryByText('Seçilen ülke için geçerli bir posta kodu yazın.'),
      ).not.toBeInTheDocument(),
    );
    expect(postalInput).not.toHaveAttribute('aria-invalid');

    changeField(/^Ad ya da şirket unvanı/, 'Örnek Kurum');
    changeField(/^Adres$/, '111 Wellington Street');
    changeField(/^Şehir$/, 'Ottawa');
    await choose(/^(?:Eyalet|İl)$/, 'Ontario');
    fireEvent.click(screen.getByRole('button', { name: 'Taslağı kaydet' }));

    await waitFor(() => expect(billing.saveBillingDraft).toHaveBeenCalledTimes(1));
    const [saved] = vi.mocked(billing.saveBillingDraft!).mock.calls[0]!;
    expect(saved.billing_address).toMatchObject({
      billing_country: 'CA',
      region: 'ON',
      postal_code: 'K1A 0B1',
    });
  });

  it('CW-P17-C: CH labels tax number as UID, AU as ABN, and wrong CH UID shows catalog error under the field', async () => {
    const billing = makeClient();
    renderBilling(billing, { locale: 'tr', languageTag: 'tr-TR' });
    const trNames = new Intl.DisplayNames(['tr-TR'], { type: 'region' });

    await choose('Ülke veya bölge', trNames.of('AU')!);
    expect(await screen.findByLabelText(/^ABN\b/)).toBeInTheDocument();

    await choose('Ülke veya bölge', trNames.of('CH')!);
    const uidInput = await screen.findByLabelText(/^UID\b/);
    changeField(/^UID\b/, 'CHE-123');

    const error = await screen.findByText('Seçilen ülke için geçerli bir vergi numarası yazın.');
    expect(uidInput).toHaveAttribute('aria-invalid', 'true');
    expect(uidInput.getAttribute('aria-describedby')).toContain(error.id);
    expect(uidInput.closest('.billing-field')).toContainElement(error);

    changeField(/^Ad ya da şirket unvanı/, 'Örnek AG');
    changeField(/^Adres$/, 'Bahnhofstrasse 1');
    changeField('Posta kodu', '8001');
    changeField(/^Şehir$/, 'Zürich');
    fireEvent.click(screen.getByRole('button', { name: 'Taslağı kaydet' }));
    expect(billing.saveBillingDraft).not.toHaveBeenCalled();

    changeField(/^UID\b/, 'CHE-116.281.710');
    await waitFor(() =>
      expect(
        screen.queryByText('Seçilen ülke için geçerli bir vergi numarası yazın.'),
      ).not.toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Taslağı kaydet' }));
    await waitFor(() => expect(billing.saveBillingDraft).toHaveBeenCalledTimes(1));
  });

  it('CW-P17-D and server wiring: renders ru-RU labels with Intl.DisplayNames and wires get_address_format on the real client', async () => {
    const billing = makeClient();
    renderBilling(billing, { languageTag: 'ru-RU' });

    expect(await screen.findByLabelText('Страна или регион')).toBeInTheDocument();
    const ruUsName = new Intl.DisplayNames(['ru-RU'], { type: 'region' }).of('US')!;
    await choose('Страна или регион', ruUsName);
    expect(await screen.findByLabelText('Штат')).toBeInTheDocument();
    expect(screen.getByLabelText('ZIP-код')).toBeInTheDocument();

    const api = createApiClient({
      config: readApiConfig({}, 'https://example.test'),
      csrf: createCsrfStore(),
    });
    const requestDocument = vi.spyOn(api, 'requestDocument').mockResolvedValue({
      ok: true,
      status: 200,
      etag: undefined,
      body: {
        message: {
          billing_country: 'SE',
          format_key: 'SE',
          fields: ['line1', 'postal_code', 'city'],
          required: ['line1', 'postal_code', 'city'],
          postal_code_pattern: '^[0-9]{5}$',
        },
      },
    });
    const moduleClient = createModuleClient(api);
    expect(moduleClient.billing).toBeTypeOf('function');
    const realBilling = (await act(() => moduleClient.billing!())) as ExtendedBillingClient;
    const format = await realBilling.getCountryFormat('SE', {});
    expect(requestDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'GET',
        path: '/api/method/platform_core.api.billing.get_address_format',
        query: { billing_country: 'SE' },
      }),
    );
    expect(format.fields).toEqual(['line1', 'postal_code', 'city']);
    expect(format.postal_code_pattern).toBe('^[0-9]{5}$');
  });

  it('takes fields, required rules and subdivisions strictly from the server response without code copying', async () => {
    const customServerFormat: ServerCountryFormat = {
      billing_country: 'NO',
      format_key: 'custom-NO',
      fields: ['postal_code', 'region', 'line1'],
      required: ['postal_code', 'region', 'line1'],
      postal_code_pattern: '^NO-[0-9]{4}$',
      region_kind: 'region',
      subdivisions: [{ code: '03', name: 'Oslo' }],
      tax_id_rule: { kind: 'mva', pattern: '^NO[0-9]{9}MVA$' },
    };
    const billing = makeClient({
      getCountryFormat: vi.fn().mockResolvedValue(customServerFormat),
    });
    renderBilling(billing, { locale: 'en', languageTag: 'en-GB' });
    const noName = new Intl.DisplayNames(['en-GB'], { type: 'region' }).of('NO')!;
    await choose('Country or region', noName);

    expect(await screen.findByLabelText('Region')).toHaveAttribute('role', 'combobox');
    expect(screen.queryByLabelText(/^City/)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^MVA\b/)).toBeInTheDocument();

    changeField('Postal code', '0150');
    expect(
      await screen.findByText('Enter a valid postal code for the selected billing country.'),
    ).toBeInTheDocument();
    changeField('Postal code', 'NO-0150');
    await waitFor(() =>
      expect(
        screen.queryByText('Enter a valid postal code for the selected billing country.'),
      ).not.toBeInTheDocument(),
    );
  });
});
