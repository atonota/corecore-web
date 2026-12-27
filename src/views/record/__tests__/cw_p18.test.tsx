import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  LanguageProvider,
  createFormatter,
  parseEmailAddress,
  toAsciiDomain,
  toE164Phone,
  toUnicodeDomain,
  type SiteFormatting as LocaleFormatting,
} from '@/app/locale';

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
    const { saveRecord } = renderContactForm({ formatting: { region: 'JP' } });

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
      formatting: { region: 'CH', phone_format: 'international' },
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
      formatting: { region: 'CH', phone_format: 'national' },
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
      formatting: { region: 'CH', phone_format: 'international' },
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
      formatting: { region: 'CH', phone_format: 'national' },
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
      region: 'CH',
      phoneFormat: 'national',
      nameOrder: 'family_first',
    });
    expect(formatter.nameOrder).toBe('family_first');
    expect(formatter.personName({ firstName: 'Örnek', lastName: 'Soyad' })).toBe('Soyad Örnek');
    expect(formatter.phone('+41446681800')).toBe('044 668 18 00');
    expect(formatter.phone('+41446681800', 'international')).toBe('+41 44 668 18 00');
    expect(formatter.phoneE164('+41 44 668 18 00')).toBe('+41446681800');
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
    expect(toUnicodeDomain('xn--fa-hia.de')).toBe('faß.de');
    expect(parseEmailAddress('kullanıcı@örnek.com.tr')).toEqual({
      local: 'kullanıcı',
      asciiDomain: 'xn--rnek-4qa.com.tr',
      unicodeDomain: 'örnek.com.tr',
      address: 'kullanıcı@xn--rnek-4qa.com.tr',
      display: 'kullanıcı@örnek.com.tr',
      smtputf8: true,
    });
  });
});
