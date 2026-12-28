import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { RecordApiError } from '../adapter';
import { RecordView } from '../index';
import type {
  DocField,
  DocTypeMeta,
  GetRecordParams,
  LinkOption,
  RecordDataAdapter,
  RecordDocument,
} from '../types';

const FORM_DOCTYPE = 'Örnek Kayıt';

function makeField(
  overrides: Partial<DocField> & Pick<DocField, 'fieldname' | 'fieldtype' | 'label'>,
): DocField {
  return {
    read_only: false,
    component: 'input',
    sensitivity: 'standard',
    ...overrides,
  };
}

const FORM_FIELDS: readonly DocField[] = [
  makeField({ fieldname: 'aciklama', fieldtype: 'Data', label: 'Açıklama', length: 40 }),
  makeField({
    fieldname: 'musteri',
    fieldtype: 'Link',
    label: 'Müşteri',
    options: 'Customer',
    component: 'link-select',
  }),
  makeField({
    fieldname: 'musteri_adi',
    fieldtype: 'Data',
    label: 'Müşteri adı',
    length: 40,
    fetch_from: 'musteri.customer_name',
  }),
  makeField({
    fieldname: 'musteri_grubu',
    fieldtype: 'Data',
    label: 'Müşteri grubu',
    length: 40,
    read_only: true,
    fetch_from: 'musteri.customer_group',
  }),
  makeField({ fieldname: 'hedef_turu', fieldtype: 'Data', label: 'Hedef türü', length: 40 }),
  makeField({
    fieldname: 'hedef',
    fieldtype: 'Dynamic Link',
    label: 'Hedef',
    options: 'hedef_turu',
    component: 'link-select',
  }),
  makeField({
    fieldname: 'hedef_basligi',
    fieldtype: 'Data',
    label: 'Hedef başlığı',
    length: 40,
    fetch_from: 'hedef.title',
  }),
];

const FORM_META: DocTypeMeta = {
  schema: {
    name: FORM_DOCTYPE,
    module: 'Örnek',
    sensitivity: 'standard',
    title_field: 'aciklama',
    search_fields: 'aciklama',
    sort_field: 'modified',
    fields: FORM_FIELDS,
  },
  child_tables: {},
  catalog_version: 2,
  meta_hash: 'aaaa',
  perm_version: 'bbbb',
  mobile_cache_allowed: false,
};

const FORM_RECORD: RecordDocument = {
  name: 'ORNEK-0001',
  modified: '2026-11-22 09:00:00.000001',
  docstatus: 0,
  aciklama: 'İlk açıklama',
  musteri: '',
  musteri_adi: '',
  musteri_grubu: '',
  hedef_turu: 'Proje',
  hedef: 'PRJ-1',
  hedef_basligi: 'Eski başlık',
};

const CUSTOMERS: Readonly<Record<string, RecordDocument>> = {
  'CUST-1': { name: 'CUST-1', customer_name: 'Birinci Ltd', customer_group: 'Toptan' },
  'CUST-2': { name: 'CUST-2', customer_name: 'İkinci AŞ', customer_group: 'Perakende' },
};

const CUSTOMER_OPTIONS: readonly LinkOption[] = [
  { value: 'CUST-1', label: 'Birinci müşteri' },
  { value: 'CUST-2', label: 'İkinci müşteri' },
];

type LinkedRead = (params: GetRecordParams) => Promise<RecordDocument>;

/** The form record comes from `FORM_RECORD`. Every other read goes to `readLinked`. */
function createAdapter(readLinked: LinkedRead, meta: DocTypeMeta = FORM_META): RecordDataAdapter {
  return {
    getDocTypeMeta: vi.fn(async () => meta),
    getRecord: vi.fn(async (params: GetRecordParams) =>
      params.doctype === FORM_DOCTYPE ? FORM_RECORD : readLinked(params),
    ),
    saveRecord: vi.fn(async () => FORM_RECORD),
    searchLink: vi.fn(async () => CUSTOMER_OPTIONS),
  };
}

const readCustomer: LinkedRead = async (params) => {
  const customer = CUSTOMERS[params.name];
  if (!customer) {
    throw new RecordApiError({ code: 'not_found', message: 'no such record' });
  }
  return customer;
};

/** The form record is `first` at the first read and `later` at every read after that. */
function serveFormRecords(
  adapter: RecordDataAdapter,
  readLinked: LinkedRead,
  first: RecordDocument,
  later: RecordDocument,
) {
  let formReads = 0;
  vi.mocked(adapter.getRecord).mockImplementation(async (params: GetRecordParams) => {
    if (params.doctype !== FORM_DOCTYPE) {
      return readLinked(params);
    }
    formReads += 1;
    return formReads === 1 ? first : later;
  });
}

/** A read whose answer the test gives later. */
function pendingRead() {
  let answer: (linked: RecordDocument) => void = () => undefined;
  const promise = new Promise<RecordDocument>((resolve) => {
    answer = resolve;
  });
  return { promise, answer: (linked: RecordDocument) => answer(linked) };
}

function linkedReads(adapter: RecordDataAdapter): GetRecordParams[] {
  return vi
    .mocked(adapter.getRecord)
    .mock.calls.map(([params]) => params)
    .filter((params) => params.doctype !== FORM_DOCTYPE);
}

async function renderForm(adapter: RecordDataAdapter) {
  render(<RecordView doctype={FORM_DOCTYPE} name="ORNEK-0001" adapter={adapter} />);
  await screen.findByLabelText('Açıklama');
}

async function chooseCustomer(user: ReturnType<typeof userEvent.setup>, optionLabel: string) {
  await user.click(screen.getByRole('combobox', { name: /Müşteri/ }));
  await user.click(await screen.findByText(optionLabel));
}

/** The form of the tests, with other settings for some of its fields and with more fields. */
function formMetaWith(
  settings: Readonly<Record<string, Partial<DocField>>>,
  moreFields: readonly DocField[] = [],
): DocTypeMeta {
  const fields = FORM_FIELDS.map((field) => ({ ...field, ...settings[field.fieldname] }));
  return { ...FORM_META, schema: { ...FORM_META.schema, fields: [...moreFields, ...fields] } };
}

// A customer names the document type of the target field.
const TYPE_FROM_CUSTOMER = formMetaWith({ hedef_turu: { fetch_from: 'musteri.target_type' } });

describe('record form copies values from a linked record (G-69)', () => {
  it('fills an editable target and a read-only target when the user selects a link', async () => {
    const user = userEvent.setup();
    const adapter = createAdapter(readCustomer);
    await renderForm(adapter);

    await chooseCustomer(user, 'Birinci müşteri');

    await waitFor(() => expect(screen.getByLabelText('Müşteri adı')).toHaveValue('Birinci Ltd'));
    expect(screen.getByLabelText('Müşteri grubu')).toHaveValue('Toptan');
    expect(linkedReads(adapter)).toEqual([
      expect.objectContaining({ doctype: 'Customer', name: 'CUST-1' }),
    ]);
  });

  it('empties a dynamic link whose settings name the type field with spaces around it', async () => {
    const user = userEvent.setup();
    const adapter = createAdapter(
      readCustomer,
      formMetaWith({ hedef: { options: ' hedef_turu ' } }),
    );
    await renderForm(adapter);

    await user.type(screen.getByLabelText('Hedef türü'), 'X');

    await waitFor(() => expect(screen.getByLabelText('Hedef başlığı')).toHaveValue(''));
    expect(screen.getByRole('combobox', { name: /Hedef/ })).toBeEnabled();
  });

  it('sends the copied value of the editable target when the user saves', async () => {
    const user = userEvent.setup();
    const adapter = createAdapter(readCustomer);
    await renderForm(adapter);

    await chooseCustomer(user, 'Birinci müşteri');
    await waitFor(() => expect(screen.getByLabelText('Müşteri adı')).toHaveValue('Birinci Ltd'));
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));

    await waitFor(() => expect(adapter.saveRecord).toHaveBeenCalledTimes(1));
    const saved = vi.mocked(adapter.saveRecord).mock.calls[0]?.[0];
    expect(saved?.data).toEqual({ musteri: 'CUST-1', musteri_adi: 'Birinci Ltd' });
  });

  it('starts no read when a field without a copy rule changes', async () => {
    const user = userEvent.setup();
    const adapter = createAdapter(readCustomer);
    await renderForm(adapter);

    await user.type(screen.getByLabelText('Açıklama'), ' ek');

    expect(screen.getByLabelText('Açıklama')).toHaveValue('İlk açıklama ek');
    expect(linkedReads(adapter)).toEqual([]);
  });

  it('empties the target of a link field that another field emptied, without a read', async () => {
    const user = userEvent.setup();
    const adapter = createAdapter(readCustomer);
    await renderForm(adapter);
    expect(screen.getByLabelText('Hedef başlığı')).toHaveValue('Eski başlık');

    await user.type(screen.getByLabelText('Hedef türü'), 'X');

    await waitFor(() => expect(screen.getByLabelText('Hedef başlığı')).toHaveValue(''));
    expect(linkedReads(adapter)).toEqual([]);
  });

  it('keeps the newer values when the answer of an older read comes late', async () => {
    const user = userEvent.setup();
    const olderRead = pendingRead();
    const adapter = createAdapter((params) =>
      params.name === 'CUST-1' ? olderRead.promise : readCustomer(params),
    );
    await renderForm(adapter);

    await chooseCustomer(user, 'Birinci müşteri');
    await chooseCustomer(user, 'İkinci müşteri');
    await waitFor(() => expect(screen.getByLabelText('Müşteri adı')).toHaveValue('İkinci AŞ'));
    await act(async () => {
      olderRead.answer(CUSTOMERS['CUST-1'] as RecordDocument);
      await olderRead.promise;
    });

    expect(screen.getByLabelText('Müşteri adı')).toHaveValue('İkinci AŞ');
    expect(screen.getByLabelText('Müşteri grubu')).toHaveValue('Perakende');
  });

  it('ignores the answer of a read that was running when the user discarded the changes', async () => {
    const user = userEvent.setup();
    const slowRead = pendingRead();
    const adapter = createAdapter(readCustomer);
    // The record on the server points to the customer whose read runs. So the form still
    // points to that customer after the discard, and only the cancelled read keeps the answer out.
    const withCustomer = { ...FORM_RECORD, musteri: 'CUST-1', musteri_adi: 'Sunucudaki ad' };
    serveFormRecords(
      adapter,
      (params) => (params.name === 'CUST-1' ? slowRead.promise : readCustomer(params)),
      withCustomer,
      withCustomer,
    );
    await renderForm(adapter);

    await chooseCustomer(user, 'İkinci müşteri');
    await waitFor(() => expect(screen.getByLabelText('Müşteri adı')).toHaveValue('İkinci AŞ'));
    await chooseCustomer(user, 'Birinci müşteri');
    await user.click(screen.getByRole('button', { name: 'Vazgeç' }));
    await act(async () => {
      slowRead.answer(CUSTOMERS['CUST-1'] as RecordDocument);
      await slowRead.promise;
    });

    expect(screen.getByLabelText('Müşteri adı')).toHaveValue('Sunucudaki ad');
    expect(screen.queryByRole('button', { name: 'Vazgeç' })).toBeNull();
  });

  it('ignores the answer of a read that was running when the user saved', async () => {
    const user = userEvent.setup();
    const slowRead = pendingRead();
    const adapter = createAdapter(() => slowRead.promise);
    // The saved record points to the customer whose read runs. So only the cancelled read
    // keeps the late answer out of the saved record.
    vi.mocked(adapter.saveRecord).mockResolvedValue({
      ...FORM_RECORD,
      modified: '2026-11-22 10:00:00.000001',
      musteri: 'CUST-1',
      musteri_adi: 'Sunucunun yazdığı ad',
    });
    await renderForm(adapter);

    await chooseCustomer(user, 'Birinci müşteri');
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    await waitFor(() =>
      expect(screen.getByLabelText('Müşteri adı')).toHaveValue('Sunucunun yazdığı ad'),
    );
    await act(async () => {
      slowRead.answer(CUSTOMERS['CUST-1'] as RecordDocument);
      await slowRead.promise;
    });

    expect(vi.mocked(adapter.saveRecord).mock.calls[0]?.[0].data).toEqual({ musteri: 'CUST-1' });
    expect(screen.getByLabelText('Müşteri adı')).toHaveValue('Sunucunun yazdığı ad');
    expect(screen.queryByRole('button', { name: 'Vazgeç' })).toBeNull();
  });

  it('reads the link that the user changed while the save was running', async () => {
    const user = userEvent.setup();
    const second = pendingRead();
    const adapter = createAdapter(async (params) =>
      params.name === 'CUST-2' ? second.promise : readCustomer(params),
    );
    let finishSave: (saved: RecordDocument) => void = () => undefined;
    vi.mocked(adapter.saveRecord).mockImplementation(
      () => new Promise<RecordDocument>((resolve) => (finishSave = resolve)),
    );
    await renderForm(adapter);
    await chooseCustomer(user, 'Birinci müşteri');
    await waitFor(() => expect(screen.getByLabelText('Müşteri adı')).toHaveValue('Birinci Ltd'));
    await user.click(screen.getByRole('button', { name: /Kaydet/ }));
    await chooseCustomer(user, 'İkinci müşteri');

    await act(async () =>
      finishSave({
        ...FORM_RECORD,
        modified: '2026-11-22 09:00:00.000002',
        musteri: 'CUST-1',
        musteri_adi: 'Birinci Ltd',
        musteri_grubu: 'Toptan',
      }),
    );
    await act(async () => second.answer(CUSTOMERS['CUST-2'] as RecordDocument));

    await waitFor(() => expect(screen.getByLabelText('Müşteri adı')).toHaveValue('İkinci AŞ'));
    expect(screen.getByLabelText('Müşteri grubu')).toHaveValue('Perakende');
  });

  it.each([
    ['once', ['İkinci müşteri']],
    ['twice', ['İkinci müşteri', 'Üçüncü müşteri']],
  ])(
    'does not bring the older copy back when the link changed %s during the save',
    async (_times, choices) => {
      const user = userEvent.setup();
      const meta = formMetaWith({ musteri_adi: { fetch_if_empty: true } });
      const last = pendingRead();
      const adapter = createAdapter(
        (params) => (params.name === 'CUST-1' ? readCustomer(params) : last.promise),
        meta,
      );
      vi.mocked(adapter.searchLink).mockResolvedValue([
        ...CUSTOMER_OPTIONS,
        { value: 'CUST-3', label: 'Üçüncü müşteri' },
      ]);
      let finishSave: (saved: RecordDocument) => void = () => undefined;
      vi.mocked(adapter.saveRecord).mockImplementation(
        () => new Promise<RecordDocument>((resolve) => (finishSave = resolve)),
      );
      await renderForm(adapter);
      await chooseCustomer(user, 'Birinci müşteri');
      await waitFor(() => expect(screen.getByLabelText('Müşteri adı')).toHaveValue('Birinci Ltd'));
      await user.click(screen.getByRole('button', { name: /Kaydet/ }));
      for (const choice of choices) await chooseCustomer(user, choice);
      expect(screen.getByLabelText('Müşteri adı')).toHaveValue('');

      await act(async () =>
        finishSave({
          ...FORM_RECORD,
          modified: '2026-11-22 09:00:00.000002',
          musteri: 'CUST-1',
          musteri_adi: 'Birinci Ltd',
          musteri_grubu: 'Toptan',
        }),
      );
      expect(screen.getByLabelText('Müşteri adı')).toHaveValue('');
      await act(async () => last.answer(CUSTOMERS['CUST-2'] as RecordDocument));

      await waitFor(() => expect(screen.getByLabelText('Müşteri adı')).toHaveValue('İkinci AŞ'));
    },
  );

  it('does not take the name that the server filled for an older link', async () => {
    const user = userEvent.setup();
    const meta = formMetaWith({ musteri_adi: { fetch_if_empty: true } });
    const second = pendingRead();
    const adapter = createAdapter(
      (params) => (params.name === 'CUST-2' ? second.promise : pendingRead().promise),
      meta,
    );
    let finishSave: (saved: RecordDocument) => void = () => undefined;
    vi.mocked(adapter.saveRecord).mockImplementation(
      () => new Promise<RecordDocument>((resolve) => (finishSave = resolve)),
    );
    await renderForm(adapter);
    await chooseCustomer(user, 'Birinci müşteri');
    await user.click(screen.getByRole('button', { name: /Kaydet/ }));
    await chooseCustomer(user, 'İkinci müşteri');
    await act(async () =>
      finishSave({
        ...FORM_RECORD,
        modified: '2026-11-22 09:00:00.000002',
        musteri: 'CUST-1',
        musteri_adi: 'Birinci Ltd',
        musteri_grubu: 'Toptan',
      }),
    );
    expect(screen.getByLabelText('Müşteri adı')).toHaveValue('');
    await act(async () => second.answer(CUSTOMERS['CUST-2'] as RecordDocument));

    await waitFor(() => expect(screen.getByLabelText('Müşteri adı')).toHaveValue('İkinci AŞ'));
  });

  it.each([
    ['answers later', true],
    ['failed', false],
  ])(
    'does not keep the name of a newer record beside the link of the draft when the read %s',
    async (_state, answers) => {
      const user = userEvent.setup();
      const meta = formMetaWith({ musteri_adi: { fetch_if_empty: true } });
      const read = pendingRead();
      const readLinked: LinkedRead = () =>
        answers
          ? read.promise
          : Promise.reject(new RecordApiError({ code: 'network', message: 'connection lost' }));
      const adapter = createAdapter(readLinked, meta);
      serveFormRecords(adapter, readLinked, FORM_RECORD, {
        ...FORM_RECORD,
        modified: '2026-11-22 10:00:00.000001',
        musteri: 'CUST-9',
        musteri_adi: 'Dokuz Ltd',
      });
      vi.mocked(adapter.saveRecord).mockRejectedValue(
        new RecordApiError({ code: 'conflict', message: 'someone else saved the record' }),
      );
      await renderForm(adapter);
      await chooseCustomer(user, 'İkinci müşteri');
      await user.click(screen.getByRole('button', { name: 'Kaydet' }));
      await user.click(await screen.findByRole('button', { name: 'Taslağımı koru' }));

      expect(screen.getByLabelText('Müşteri adı')).toHaveValue('');
      if (answers) {
        await act(async () => read.answer(CUSTOMERS['CUST-2'] as RecordDocument));
        await waitFor(() => expect(screen.getByLabelText('Müşteri adı')).toHaveValue('İkinci AŞ'));
      }
    },
  );

  it('removes the error of a copy that a new link empties', async () => {
    const user = userEvent.setup();
    const meta = formMetaWith({ musteri_adi: { fetch_if_empty: true, length: 5 } });
    const adapter = createAdapter(
      (params) => (params.name === 'CUST-2' ? pendingRead().promise : readCustomer(params)),
      meta,
    );
    await renderForm(adapter);
    await chooseCustomer(user, 'Birinci müşteri');
    await waitFor(() => expect(screen.getByLabelText('Müşteri adı')).toHaveValue('Birinci Ltd'));
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    await waitFor(() =>
      expect(screen.getByLabelText('Müşteri adı')).toHaveAttribute('aria-invalid', 'true'),
    );
    await chooseCustomer(user, 'İkinci müşteri');

    expect(screen.getByLabelText('Müşteri adı')).toHaveValue('');
    expect(screen.getByLabelText('Müşteri adı')).not.toHaveAttribute('aria-invalid', 'true');
  });

  it('empties the older copy when the link itself is copied only when it is empty', async () => {
    const user = userEvent.setup();
    const meta = formMetaWith({
      musteri: { fetch_if_empty: true },
      musteri_adi: { fetch_if_empty: true },
    });
    const adapter = createAdapter(
      (params) => (params.name === 'CUST-2' ? pendingRead().promise : readCustomer(params)),
      meta,
    );
    await renderForm(adapter);
    await chooseCustomer(user, 'Birinci müşteri');
    await waitFor(() => expect(screen.getByLabelText('Müşteri adı')).toHaveValue('Birinci Ltd'));
    await chooseCustomer(user, 'İkinci müşteri');

    expect(screen.getByLabelText('Müşteri adı')).toHaveValue('');
  });

  it('shows the value of the server when the copy arrived while the save was running', async () => {
    const user = userEvent.setup();
    const read = pendingRead();
    const adapter = createAdapter(() => read.promise);
    let finishSave: (saved: RecordDocument) => void = () => undefined;
    vi.mocked(adapter.saveRecord).mockImplementation(
      () => new Promise<RecordDocument>((resolve) => (finishSave = resolve)),
    );
    await renderForm(adapter);
    await chooseCustomer(user, 'Birinci müşteri');
    await user.click(screen.getByRole('button', { name: /Kaydet/ }));
    await act(async () => read.answer(CUSTOMERS['CUST-1'] as RecordDocument));
    await act(async () =>
      finishSave({
        ...FORM_RECORD,
        modified: '2026-11-22 09:00:00.000002',
        musteri: 'CUST-1',
        musteri_adi: 'Birinci Limited',
        musteri_grubu: 'Toptan',
      }),
    );

    await waitFor(() =>
      expect(screen.getByLabelText('Müşteri adı')).toHaveValue('Birinci Limited'),
    );
    expect(screen.getByRole('button', { name: /Kaydet/ })).toBeDisabled();
  });

  it('applies the answer of a read that was running when the save failed', async () => {
    const user = userEvent.setup();
    const slowRead = pendingRead();
    const adapter = createAdapter((params) =>
      params.name === 'CUST-2' ? slowRead.promise : readCustomer(params),
    );
    vi.mocked(adapter.saveRecord).mockRejectedValue(new Error('the network is down'));
    await renderForm(adapter);

    await chooseCustomer(user, 'Birinci müşteri');
    await waitFor(() => expect(screen.getByLabelText('Müşteri adı')).toHaveValue('Birinci Ltd'));
    await chooseCustomer(user, 'İkinci müşteri');
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Kaydet' })).toBeEnabled());
    expect(adapter.saveRecord).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Müşteri adı')).toHaveValue('Birinci Ltd');
    await act(async () => {
      slowRead.answer(CUSTOMERS['CUST-2'] as RecordDocument);
      await slowRead.promise;
    });

    await waitFor(() => expect(screen.getByLabelText('Müşteri adı')).toHaveValue('İkinci AŞ'));
    expect(screen.getByLabelText('Müşteri grubu')).toHaveValue('Perakende');
  });

  it('ignores the answer of a read that was running when the user loaded the server version', async () => {
    const user = userEvent.setup();
    const slowRead = pendingRead();
    const adapter = createAdapter((params) =>
      params.name === 'CUST-2' ? slowRead.promise : readCustomer(params),
    );
    vi.mocked(adapter.saveRecord).mockRejectedValue(
      new RecordApiError({ code: 'conflict', message: 'someone else saved the record' }),
    );
    // The server version points to the customer whose read runs. So only the cancelled read
    // keeps the late answer out of the loaded record.
    serveFormRecords(
      adapter,
      (params) => (params.name === 'CUST-2' ? slowRead.promise : readCustomer(params)),
      FORM_RECORD,
      {
        ...FORM_RECORD,
        modified: '2026-11-22 10:00:00.000001',
        musteri: 'CUST-2',
        musteri_adi: 'Sunucudaki ad',
      },
    );
    await renderForm(adapter);

    await chooseCustomer(user, 'Birinci müşteri');
    await waitFor(() => expect(screen.getByLabelText('Müşteri adı')).toHaveValue('Birinci Ltd'));
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    const reloadButton = await screen.findByRole('button', { name: 'Sunucu sürümünü yükle' });
    await chooseCustomer(user, 'İkinci müşteri');
    await user.click(reloadButton);
    await act(async () => {
      slowRead.answer(CUSTOMERS['CUST-2'] as RecordDocument);
      await slowRead.promise;
    });

    expect(screen.getByLabelText('Müşteri adı')).toHaveValue('Sunucudaki ad');
    expect(screen.queryByRole('button', { name: 'Vazgeç' })).toBeNull();
  });

  it('removes the error of a target that receives a copied value', async () => {
    const user = userEvent.setup();
    const requiredNameMeta: DocTypeMeta = {
      ...FORM_META,
      schema: {
        ...FORM_META.schema,
        fields: FORM_FIELDS.map((field) =>
          field.fieldname === 'musteri_adi' ? { ...field, reqd: true } : field,
        ),
      },
    };
    const adapter = createAdapter(readCustomer, requiredNameMeta);
    await renderForm(adapter);

    await user.type(screen.getByLabelText('Açıklama'), ' ek');
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    expect(screen.getByLabelText(/Müşteri adı/)).toHaveAttribute('aria-invalid', 'true');
    await chooseCustomer(user, 'Birinci müşteri');

    await waitFor(() => expect(screen.getByLabelText(/Müşteri adı/)).toHaveValue('Birinci Ltd'));
    expect(screen.getByLabelText(/Müşteri adı/)).not.toHaveAttribute('aria-invalid', 'true');
    expect(adapter.saveRecord).not.toHaveBeenCalled();
  });

  it('ignores the late answer of a link that another copy changed meanwhile', async () => {
    const user = userEvent.setup();
    const orderField = makeField({
      fieldname: 'siparis',
      fieldtype: 'Link',
      label: 'Sipariş',
      options: 'Sales Order',
      component: 'link-select',
    });
    const customerFromOrder = formMetaWith(
      { musteri: { fetch_from: 'siparis.customer' }, aciklama: { fetch_from: 'siparis.note' } },
      [orderField],
    );
    const olderRead = pendingRead();
    const adapter = createAdapter(
      async (params) =>
        params.doctype === 'Sales Order'
          ? { name: params.name, customer: 'CUST-2', note: 'Sipariş notu' }
          : olderRead.promise,
      customerFromOrder,
    );
    vi.mocked(adapter.searchLink).mockImplementation(async (params) =>
      params.doctype === 'Sales Order'
        ? [{ value: 'SO-1', label: 'Birinci sipariş' }]
        : CUSTOMER_OPTIONS,
    );
    await renderForm(adapter);

    await chooseCustomer(user, 'Birinci müşteri');
    await user.click(screen.getByRole('combobox', { name: /Sipariş/ }));
    await user.click(await screen.findByText('Birinci sipariş'));
    // The answer of the order is in the form now. It changed the customer.
    await waitFor(() => expect(screen.getByLabelText('Açıklama')).toHaveValue('Sipariş notu'));
    await act(async () => {
      olderRead.answer(CUSTOMERS['CUST-1'] as RecordDocument);
      await olderRead.promise;
    });
    expect(screen.getByLabelText('Müşteri adı')).toHaveValue('');
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));

    await waitFor(() => expect(adapter.saveRecord).toHaveBeenCalledTimes(1));
    expect(vi.mocked(adapter.saveRecord).mock.calls[0]?.[0].data).toEqual({
      siparis: 'SO-1',
      musteri: 'CUST-2',
      aciklama: 'Sipariş notu',
    });
    // The copied customer starts no read of its own.
    expect(linkedReads(adapter)).toEqual([
      expect.objectContaining({ doctype: 'Customer', name: 'CUST-1' }),
      expect.objectContaining({ doctype: 'Sales Order', name: 'SO-1' }),
    ]);
  });

  it('empties a dynamic link and its copied value when a copy changes the document type', async () => {
    const user = userEvent.setup();
    const adapter = createAdapter(
      async (params) => ({ ...(await readCustomer(params)), target_type: 'Görev' }),
      TYPE_FROM_CUSTOMER,
    );
    await renderForm(adapter);

    await chooseCustomer(user, 'Birinci müşteri');
    await waitFor(() => expect(screen.getByLabelText('Hedef türü')).toHaveValue('Görev'));
    expect(screen.getByLabelText('Hedef başlığı')).toHaveValue('');
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));

    await waitFor(() => expect(adapter.saveRecord).toHaveBeenCalledTimes(1));
    expect(vi.mocked(adapter.saveRecord).mock.calls[0]?.[0].data).toEqual({
      musteri: 'CUST-1',
      musteri_adi: 'Birinci Ltd',
      hedef_turu: 'Görev',
      hedef: null,
      hedef_basligi: '',
    });
    expect(linkedReads(adapter)).toHaveLength(1);
  });

  it('keeps a dynamic link when a copy brings the document type that the form has', async () => {
    const user = userEvent.setup();
    const adapter = createAdapter(
      async (params) => ({ ...(await readCustomer(params)), target_type: 'Proje' }),
      TYPE_FROM_CUSTOMER,
    );
    await renderForm(adapter);

    await chooseCustomer(user, 'Birinci müşteri');
    await waitFor(() => expect(screen.getByLabelText('Müşteri adı')).toHaveValue('Birinci Ltd'));
    expect(screen.getByLabelText('Hedef başlığı')).toHaveValue('Eski başlık');
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));

    await waitFor(() => expect(adapter.saveRecord).toHaveBeenCalledTimes(1));
    expect(vi.mocked(adapter.saveRecord).mock.calls[0]?.[0].data).toEqual({
      musteri: 'CUST-1',
      musteri_adi: 'Birinci Ltd',
    });
  });

  /**
   * The user picks a target and saves while its read runs. The save meets a newer record on
   * the server, and the user keeps the draft over that record. Then the read answers.
   *
   * With `answerFirst` the read answers while the form shows the conflict, and the user keeps
   * the draft after that. `beforeKeep` runs in between, with the answer `title` in the form.
   */
  async function keepDraftOverNewerRecord(
    newerRecord: RecordDocument,
    order: {
      answerFirst?: boolean;
      title?: string;
      beforeKeep?: (user: ReturnType<typeof userEvent.setup>) => Promise<void>;
      readOfTask?: LinkedRead;
    } = {},
  ) {
    const title = order.title ?? 'Okunan başlık';
    const user = userEvent.setup();
    const slowRead = pendingRead();
    // A record of the linked task type gives no answer, unless the test passes a read.
    const readOfTask = order.readOfTask ?? (() => pendingRead().promise);
    const readLinked: LinkedRead = (params) =>
      params.doctype === 'Görev' ? readOfTask(params) : slowRead.promise;
    const adapter = createAdapter(readLinked);
    serveFormRecords(adapter, readLinked, FORM_RECORD, newerRecord);
    vi.mocked(adapter.saveRecord).mockRejectedValue(
      new RecordApiError({ code: 'conflict', message: 'someone else saved the record' }),
    );
    await renderForm(adapter);

    await user.click(screen.getByRole('combobox', { name: /Hedef/ }));
    await user.click(await screen.findByText('Birinci müşteri'));
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    const keepDraft = await screen.findByRole('button', { name: 'Taslağımı koru' });
    const answer = async () => {
      await act(async () => {
        slowRead.answer({ name: 'CUST-1', title });
        await slowRead.promise;
      });
    };
    if (order.answerFirst) {
      await answer();
      await waitFor(() => expect(screen.getByLabelText('Hedef başlığı')).toHaveValue(title));
      await order.beforeKeep?.(user);
      await user.click(keepDraft);
    } else {
      await user.click(keepDraft);
      await answer();
    }
    return adapter;
  }

  const NEWER_TYPE: RecordDocument = {
    ...FORM_RECORD,
    modified: '2026-11-22 10:00:00.000001',
    hedef_turu: 'Görev',
  };

  const SAME_TYPE: RecordDocument = {
    ...FORM_RECORD,
    modified: '2026-11-22 10:00:00.000001',
    aciklama: 'Başkasının açıklaması',
  };
  const readTaskTitle: LinkedRead = async (params) => ({
    name: params.name,
    title: 'Görevin başlığı',
  });

  it('removes a copied title when the draft is kept over another document type', async () => {
    const adapter = await keepDraftOverNewerRecord(NEWER_TYPE, { answerFirst: true });

    expect(screen.getByLabelText('Hedef türü')).toHaveValue('Görev');
    await waitFor(() => expect(screen.getByLabelText('Hedef başlığı')).toHaveValue('Eski başlık'));
    expect(linkedReads(adapter)).toEqual([
      expect.objectContaining({ doctype: 'Proje', name: 'CUST-1' }),
      expect.objectContaining({ doctype: 'Görev', name: 'CUST-1' }),
    ]);
  });

  it('copies the title of the record that the kept link points to now', async () => {
    await keepDraftOverNewerRecord(NEWER_TYPE, { answerFirst: true, readOfTask: readTaskTitle });

    await waitFor(() =>
      expect(screen.getByLabelText('Hedef başlığı')).toHaveValue('Görevin başlığı'),
    );
  });

  it('reads no record when the kept link points to the record that it pointed to', async () => {
    const adapter = await keepDraftOverNewerRecord(SAME_TYPE, { answerFirst: true });

    expect(screen.getByLabelText('Hedef başlığı')).toHaveValue('Okunan başlık');
    expect(linkedReads(adapter)).toHaveLength(1);
  });

  it('keeps a dynamic link that the user emptied, when the draft loses the copies beside it', async () => {
    const user = userEvent.setup();
    const meta = formMetaWith({}, [
      makeField({
        fieldname: 'alt_turu',
        fieldtype: 'Data',
        label: 'Alt türü',
        length: 40,
        fetch_from: 'hedef.alt_turu',
      }),
      makeField({
        fieldname: 'alt',
        fieldtype: 'Dynamic Link',
        label: 'Alt kayıt',
        options: 'alt_turu',
        component: 'link-select',
        read_only: true,
        fetch_from: 'hedef.alt',
      }),
    ]);
    const older = { ...FORM_RECORD, alt_turu: 'Depo', alt: 'DEPO-1' };
    const newer = { ...older, modified: '2026-11-22 10:00:00.000001', hedef_turu: 'Görev' };
    const readLinked: LinkedRead = (params) =>
      params.doctype === 'Görev'
        ? pendingRead().promise
        : Promise.resolve({
            name: params.name,
            title: 'Okunan başlık',
            alt_turu: 'Depo',
            alt: 'DEPO-7',
          });
    const adapter = createAdapter(readLinked, meta);
    serveFormRecords(adapter, readLinked, older, newer);
    vi.mocked(adapter.saveRecord).mockRejectedValue(
      new RecordApiError({ code: 'conflict', message: 'someone else saved the record' }),
    );
    // The value that the read-only link field shows.
    const shownLink = () =>
      screen
        .getByRole('combobox', { name: 'Alt kayıt' })
        .closest('.ant-select')
        ?.querySelector('[title]')?.textContent ?? '';
    await renderForm(adapter);

    await user.click(screen.getByRole('combobox', { name: /Hedef/ }));
    await user.click(await screen.findByText('Birinci müşteri'));
    await waitFor(() => expect(shownLink()).toBe('DEPO-7'));
    // The user changes the document type of the copied dynamic link. That empties the link.
    await user.type(screen.getByLabelText('Alt türü'), 'x');
    expect(shownLink()).toBe('');
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    await user.click(await screen.findByRole('button', { name: 'Taslağımı koru' }));

    await waitFor(() => expect(screen.getByLabelText('Hedef türü')).toHaveValue('Görev'));
    expect(screen.getByLabelText('Hedef başlığı')).toHaveValue('Eski başlık');
    expect(screen.getByLabelText('Alt türü')).toHaveValue('Depox');
    expect(shownLink()).toBe('');
  });

  it('reads no record for a link that only the newer record changed', async () => {
    const user = userEvent.setup();
    const adapter = createAdapter(async (params) => ({
      name: params.name,
      title: 'Okunan başlık',
    }));
    serveFormRecords(
      adapter,
      async (params) => ({ name: params.name, title: 'Okunan başlık' }),
      FORM_RECORD,
      {
        ...SAME_TYPE,
        hedef: 'PRJ-2',
        hedef_basligi: 'Sunucudaki başlık',
      },
    );
    vi.mocked(adapter.saveRecord).mockRejectedValue(
      new RecordApiError({ code: 'conflict', message: 'someone else saved the record' }),
    );
    await renderForm(adapter);

    await user.type(screen.getByLabelText('Hedef başlığı'), ' ek');
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    await user.click(await screen.findByRole('button', { name: 'Taslağımı koru' }));

    await waitFor(() =>
      expect(screen.getByLabelText('Açıklama')).toHaveValue('Başkasının açıklaması'),
    );
    expect(screen.getByLabelText('Hedef başlığı')).toHaveValue('Eski başlık ek');
    expect(linkedReads(adapter)).toEqual([]);
  });

  it('keeps a copy that arrives between the last render and the kept draft', async () => {
    const user = userEvent.setup();
    const slowRead = pendingRead();
    const adapter = createAdapter(() => slowRead.promise);
    serveFormRecords(adapter, () => slowRead.promise, FORM_RECORD, SAME_TYPE);
    vi.mocked(adapter.saveRecord).mockRejectedValue(
      new RecordApiError({ code: 'conflict', message: 'someone else saved the record' }),
    );
    await renderForm(adapter);
    await user.click(screen.getByRole('combobox', { name: /Hedef/ }));
    await user.click(await screen.findByText('Birinci müşteri'));
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    const keepDraft = await screen.findByRole('button', { name: 'Taslağımı koru' });

    // Inside one `act` the form does not render between the answer and the click.
    await act(async () => {
      slowRead.answer({ name: 'CUST-1', title: 'Okunan başlık' });
      for (let turn = 0; turn < 20; turn += 1) {
        await Promise.resolve();
      }
      fireEvent.click(keepDraft);
    });

    expect(screen.getByLabelText('Açıklama')).toHaveValue('Başkasının açıklaması');
    expect(screen.getByLabelText('Hedef başlığı')).toHaveValue('Okunan başlık');
  });

  it('keeps a copied title when the draft is kept over the same document type', async () => {
    await keepDraftOverNewerRecord(SAME_TYPE, { answerFirst: true });

    expect(screen.getByLabelText('Açıklama')).toHaveValue('Başkasının açıklaması');
    expect(screen.getByLabelText('Hedef başlığı')).toHaveValue('Okunan başlık');
  });

  it('keeps a title that the user wrote until the record of the kept link answers', async () => {
    const taskRead = pendingRead();
    await keepDraftOverNewerRecord(NEWER_TYPE, {
      answerFirst: true,
      readOfTask: () => taskRead.promise,
      beforeKeep: async (user) => {
        await user.clear(screen.getByLabelText('Hedef başlığı'));
        await user.type(screen.getByLabelText('Hedef başlığı'), 'Elle yazılan');
      },
    });

    expect(screen.getByLabelText('Hedef türü')).toHaveValue('Görev');
    expect(screen.getByLabelText('Hedef başlığı')).toHaveValue('Elle yazılan');
    await act(async () => {
      taskRead.answer({ name: 'CUST-1', title: 'Görevin başlığı' });
      await taskRead.promise;
    });
    await waitFor(() =>
      expect(screen.getByLabelText('Hedef başlığı')).toHaveValue('Görevin başlığı'),
    );
  });

  it('removes the error of a copied title that the kept draft loses', async () => {
    const tooLong = 'Kırk karakteri aşan çok uzun bir başlık metni burada';
    await keepDraftOverNewerRecord(NEWER_TYPE, {
      answerFirst: true,
      title: tooLong,
      beforeKeep: async (user) => {
        await user.click(screen.getByRole('button', { name: 'Kaydet' }));
        expect(screen.getByLabelText('Hedef başlığı')).toHaveAttribute('aria-invalid', 'true');
      },
    });

    await waitFor(() => expect(screen.getByLabelText('Hedef başlığı')).toHaveValue('Eski başlık'));
    expect(screen.getByLabelText('Hedef başlığı')).not.toHaveAttribute('aria-invalid', 'true');
  });

  it('removes a copied title when a field action returns another document type', async () => {
    const user = userEvent.setup();
    const actionMeta = formMetaWith({}, [
      makeField({ fieldname: 'onayla', fieldtype: 'Button', label: 'Onayla', component: 'button' }),
    ]);
    const adapter = createAdapter(
      async (params) =>
        params.doctype === 'Görev'
          ? readTaskTitle(params)
          : { name: 'CUST-1', title: 'Okunan başlık' },
      actionMeta,
    );
    adapter.runDocAction = vi.fn(async () => NEWER_TYPE);
    await renderForm(adapter);

    await user.click(screen.getByRole('combobox', { name: /Hedef/ }));
    await user.click(await screen.findByText('Birinci müşteri'));
    await waitFor(() =>
      expect(screen.getByLabelText('Hedef başlığı')).toHaveValue('Okunan başlık'),
    );
    await user.click(screen.getByRole('button', { name: 'Onayla' }));

    await waitFor(() => expect(screen.getByLabelText('Hedef türü')).toHaveValue('Görev'));
    await waitFor(() =>
      expect(screen.getByLabelText('Hedef başlığı')).toHaveValue('Görevin başlığı'),
    );
    expect(linkedReads(adapter)).toEqual([
      expect.objectContaining({ doctype: 'Proje', name: 'CUST-1' }),
      expect.objectContaining({ doctype: 'Görev', name: 'CUST-1' }),
    ]);
  });

  it('reads the kept link when its name arrived while the field action was running', async () => {
    const user = userEvent.setup();
    const actionMeta = formMetaWith({ hedef: { read_only: true, fetch_from: 'musteri.target' } }, [
      makeField({ fieldname: 'onayla', fieldtype: 'Button', label: 'Onayla', component: 'button' }),
    ]);
    const customerRead = pendingRead();
    const adapter = createAdapter(
      (params) => (params.doctype === 'Customer' ? customerRead.promise : readTaskTitle(params)),
      actionMeta,
    );
    const action = pendingRead();
    adapter.runDocAction = vi.fn(() => action.promise);
    await renderForm(adapter);

    await chooseCustomer(user, 'Birinci müşteri');
    await user.click(screen.getByRole('button', { name: 'Onayla' }));
    await waitFor(() => expect(adapter.runDocAction).toHaveBeenCalledTimes(1));
    await act(async () => {
      customerRead.answer({ name: 'CUST-1', target: 'TASK-7' });
      await customerRead.promise;
    });
    await act(async () => {
      action.answer(NEWER_TYPE);
      await action.promise;
    });

    await waitFor(() =>
      expect(screen.getByLabelText('Hedef başlığı')).toHaveValue('Görevin başlığı'),
    );
    expect(linkedReads(adapter)).toEqual([
      expect.objectContaining({ doctype: 'Customer', name: 'CUST-1' }),
      expect.objectContaining({ doctype: 'Görev', name: 'TASK-7' }),
    ]);
  });

  it('keeps the title empty when a field action returns under a link that the user emptied', async () => {
    const actionMeta = formMetaWith({}, [
      makeField({ fieldname: 'onayla', fieldtype: 'Button', label: 'Onayla', component: 'button' }),
    ]);
    const user = userEvent.setup();
    const adapter = createAdapter(readTaskTitle, actionMeta);
    const action = pendingRead();
    adapter.runDocAction = vi.fn(() => action.promise);
    await renderForm(adapter);

    const link = screen.getByRole('combobox', { name: /Hedef/ }).closest('.ant-select');
    const clearButton = link?.querySelector('.ant-select-clear');
    if (!clearButton) {
      throw new Error('the link field has no clear button');
    }
    fireEvent.mouseDown(clearButton);
    await waitFor(() => expect(screen.getByLabelText('Hedef başlığı')).toHaveValue(''));
    await user.click(screen.getByRole('button', { name: 'Onayla' }));
    await waitFor(() => expect(adapter.runDocAction).toHaveBeenCalledTimes(1));
    // An empty link needs no request, so its answer comes before the form renders again.
    await act(async () => {
      action.answer(NEWER_TYPE);
      for (let turn = 0; turn < 20; turn += 1) {
        await Promise.resolve();
      }
    });

    await waitFor(() => expect(screen.getByLabelText('Hedef türü')).toHaveValue('Görev'));
    await waitFor(() => expect(screen.getByLabelText('Hedef başlığı')).toHaveValue(''));
    expect(linkedReads(adapter)).toEqual([]);
  });

  it('copies into a field that is copied only when it is empty, and keeps a filled one', async () => {
    const user = userEvent.setup();
    const meta = formMetaWith({ musteri_adi: { fetch_if_empty: true } });
    const adapter = createAdapter(readCustomer, meta);
    await renderForm(adapter);

    await chooseCustomer(user, 'Birinci müşteri');
    await waitFor(() => expect(screen.getByLabelText('Müşteri adı')).toHaveValue('Birinci Ltd'));
    await user.clear(screen.getByLabelText('Müşteri adı'));
    await user.type(screen.getByLabelText('Müşteri adı'), 'Elle yazılan ad');
    await chooseCustomer(user, 'İkinci müşteri');

    await waitFor(() => expect(screen.getByLabelText('Müşteri grubu')).toHaveValue('Perakende'));
    expect(screen.getByLabelText('Müşteri adı')).toHaveValue('Elle yazılan ad');
  });

  it('replaces and empties its own copy in a field that is copied only when it is empty', async () => {
    const user = userEvent.setup();
    const meta = formMetaWith({ musteri_adi: { fetch_if_empty: true } });
    const adapter = createAdapter(readCustomer, meta);
    await renderForm(adapter);

    await chooseCustomer(user, 'Birinci müşteri');
    await waitFor(() => expect(screen.getByLabelText('Müşteri adı')).toHaveValue('Birinci Ltd'));
    await chooseCustomer(user, 'İkinci müşteri');
    await waitFor(() => expect(screen.getByLabelText('Müşteri adı')).toHaveValue('İkinci AŞ'));

    const link = screen.getByRole('combobox', { name: /Müşteri/ }).closest('.ant-select');
    const clearButton = link?.querySelector('.ant-select-clear');
    if (!clearButton) {
      throw new Error('the link field has no clear button');
    }
    fireEvent.mouseDown(clearButton);
    await waitFor(() => expect(screen.getByLabelText('Müşteri adı')).toHaveValue(''));
  });

  it.each([
    ['still runs', () => pendingRead().promise],
    [
      'failed',
      () => Promise.reject(new RecordApiError({ code: 'network', message: 'connection lost' })),
    ],
  ])(
    'does not save the older copy when the read of the new link %s',
    async (_state, secondRead) => {
      const user = userEvent.setup();
      const meta = formMetaWith({ musteri_adi: { fetch_if_empty: true } });
      const adapter = createAdapter(
        (params) => (params.name === 'CUST-2' ? secondRead() : readCustomer(params)),
        meta,
      );
      await renderForm(adapter);

      await chooseCustomer(user, 'Birinci müşteri');
      await waitFor(() => expect(screen.getByLabelText('Müşteri adı')).toHaveValue('Birinci Ltd'));
      await chooseCustomer(user, 'İkinci müşteri');
      await waitFor(() => expect(linkedReads(adapter)).toHaveLength(2));
      await user.click(screen.getByRole('button', { name: 'Kaydet' }));

      await waitFor(() => expect(adapter.saveRecord).toHaveBeenCalledTimes(1));
      const saved = vi.mocked(adapter.saveRecord).mock.calls[0]?.[0];
      expect(saved?.data['musteri']).toBe('CUST-2');
      expect(saved?.data['musteri_adi'] ?? '').toBe('');
    },
  );

  it('keeps the stored value of a field that is copied only when it is empty', async () => {
    const user = userEvent.setup();
    const meta = formMetaWith({ musteri_adi: { fetch_if_empty: true } });
    const adapter = createAdapter(readCustomer, meta);
    const stored = { ...FORM_RECORD, musteri_adi: 'Kayıttaki ad' };
    serveFormRecords(adapter, readCustomer, stored, stored);
    await renderForm(adapter);

    await chooseCustomer(user, 'Birinci müşteri');

    await waitFor(() => expect(screen.getByLabelText('Müşteri grubu')).toHaveValue('Toptan'));
    expect(screen.getByLabelText('Müşteri adı')).toHaveValue('Kayıttaki ad');
  });

  it('ignores the answer when the kept draft lies over another document type by then', async () => {
    const adapter = await keepDraftOverNewerRecord(NEWER_TYPE);

    expect(screen.getByLabelText('Hedef türü')).toHaveValue('Görev');
    expect(screen.getByLabelText('Hedef başlığı')).toHaveValue('Eski başlık');
    expect(linkedReads(adapter)).toEqual([
      expect.objectContaining({ doctype: 'Proje', name: 'CUST-1' }),
      expect.objectContaining({ doctype: 'Görev', name: 'CUST-1' }),
    ]);
  });

  it('applies the answer when the kept draft still points to the record that was read', async () => {
    await keepDraftOverNewerRecord(SAME_TYPE);

    expect(screen.getByLabelText('Açıklama')).toHaveValue('Başkasının açıklaması');
    await waitFor(() =>
      expect(screen.getByLabelText('Hedef başlığı')).toHaveValue('Okunan başlık'),
    );
  });

  it('keeps the values of the form when the read fails', async () => {
    const user = userEvent.setup();
    const adapter = createAdapter(async () => {
      throw new RecordApiError({ code: 'network', message: 'connection lost' });
    });
    await renderForm(adapter);

    await user.type(screen.getByLabelText('Müşteri adı'), 'Elle yazılan ad');
    await chooseCustomer(user, 'Birinci müşteri');
    await waitFor(() => expect(linkedReads(adapter)).toHaveLength(1));

    expect(screen.getByLabelText('Müşteri adı')).toHaveValue('Elle yazılan ad');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('empties the targets when the user may not read the linked record', async () => {
    const user = userEvent.setup();
    const adapter = createAdapter(async (params) => {
      if (params.name === 'CUST-2') {
        throw new RecordApiError({ code: 'unauthorized', message: 'no permission' });
      }
      return readCustomer(params);
    });
    await renderForm(adapter);

    await chooseCustomer(user, 'Birinci müşteri');
    await waitFor(() => expect(screen.getByLabelText('Müşteri grubu')).toHaveValue('Toptan'));
    await chooseCustomer(user, 'İkinci müşteri');

    await waitFor(() => expect(screen.getByLabelText('Müşteri adı')).toHaveValue(''));
    expect(screen.getByLabelText('Müşteri grubu')).toHaveValue('');
  });
});
