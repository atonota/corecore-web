/** A language change while the form is open keeps the draft and only changes the words. */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { LanguageProvider } from '@/app/locale';
import { countryRules } from '@/app/locale/country-formats';
import type { NumberFormatCode } from '@/app/locale/country-number';
import { useSetFormatting } from '@/app/locale/language-context';

import { RecordApiError } from '../adapter';
import { RecordView, type RecordViewProps } from '../RecordView';
import type { DocField, DocTypeMeta, RecordDataAdapter } from '../types';

type Language = 'en' | 'tr';

const LABELS = {
  en: { main: 'Main', more: 'More', details: 'Details', title: 'Title', amount: 'Amount' },
  tr: { main: 'Genel', more: 'Ek', details: 'Ayrıntılar', title: 'Başlık', amount: 'Tutar' },
} as const;

function metaIn(language: Language): DocTypeMeta {
  const text = LABELS[language];
  const field = (fieldname: string, fieldtype: string, label: string, over = {}): DocField => ({
    fieldname,
    fieldtype,
    label,
    read_only: false,
    component: fieldtype.toLowerCase(),
    sensitivity: 'standard',
    ...over,
  });
  return {
    schema: {
      name: 'Visit',
      module: 'Demo',
      sensitivity: 'standard',
      title_field: null,
      search_fields: '',
      sort_field: null,
      fields: [
        field('main_tab', 'Tab Break', text.main),
        field('title', 'Data', text.title, { reqd: true }),
        field('amount', 'Currency', text.amount),
        field('place', 'Geolocation', 'Place'),
        field('more_tab', 'Tab Break', text.more),
        field('details', 'Section Break', text.details, { collapsible: true }),
        field('note', 'Small Text', 'Note'),
        field('extra', 'Section Break', 'Extra'),
        field('code', 'Data', 'Code'),
      ],
    },
    child_tables: {},
    catalog_version: 2,
    meta_hash: language,
    perm_version: 'bbbb',
    mobile_cache_allowed: false,
  };
}

const STORED = {
  name: 'K-1',
  modified: 'v1',
  docstatus: 0 as const,
  title: 'Stored',
  amount: 5,
  place: null,
  note: '',
  code: '',
};

function Format({ code }: { code: NumberFormatCode }) {
  const setFormatting = useSetFormatting();
  useEffect(() => setFormatting({ country: countryRules({ number_format: code }) }), [code]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** Opens the form in English. `change` gives it another language, and an adapter for it, as the route does. */
async function open(over: Partial<RecordDataAdapter> = {}, props: Partial<RecordViewProps> = {}) {
  const calls = {
    getDocTypeMeta: vi.fn<RecordDataAdapter['getDocTypeMeta']>(({ language }) =>
      Promise.resolve(metaIn(language as Language)),
    ),
    getRecord: vi.fn<RecordDataAdapter['getRecord']>(() => Promise.resolve(STORED)),
    saveRecord: vi.fn<RecordDataAdapter['saveRecord']>(({ data }) =>
      Promise.resolve({ ...STORED, ...data, modified: 'v2' }),
    ),
    searchLink: vi.fn<RecordDataAdapter['searchLink']>(() => Promise.resolve([])),
    ...over,
  };
  const view = (language: Language, code: NumberFormatCode, next: Partial<RecordViewProps>) => (
    <LanguageProvider initialLanguage="en">
      <Format code={code} />
      <RecordView
        doctype="Visit"
        name="K-1"
        {...props}
        {...next}
        locale={language}
        adapter={{ ...calls }}
      />
    </LanguageProvider>
  );
  const { rerender } = render(view('en', '#,###.##', {}));
  const title = await screen.findByRole<HTMLInputElement>('textbox', { name: /^Title/ });
  return {
    ...calls,
    title,
    user: userEvent.setup(),
    change: (
      language: Language,
      code: NumberFormatCode = '#,###.##',
      next: Partial<RecordViewProps> = {},
    ) => rerender(view(language, code, next)),
  };
}
const turkish = () => screen.findByRole('textbox', { name: /^Başlık/ });
const save = () => screen.getByRole('button', { name: /^(Save|Kaydet)/ });
const REFRESH_FAILED = /Alan adları yeni dilde yüklenemedi/;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return { promise, resolve, reject };
}

describe('language change with unsaved text', () => {
  it.each([
    ['a stored record', {}],
    ['a new record', { name: undefined, createMode: true }],
  ])('%s keeps the text, the focus and the caret, and gets the new labels', async (_, props) => {
    const { title, user, change, getRecord } = await open({}, props);
    await user.clear(title);
    await user.type(title, 'Draft');
    title.setSelectionRange(2, 2);
    const reads = vi.mocked(getRecord).mock.calls.length;

    change('tr');
    // Before the new form definition arrives.
    expect(title).toBeInTheDocument();
    expect(title).toHaveValue('Draft');
    expect(screen.getByRole('button', { name: 'Kaydet' })).toBeEnabled();

    expect(await turkish()).toBe(title);
    expect(title).toHaveValue('Draft');
    expect(title).toHaveFocus();
    expect(title.selectionStart).toBe(2);
    expect(screen.getByText('1 kaydedilmemiş değişiklik')).toBeInTheDocument();
    expect(getRecord).toHaveBeenCalledTimes(reads);
  });

  it('keeps the open tab and the closed section', async () => {
    const { user, change } = await open();
    await user.click(screen.getByRole('tab', { name: 'More' }));
    await user.click(screen.getByRole('button', { name: /Details/ }));
    change('tr');
    expect(await screen.findByRole('tab', { name: 'Ek' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: /Ayrıntılar/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.queryByRole('textbox', { name: 'Note' })).not.toBeInTheDocument();
  });

  it('keeps the read-only rule of the new record context', async () => {
    const { title, change } = await open(
      {
        getNewRecordContext: () =>
          Promise.resolve({
            values: { title: 'Given' },
            sources: { title: 'Employee' },
            readOnly: ['title'],
          }),
      },
      { name: undefined, createMode: true },
    );
    expect(title).toHaveAttribute('readonly');
    change('tr');
    expect(await turkish()).toHaveAttribute('readonly');
    expect(title).toHaveValue('Given');
  });

  it('writes the errors on the screen in the new language', async () => {
    const { title, user, change } = await open();
    await user.clear(title);
    await user.type(screen.getByRole('spinbutton', { name: 'Latitude' }), '52.5');
    await user.click(save());
    expect(title).toHaveAccessibleDescription(/Title/);
    change('tr');
    await turkish();
    expect(title).toHaveAttribute('aria-invalid', 'true');
    expect(title).toHaveAccessibleDescription(/^Başlık/);
    expect(title).not.toHaveAccessibleDescription(/Title/);
    expect(screen.getByText(/^Boylam boş/)).toBeInTheDocument();
  });

  it('writes a failed save in the new language, but keeps the words of the server', async () => {
    const saveRecord = vi
      .fn<RecordDataAdapter['saveRecord']>()
      .mockRejectedValueOnce(new RecordApiError({ code: 'network', message: 'No connection' }))
      .mockRejectedValueOnce(new RecordApiError({ code: 'validation', message: 'Not on Sunday' }));
    const { title, user, change } = await open({ saveRecord });
    await user.type(title, '!');
    await user.click(save());
    expect(await screen.findByText('No connection')).toBeInTheDocument();
    change('tr');
    expect(await screen.findByText(/^Sunucuya ulaşılamadı/)).toBeInTheDocument();
    await user.click(save());
    expect(await screen.findByText('Not on Sunday')).toBeInTheDocument();
    change('en');
    await screen.findByRole('textbox', { name: /^Title/ });
    expect(screen.getByText('Not on Sunday')).toBeInTheDocument();
  });
});

describe('new form definition', () => {
  it('a failed read keeps the form and the text, says so and can be tried again', async () => {
    const { title, user, change, getDocTypeMeta } = await open();
    await user.type(title, ' draft');
    vi.mocked(getDocTypeMeta)
      .mockRejectedValueOnce(new RecordApiError({ code: 'network', message: 'x' }))
      .mockResolvedValueOnce({ ...metaIn('tr'), truncated: true });
    change('tr');
    expect(await screen.findByRole('alert')).toHaveTextContent(REFRESH_FAILED);
    expect(title).toHaveValue('Stored draft');
    expect(title).toHaveFocus();
    expect(screen.getByRole('textbox', { name: /^Title/ })).toBe(title);

    await user.click(screen.getByRole('button', { name: 'Yeniden dene' }));
    await waitFor(() => expect(getDocTypeMeta).toHaveBeenCalledTimes(3));
    expect(await screen.findByRole('alert')).toHaveTextContent(REFRESH_FAILED);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Yeniden dene/ })).not.toHaveClass(
        'ant-btn-loading',
      ),
    );

    await user.click(screen.getByRole('button', { name: /Yeniden dene/ }));
    expect(await turkish()).toHaveValue('Stored draft');
    expect(screen.queryByText(REFRESH_FAILED)).not.toBeInTheDocument();
    // The button is gone. The focus stays in the form.
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  });

  it('a late answer for the older language is not used', async () => {
    const late = deferred<DocTypeMeta>();
    const { title, user, change, getDocTypeMeta } = await open();
    await user.type(title, '!');
    vi.mocked(getDocTypeMeta).mockReturnValueOnce(late.promise);
    change('tr');
    change('en');
    await waitFor(() => expect(getDocTypeMeta).toHaveBeenCalledTimes(3));
    await act(async () => late.resolve(metaIn('tr')));
    expect(screen.getByRole('textbox', { name: /^Title/ })).toBe(title);
    expect(title).toHaveValue('Stored!');
  });
});

describe('record on the server', () => {
  it('a newer version is not put under the draft, so the conflict warning still comes', async () => {
    const saveRecord = vi.fn<RecordDataAdapter['saveRecord']>(() =>
      Promise.reject(new RecordApiError({ code: 'conflict', message: 'x' })),
    );
    const { title, user, change, getRecord } = await open({ saveRecord });
    await user.type(title, '!');
    vi.mocked(getRecord).mockResolvedValue({ ...STORED, modified: 'v9', amount: 99 });
    change('tr');
    await turkish();
    expect(screen.getByRole('spinbutton', { name: 'Tutar' })).toHaveValue('5.00');
    await user.click(save());
    expect(saveRecord.mock.calls[0]?.[0]).toMatchObject({
      modified: 'v1',
      data: { title: 'Stored!' },
    });
    expect(await screen.findByText('Kayıt sunucuda değişti')).toBeInTheDocument();
    expect(title).toHaveValue('Stored!');
  });

  it.each([
    ['stored', {}, 'K-1'],
    ['new', { name: undefined, createMode: true }, undefined],
  ])('a running save of a %s record ends once and keeps the new labels', async (_, props, name) => {
    const answer = deferred<typeof STORED>();
    const saveRecord = vi.fn<RecordDataAdapter['saveRecord']>(() => answer.promise);
    const onSaved = vi.fn();
    const { title, user, change } = await open({ saveRecord }, { ...props, onSaved });
    await user.clear(title);
    await user.type(title, 'Draft');
    await user.click(save());
    change('tr');
    await turkish();
    await user.type(title, '{Enter}');
    expect(saveRecord).toHaveBeenCalledOnce();
    expect(saveRecord.mock.calls[0]?.[0].name).toBe(name);

    await act(async () => answer.resolve({ ...STORED, title: 'Draft', modified: 'v2' }));
    expect(await turkish()).toHaveValue('Draft');
    expect(onSaved).toHaveBeenCalledOnce();
    expect(screen.queryByText(/kaydedilmemiş/)).not.toBeInTheDocument();
    // The next save changes the same record.
    await user.type(title, '!');
    await user.click(save());
    expect(saveRecord.mock.calls[1]?.[0]).toMatchObject({ name: 'K-1', modified: 'v2' });
  });
});

describe('number format that changes with the language', () => {
  it.each(['1,5', '1,2345'])('unclear text %s never turns into a number', async (text) => {
    const { user, change, saveRecord } = await open();
    const amount = screen.getByRole('spinbutton', { name: 'Amount' });
    await user.clear(amount);
    await user.type(amount, text);
    await user.tab();
    change('tr', '#.###,##');
    await turkish();
    expect(amount).toHaveValue(text);
    // Visiting the field without typing changes nothing.
    await user.click(amount);
    await user.tab();
    expect(amount).toHaveValue(text);
    expect(amount).toHaveAttribute('aria-invalid', 'true');
    expect(amount).toHaveAccessibleDescription(/^Tutar.*1\.234,56/);
    await user.click(save());
    expect(saveRecord).not.toHaveBeenCalled();

    await user.clear(amount);
    await user.type(amount, '1,5');
    await user.click(save());
    expect(vi.mocked(saveRecord).mock.calls[0]?.[0].data).toEqual({ amount: 1.5 });
  });

  it.each([
    ['1,234', 1234, '1234,00'],
    ['1.23', 1.23, '1,23'],
  ])('%s that is still being typed keeps its value', async (text, value, shown) => {
    const { user, change, saveRecord } = await open();
    const amount = screen.getByRole('spinbutton', { name: 'Amount' });
    await user.clear(amount);
    await user.type(amount, text);
    change('tr', '#.###,##');
    await turkish();
    expect(amount).toHaveFocus();
    expect(amount).toHaveValue(shown);
    await user.tab();
    await user.click(save());
    expect(vi.mocked(saveRecord).mock.calls[0]?.[0].data).toEqual({ amount: value });
  });
});

describe('another record', () => {
  it('the reset button of a broken form reads the record again', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const { user, change, getDocTypeMeta } = await open();
      const { schema, ...rest } = metaIn('tr');
      vi.mocked(getDocTypeMeta).mockResolvedValueOnce({
        ...rest,
        schema: Object.defineProperty({ ...schema }, 'title_field', {
          get: () => {
            throw new Error('broken');
          },
        }),
      });
      change('tr');
      await user.click(await screen.findByRole('button', { name: 'Görünümü yenile' }));
      expect(await turkish()).toHaveValue('Stored');
    } finally {
      quiet.mockRestore();
    }
  });

  it.each([
    ['name', { name: 'K-2' }],
    ['type', { doctype: 'Other' }],
    ['new record', { name: undefined, createMode: true }],
  ])('a change of the %s starts a fresh form', async (_, next) => {
    const { title, user, change } = await open();
    await user.type(title, '!');
    change('en', '#,###.##', next);
    expect(title).not.toBeInTheDocument();
    expect(await screen.findByRole('textbox', { name: /^Title/ })).not.toHaveValue('Stored!');
  });
});

describe('tenant layout on schema refresh', () => {
  function tenantMeta(language: Language, tenant: 'north' | 'south', restricted = false) {
    const meta = metaIn(language);
    const updated = language === 'tr';
    const field = (fieldname: string, label: string, over: Partial<DocField> = {}): DocField => ({
      fieldname,
      label,
      fieldtype: 'Data',
      component: 'data',
      sensitivity: 'standard',
      read_only: false,
      ...over,
    });
    const title = field('title', LABELS[language].title);
    const code = field('code', 'Code');
    const ordered = tenant === 'north' ? [code, title] : [title, code];
    const fields = [
      field('main', tenant, { fieldtype: 'Section Break' }),
      ...ordered,
      ...(updated ? [field('added', 'Added')] : []),
      field('private', 'Private', { fieldtype: 'Section Break', hidden: restricted }),
      field('inside', 'Inside'),
      field('other', 'Other', { fieldtype: 'Section Break' }),
      field('limited', 'Limited', { hidden: restricted }),
      ...(restricted ? [] : [field('removed', 'Removed')]),
    ];
    return { ...meta, schema: { ...meta.schema, fields } };
  }

  it.each(['north', 'south'] as const)(
    'keeps the %s section and field order when a field arrives',
    async (tenant) => {
      const { user, change, title } = await open({
        getDocTypeMeta: async ({ language }) => tenantMeta(language as Language, tenant),
      });
      const labels = () =>
        within(screen.getByRole('region', { name: tenant })).getAllByRole('textbox');
      const position = tenant === 'north' ? 1 : 0;
      expect(labels()[position]).toBe(title);
      await user.type(title, '!');
      change('tr');
      const added = await screen.findByRole('textbox', { name: 'Added' });
      expect(labels()[position]).toHaveValue('Stored!');
      expect(labels()[1 - position]).toHaveAccessibleName('Code');
      expect(labels()[2]).toBe(added);
    },
  );

  it.each([false, true])(
    'excludes removed and hidden draft fields on save (create=%s)',
    async (create) => {
      const { user, change, title, saveRecord } = await open(
        {
          getDocTypeMeta: async ({ language }) =>
            tenantMeta(language as Language, 'north', language === 'tr'),
        },
        create ? { name: undefined, createMode: true } : {},
      );
      await user.clear(title);
      await user.type(title, 'Keep');
      for (const name of ['Inside', 'Limited', 'Removed']) {
        await user.type(screen.getByRole('textbox', { name }), 'Old');
      }
      change('tr');
      await turkish();
      await user.click(save());
      await waitFor(() => expect(saveRecord).toHaveBeenCalledOnce());
      expect(vi.mocked(saveRecord).mock.calls[0]?.[0].data).toEqual({ title: 'Keep' });
    },
  );
});
