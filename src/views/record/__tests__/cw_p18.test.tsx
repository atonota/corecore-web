import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  LanguageProvider,
  createFormatter,
  formatPersonName,
  type SiteFormatting as LocaleFormatting,
} from '@/app/locale';
import { parseEmailAddress, toAsciiDomain } from '@/app/locale/email';
import { formatPhone, toE164Phone } from '@/app/locale/phone';
import { formatRecordMessage } from '../messages';
import { loadUserLocale } from '@/app/view-data';
import { sampleBootstrap } from '@/mocks/fixtures';

import { RecordView } from '../RecordView';
import type { DocTypeMeta, RecordDataAdapter, RecordDocument } from '../types';

const PERSON_CONTACT_META: DocTypeMeta = {
  schema: {
    name: 'Contact',
    module: 'Contacts',
    sensitivity: 'standard',
    title_field: 'first_name',
    search_fields: 'first_name,email_id',
    sort_field: 'modified',
    fields: [
      {
        fieldname: 'first_name',
        fieldtype: 'Data',
        label: 'Ad',
        reqd: true,
        read_only: false,
        component: 'input',
        sensitivity: 'standard',
      },
      {
        fieldname: 'last_name',
        fieldtype: 'Data',
        label: 'Soyad',
        reqd: true,
        read_only: false,
        component: 'input',
        sensitivity: 'standard',
      },
      {
        fieldname: 'pronunciation',
        fieldtype: 'Data',
        label: 'Okunuş',
        read_only: false,
        component: 'input',
        sensitivity: 'standard',
      },
      {
        fieldname: 'phone',
        fieldtype: 'Phone',
        label: 'Telefon',
        read_only: false,
        component: 'phone',
        sensitivity: 'standard',
      },
      {
        fieldname: 'email_id',
        fieldtype: 'Data',
        options: 'Email',
        label: 'E-posta',
        read_only: false,
        component: 'email',
        sensitivity: 'standard',
      },
    ],
  },
  child_tables: {},
  catalog_version: 2,
  meta_hash: 'aaaa',
  perm_version: 'bbbb',
  mobile_cache_allowed: false,
};

function createAdapter(initialRecord?: RecordDocument) {
  const saveRecord = vi.fn(async ({ data, name }) => ({
    name: name ?? 'CNT-0001',
    modified: '2026-12-26 10:05:00.000000',
    ...initialRecord,
    ...data,
  }));
  const adapter: RecordDataAdapter = {
    getDocTypeMeta: vi.fn(async () => PERSON_CONTACT_META),
    getRecord: vi.fn(
      async () =>
        initialRecord ?? {
          name: 'CNT-0001',
          modified: '2026-12-26 10:00:00.000000',
        },
    ),
    saveRecord,
    searchLink: vi.fn(async () => []),
  };
  return { adapter, saveRecord };
}

function renderContactForm(options?: {
  formatting?: Record<string, unknown>;
  record?: RecordDocument;
}) {
  const { adapter, saveRecord } = createAdapter(options?.record);
  const initialFormatting = (options?.formatting ?? {}) as LocaleFormatting;
  const view = render(
    <LanguageProvider initialLanguage="tr" initialFormatting={initialFormatting}>
      <RecordView
        doctype="Contact"
        {...(options?.record ? { name: options.record.name } : { createMode: true })}
        locale="tr"
        adapter={adapter}
      />
    </LanguageProvider>,
  );
  return { ...view, adapter, saveRecord };
}

afterEach(cleanup);

describe('CW-P18 record form international name, phone and e-mail fields', () => {
  it('CW-P18-A: saves a single name without requiring a surname and orders fields by the server country rule', async () => {
    const { saveRecord } = renderContactForm({
      formatting: { region: 'GB', country_code: 'JP' },
    });

    const surnameInput = await screen.findByLabelText(/^Soyad/);
    const givenNameInput = screen.getByLabelText(/^Ad/);
    const readingInput = screen.getByLabelText(/^Okunuş/);

    expect(
      surnameInput.compareDocumentPosition(givenNameInput) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      givenNameInput.compareDocumentPosition(readingInput) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    fireEvent.change(givenNameInput, { target: { value: 'Örnek' } });
    fireEvent.change(readingInput, { target: { value: 'örnek' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));

    await waitFor(() => expect(saveRecord).toHaveBeenCalledTimes(1));
    expect(saveRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          first_name: 'Örnek',
          pronunciation: 'örnek',
        }),
      }),
    );
  });

  it('CW-P18-B: sends phone numbers to the server in E.164 form and displays the server phone format', async () => {
    const { saveRecord } = renderContactForm({
      formatting: { region: 'GB', country_code: 'CH', phone_format: 'international' },
    });

    const givenNameInput = await screen.findByLabelText(/^Ad/);
    const phoneInput = screen.getByLabelText(/^Telefon/);

    expect(phoneInput).toHaveAttribute('type', 'tel');
    fireEvent.change(givenNameInput, { target: { value: 'Örnek' } });
    fireEvent.change(phoneInput, { target: { value: '+41 44 668 18 00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));

    await waitFor(() => expect(saveRecord).toHaveBeenCalledTimes(1));
    expect(saveRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          phone: '+41446681800',
        }),
      }),
    );

    cleanup();

    renderContactForm({
      formatting: { region: 'GB', country_code: 'CH', phone_format: 'national' },
      record: {
        name: 'CNT-0002',
        modified: '2026-12-26 10:00:00.000000',
        first_name: 'Örnek',
        phone: '+41446681800',
      },
    });

    const nationalPhoneInput = await screen.findByLabelText(/^Telefon/);
    expect(nationalPhoneInput).toHaveValue('044 668 18 00');

    cleanup();

    renderContactForm({
      formatting: { region: 'GB', country_code: 'CH', phone_format: 'international' },
      record: {
        name: 'CNT-0003',
        modified: '2026-12-26 10:00:00.000000',
        first_name: 'Örnek',
        phone: '+41446681800',
      },
    });

    const internationalPhoneInput = await screen.findByLabelText(/^Telefon/);
    expect(internationalPhoneInput).toHaveValue('+41 44 668 18 00');
  });

  it('rejects incomplete phone numbers without inventing digits and respects server phone rules', async () => {
    const { saveRecord } = renderContactForm({
      formatting: { region: 'GB', country_code: 'CH', phone_format: 'national' },
    });

    const givenNameInput = await screen.findByLabelText(/^Ad/);
    const phoneInput = screen.getByLabelText(/^Telefon/);

    fireEvent.change(givenNameInput, { target: { value: 'Örnek' } });
    fireEvent.change(phoneInput, { target: { value: '+41 44' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));

    expect(saveRecord).not.toHaveBeenCalled();
    expect(phoneInput).toHaveAttribute('aria-invalid', 'true');
    expect(toE164Phone('+41 44', { region: 'CH' })).toBeNull();
    expect(toE164Phone('044 668 18 00', { region: 'CH' })).toBe('+41446681800');

    const formatter = createFormatter({
      language: 'tr',
      region: 'GB',
      countryCode: 'CH',
      nameOrder: 'family_first',
    });
    expect(formatter.countryCode).toBe('CH');
    expect(formatter.nameOrder).toBe('family_first');
    expect(
      formatPersonName(
        { firstName: 'Örnek', lastName: 'Soyad' },
        { nameOrder: formatter.nameOrder },
      ),
    ).toBe('Soyad Örnek');
    const chPhone = { region: formatter.countryCode, phoneFormat: 'national' as const };
    expect(formatPhone('+41446681800', chPhone)).toBe('044 668 18 00');
    expect(formatPhone('+41446681800', { ...chPhone, phoneFormat: 'international' })).toBe(
      '+41 44 668 18 00',
    );
    expect(toE164Phone('044 668 18 00', chPhone)).toBe('+41446681800');
  });

  it('CW-P18-C: validates e-mail without browser type="email" and accepts Unicode addresses', async () => {
    const { saveRecord } = renderContactForm();

    const givenNameInput = await screen.findByLabelText(/^Ad/);
    const emailInput = screen.getByLabelText(/^E-posta/);

    expect(emailInput).toHaveAttribute('type', 'text');
    expect(emailInput).toHaveAttribute('inputmode', 'email');

    fireEvent.change(givenNameInput, { target: { value: 'Örnek' } });
    fireEvent.change(emailInput, { target: { value: 'kullanıcı..ad@örnek.com.tr' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
    expect(saveRecord).not.toHaveBeenCalled();
    expect(emailInput).toHaveAttribute('aria-invalid', 'true');

    fireEvent.change(emailInput, { target: { value: 'kullanıcı@örnek.com.tr' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));

    await waitFor(() => expect(saveRecord).toHaveBeenCalledTimes(1));
    expect(saveRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email_id: 'kullanıcı@örnek.com.tr',
        }),
      }),
    );

    expect(toAsciiDomain('şirket.com.tr')).toBe('xn--irket-idb.com.tr');
    expect(toAsciiDomain('faß.de')).toBe('xn--fa-hia.de');
    expect(toAsciiDomain('xn--fa-hia.de')).toBe('xn--fa-hia.de');
    expect(parseEmailAddress('kullanıcı@örnek.com.tr')).toEqual({
      local: 'kullanıcı',
      asciiDomain: 'xn--rnek-4qa.com.tr',
      unicodeDomain: 'örnek.com.tr',
      address: 'kullanıcı@xn--rnek-4qa.com.tr',
      display: 'kullanıcı@örnek.com.tr',
      smtputf8: true,
    });
  });

  it('reads phone country from user or company country rather than the UI language (en-GB)', async () => {
    const getBootstrapWithCompanyCountry = vi.fn(async () => ({
      ...sampleBootstrap,
      user: { ...sampleBootstrap.user, language: 'en-GB' },
      locale: {
        language_tag: 'en-GB',
        language: 'en',
        region: 'GB',
        time_zone: 'Europe/Istanbul',
        transaction_currency: 'TRY',
        billing_country: 'TR',
        measurement_system: 'metric',
        selected_market: 'TR',
        open_markets: ['TR'],
      },
    }));
    const fromCompany = await loadUserLocale(
      { getBootstrap: getBootstrapWithCompanyCountry } as never,
      sampleBootstrap.user.name,
    );

    const { saveRecord } = renderContactForm({
      formatting: {
        region: fromCompany?.region,
        country_code: (fromCompany as { country_code?: string | null } | undefined)?.country_code,
      },
    });
    const givenNameInput = await screen.findByLabelText(/^Ad/);
    const phoneInput = screen.getByLabelText(/^Telefon/);

    fireEvent.change(givenNameInput, { target: { value: 'Örnek' } });
    fireEvent.change(phoneInput, { target: { value: '0212 555 01 23' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));

    await waitFor(() => expect(saveRecord).toHaveBeenCalledTimes(1));
    expect(saveRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          phone: '+902125550123',
        }),
      }),
    );

    cleanup();

    const getBootstrapWithUserCountry = vi.fn(async () => ({
      ...sampleBootstrap,
      user: { ...sampleBootstrap.user, language: 'en-GB', country: 'Türkiye' },
      locale: {
        language_tag: 'en-GB',
        language: 'en',
        region: 'GB',
        time_zone: 'Europe/Istanbul',
        transaction_currency: 'TRY',
        billing_country: 'DE',
        measurement_system: 'metric',
        selected_market: 'TR',
        open_markets: ['TR'],
      },
    }));
    const fromUser = await loadUserLocale(
      { getBootstrap: getBootstrapWithUserCountry } as never,
      sampleBootstrap.user.name,
    );
    expect((fromUser as { country_code?: string | null } | undefined)?.country_code).toBe('TR');

    const getBootstrapWithoutCountry = vi.fn(async () => ({
      ...sampleBootstrap,
      user: { ...sampleBootstrap.user, language: 'en-GB' },
      locale: {
        language_tag: 'en-GB',
        language: 'en',
        region: 'GB',
        time_zone: 'Europe/London',
        transaction_currency: 'GBP',
        billing_country: null,
        measurement_system: 'metric',
        selected_market: 'TR',
        open_markets: ['TR'],
      },
    }));
    const withoutCountry = await loadUserLocale(
      { getBootstrap: getBootstrapWithoutCountry } as never,
      sampleBootstrap.user.name,
    );
    const noCountryForm = renderContactForm({
      formatting: {
        region: withoutCountry?.region,
        country_code: (withoutCountry as { country_code?: string | null } | undefined)
          ?.country_code,
      },
    });
    fireEvent.change(await screen.findByLabelText(/^Ad/), { target: { value: 'Örnek' } });
    fireEvent.change(screen.getByLabelText(/^Telefon/), { target: { value: '0212 555 01 23' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
    expect(noCountryForm.saveRecord).not.toHaveBeenCalled();
  });

  it('accepts real international, parenthesized-trunk, corporate 444 and extension phone numbers', async () => {
    expect(toE164Phone('+82 10 1234 5678')).toBe('+821012345678');
    expect(formatPhone('+821012345678', { phoneFormat: 'international' })).toBe('+82 10 1234 5678');
    expect(formatPhone('+821012345678', { region: 'KR', phoneFormat: 'national' })).toBe(
      '010 1234 5678',
    );

    expect(toE164Phone('+49 (0)30 1234567')).toBe('+49301234567');
    expect(toE164Phone('0049 (0)30 1234567', { region: 'TR' })).toBe('+49301234567');

    expect(toE164Phone('444 12 34', { region: 'TR' })).toBe('+904441234');
    expect(formatPhone('+904441234', { region: 'TR', phoneFormat: 'national' })).toBe('444 12 34');
    expect(toE164Phone('555 01 23', { region: 'TR' })).toBeNull();

    expect(toE164Phone('0212 555 01 23 dahili 104', { region: 'TR' })).toBe(
      '+902125550123;ext=104',
    );
    expect(toE164Phone('0212 555 01 23 DAHİLİ 104', { region: 'TR' })).toBe(
      '+902125550123;ext=104',
    );
    expect(toE164Phone('0212 555 01 23 dahili no: 104', { region: 'TR' })).toBe(
      '+902125550123;ext=104',
    );
    expect(toE164Phone('(+90) 212 555 01 23', { region: 'TR' })).toBe('+902125550123');
    expect(toE164Phone('+1 (212) 555-0123 ext. 45')).toBe('+12125550123;ext=45');
    expect(toE164Phone('+49 (0)30 1234567 x89')).toBe('+49301234567;ext=89');

    const { saveRecord } = renderContactForm({
      formatting: { country_code: 'TR', phone_format: 'national' },
    });
    fireEvent.change(await screen.findByLabelText(/^Ad/), { target: { value: 'Örnek' } });
    fireEvent.change(screen.getByLabelText(/^Telefon/), {
      target: { value: '0212 555 01 23 DAHİLİ 104' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));

    await waitFor(() => expect(saveRecord).toHaveBeenCalledTimes(1));
    expect(saveRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          phone: '+902125550123;ext=104',
        }),
      }),
    );
    fireEvent.blur(screen.getByLabelText(/^Telefon/));
    expect(screen.getByLabelText(/^Telefon/)).toHaveValue('0212 555 01 23 dahili 104');
  });

  it('rejects single-digit and incomplete numbers when no country rule exists, including child tables', async () => {
    expect(toE164Phone('5')).toBeNull();
    expect(toE164Phone('5', { region: 'ZZ' })).toBeNull();
    expect(toE164Phone('5', { region: 'IS' })).toBeNull();
    expect(toE164Phone('+5')).toBeNull();
    expect(toE164Phone('+9999995')).toBeNull();
    expect(toE164Phone('+380 322 5')).toBeNull();

    const metaWithChildPhones: DocTypeMeta = {
      ...PERSON_CONTACT_META,
      schema: {
        ...PERSON_CONTACT_META.schema,
        fields: [
          ...PERSON_CONTACT_META.schema.fields,
          {
            fieldname: 'work_phone',
            fieldtype: 'Data',
            label: 'İş telefonu',
            read_only: false,
            component: 'phone',
            sensitivity: 'standard',
          },
          {
            fieldname: 'phone_nos',
            fieldtype: 'Table',
            options: 'Contact Phone',
            label: 'Telefonlar',
            read_only: false,
            component: 'table',
            sensitivity: 'standard',
          },
        ],
      },
      child_tables: {
        'Contact Phone': {
          name: 'Contact Phone',
          module: 'Contacts',
          sensitivity: 'standard',
          title_field: null,
          search_fields: '',
          sort_field: null,
          fields: [
            {
              fieldname: 'phone',
              fieldtype: 'Data',
              options: 'Phone',
              label: 'Numara',
              in_list_view: true,
              read_only: false,
              component: 'phone',
              sensitivity: 'standard',
            },
          ],
        },
      },
    };
    const saveRecord = vi.fn(async ({ data }) => ({
      name: 'CNT-0010',
      modified: '2026-12-26 10:05:00.000000',
      ...data,
    }));
    const adapter: RecordDataAdapter = {
      getDocTypeMeta: vi.fn(async () => metaWithChildPhones),
      getRecord: vi.fn(async () => ({ name: 'CNT-0010' })),
      saveRecord,
      searchLink: vi.fn(async () => []),
    };

    render(
      <LanguageProvider initialLanguage="tr" initialFormatting={{}}>
        <RecordView doctype="Contact" createMode locale="tr" adapter={adapter} />
      </LanguageProvider>,
    );

    fireEvent.change(await screen.findByLabelText(/^Ad/), { target: { value: 'Örnek' } });
    const workPhoneInput = screen.getByLabelText(/^İş telefonu/);
    expect(workPhoneInput).toHaveAttribute('type', 'tel');
    fireEvent.change(workPhoneInput, { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
    expect(saveRecord).not.toHaveBeenCalled();

    fireEvent.change(workPhoneInput, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Satır ekle' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Numara' }), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
    expect(saveRecord).not.toHaveBeenCalled();
  });

  it('allows saving another field when an existing record carries an untouched legacy phone number', async () => {
    const metaWithCountryAndChild: DocTypeMeta = {
      ...PERSON_CONTACT_META,
      schema: {
        ...PERSON_CONTACT_META.schema,
        fields: [
          ...PERSON_CONTACT_META.schema.fields,
          {
            fieldname: 'country',
            fieldtype: 'Data',
            label: 'Ülke',
            read_only: false,
            component: 'input',
            sensitivity: 'standard',
          },
          {
            fieldname: 'phone_nos',
            fieldtype: 'Table',
            options: 'Contact Phone',
            label: 'Telefonlar',
            read_only: false,
            component: 'table',
            sensitivity: 'standard',
          },
        ],
      },
      child_tables: {
        'Contact Phone': {
          name: 'Contact Phone',
          module: 'Contacts',
          sensitivity: 'standard',
          title_field: null,
          search_fields: '',
          sort_field: null,
          fields: [
            {
              fieldname: 'phone',
              fieldtype: 'Data',
              options: 'Phone',
              label: 'Numara',
              in_list_view: true,
              read_only: false,
              component: 'phone',
              sensitivity: 'standard',
            },
          ],
        },
      },
    };
    const existingRecord: RecordDocument = {
      name: 'CNT-0099',
      modified: '2026-12-26 10:00:00.000000',
      first_name: 'Eski',
      phone: '212-555',
      phone_nos: [{ phone: '555-00' }],
    };
    const saveRecord = vi.fn(async ({ data, name }) => ({
      ...existingRecord,
      name: name ?? 'CNT-0099',
      modified: '2026-12-26 10:05:00.000000',
      ...data,
    }));
    const adapter: RecordDataAdapter = {
      getDocTypeMeta: vi.fn(async () => metaWithCountryAndChild),
      getRecord: vi.fn(async () => existingRecord),
      saveRecord,
      searchLink: vi.fn(async () => []),
    };

    render(
      <LanguageProvider
        initialLanguage="tr"
        initialFormatting={{ country_code: 'TR', phone_format: 'national' }}
      >
        <RecordView doctype="Contact" name="CNT-0099" locale="tr" adapter={adapter} />
      </LanguageProvider>,
    );

    const givenNameInput = await screen.findByLabelText(/^Ad/);
    const phoneInput = screen.getByLabelText(/^Telefon/);
    expect(phoneInput).toHaveValue('212-555');

    fireEvent.focus(phoneInput);
    fireEvent.blur(phoneInput);
    fireEvent.change(givenNameInput, { target: { value: 'Yeni' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));

    await waitFor(() => expect(saveRecord).toHaveBeenCalledTimes(1));
    expect(saveRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'CNT-0099',
        data: { first_name: 'Yeni' },
      }),
    );
    expect(phoneInput).not.toHaveAttribute('aria-invalid', 'true');

    cleanup();

    const saveFromDocCountry = vi.fn(async ({ data }) => ({
      name: 'CNT-0100',
      modified: '2026-12-26 10:06:00.000000',
      ...data,
    }));
    render(
      <LanguageProvider
        initialLanguage="tr"
        initialFormatting={{ region: 'GB', country_code: null }}
      >
        <RecordView
          doctype="Contact"
          createMode
          locale="tr"
          adapter={{
            getDocTypeMeta: vi.fn(async () => metaWithCountryAndChild),
            getRecord: vi.fn(async () => ({ name: 'CNT-0100' })),
            saveRecord: saveFromDocCountry,
            searchLink: vi.fn(async () => []),
          }}
        />
      </LanguageProvider>,
    );
    fireEvent.change(await screen.findByLabelText(/^Ad/), { target: { value: 'Örnek' } });
    fireEvent.change(screen.getByLabelText(/^Ülke/), { target: { value: 'Türkiye' } });
    fireEvent.change(screen.getByLabelText(/^Telefon/), { target: { value: '0212 555 01 23' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
    await waitFor(() => expect(saveFromDocCountry).toHaveBeenCalledTimes(1));
    expect(saveFromDocCountry).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          country: 'Türkiye',
          phone: '+902125550123',
        }),
      }),
    );
  });

  it('review 1 and 6: draws plain Data fields with the content language and e-mail without auto-correction', async () => {
    render(
      <LanguageProvider initialLanguage="tr" initialContentLanguage="de">
        <RecordView doctype="Contact" createMode locale="tr" adapter={createAdapter().adapter} />
      </LanguageProvider>,
    );

    const givenNameInput = await screen.findByLabelText(/^Ad/);
    const emailInput = screen.getByLabelText(/^E-posta/);

    expect(givenNameInput).toHaveAttribute('lang', 'de');
    expect(emailInput).not.toHaveAttribute('lang');
    expect(emailInput).toHaveAttribute('autocapitalize', 'none');
    expect(emailInput).toHaveAttribute('autocorrect', 'off');
    expect(emailInput).toHaveAttribute('spellcheck', 'false');
  });

  it('review 2 and 3: keeps untouched legacy e-mails, checks changed rows and sends the normalized address', async () => {
    const meta: DocTypeMeta = {
      ...PERSON_CONTACT_META,
      schema: {
        ...PERSON_CONTACT_META.schema,
        fields: [
          ...PERSON_CONTACT_META.schema.fields,
          {
            fieldname: 'email_ids',
            fieldtype: 'Table',
            options: 'Contact Email',
            label: 'Adresler',
            read_only: false,
            component: 'table',
            sensitivity: 'standard',
          },
        ],
      },
      child_tables: {
        'Contact Email': {
          name: 'Contact Email',
          module: 'Contacts',
          sensitivity: 'standard',
          title_field: null,
          search_fields: '',
          sort_field: null,
          fields: [
            {
              fieldname: 'email_id',
              fieldtype: 'Data',
              options: 'Email',
              label: 'Adres',
              in_list_view: true,
              read_only: false,
              component: 'email',
              sensitivity: 'standard',
            },
          ],
        },
      },
    };
    const existingRecord: RecordDocument = {
      name: 'CNT-0200',
      modified: '2026-12-26 10:00:00.000000',
      first_name: 'Eski',
      email_id: 'eski@yerel',
      email_ids: [{ name: 'row-1', email_id: 'eski@yerel' }],
    };
    const saveRecord = vi.fn(async ({ data }) => ({
      ...existingRecord,
      modified: '2026-12-26 10:05:00.000000',
      ...data,
    }));
    render(
      <LanguageProvider initialLanguage="tr" initialFormatting={{}}>
        <RecordView
          doctype="Contact"
          name="CNT-0200"
          locale="tr"
          adapter={{
            getDocTypeMeta: vi.fn(async () => meta),
            getRecord: vi.fn(async () => existingRecord),
            saveRecord,
            searchLink: vi.fn(async () => []),
          }}
        />
      </LanguageProvider>,
    );

    fireEvent.change(await screen.findByLabelText(/^Ad(?!res)/), { target: { value: 'Yeni' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
    await waitFor(() => expect(saveRecord).toHaveBeenCalledTimes(1));
    expect(saveRecord.mock.calls[0]?.[0].data).toEqual({ first_name: 'Yeni' });

    fireEvent.click(screen.getByRole('button', { name: 'Satır ekle' }));
    const rows = screen.getAllByRole('textbox', { name: 'Adres' });
    fireEvent.change(rows[rows.length - 1] as HTMLElement, { target: { value: 'yanlış' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
    expect(saveRecord).toHaveBeenCalledTimes(1);

    fireEvent.change(rows[rows.length - 1] as HTMLElement, {
      target: { value: ' ikinci@ÖRNEK.com.tr ' },
    });
    fireEvent.change(screen.getByLabelText(/^E-posta/), {
      target: { value: '  Kullanıcı@ÖRNEK.com.tr  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
    await waitFor(() => expect(saveRecord).toHaveBeenCalledTimes(2));
    const sent = saveRecord.mock.calls[1]?.[0].data;
    expect(sent.email_id).toBe('Kullanıcı@örnek.com.tr');
    expect(sent.email_ids).toEqual([
      expect.objectContaining({ email_id: 'eski@yerel' }),
      expect.objectContaining({ email_id: 'ikinci@örnek.com.tr' }),
    ]);
  });

  it('review 5: asks for the country code with an example when no country rule exists', async () => {
    const example = '+41 44 668 18 00';
    expect(formatRecordMessage('en', 'validationPhoneCountry', { label: 'Phone' })).toContain(
      `country code, for example ${example}`,
    );
    for (const formatting of [{}, { country_code: 'IS' }]) {
      const { saveRecord } = renderContactForm({ formatting });
      fireEvent.change(await screen.findByLabelText(/^Ad/), { target: { value: 'Örnek' } });
      fireEvent.change(screen.getByLabelText(/^Telefon/), { target: { value: '555 1234' } });
      fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
      expect(
        await screen.findAllByText(
          `Telefon alanına numarayı ülke koduyla yazın. Örnek: ${example}`,
        ),
      ).not.toHaveLength(0);
      expect(saveRecord).not.toHaveBeenCalled();
      cleanup();
    }
  });
});
