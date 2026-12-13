import { act, render, screen, waitFor } from '@testing-library/react';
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
    const adapter = createAdapter(() => slowRead.promise);
    await renderForm(adapter);

    await chooseCustomer(user, 'Birinci müşteri');
    await user.click(screen.getByRole('button', { name: 'Vazgeç' }));
    await act(async () => {
      slowRead.answer(CUSTOMERS['CUST-1'] as RecordDocument);
      await slowRead.promise;
    });

    expect(screen.getByLabelText('Müşteri adı')).toHaveValue('');
    expect(screen.queryByRole('button', { name: 'Vazgeç' })).toBeNull();
  });

  it('ignores the answer of a read that was running when the user saved', async () => {
    const user = userEvent.setup();
    const slowRead = pendingRead();
    const adapter = createAdapter(() => slowRead.promise);
    await renderForm(adapter);

    await chooseCustomer(user, 'Birinci müşteri');
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    await waitFor(() => expect(adapter.saveRecord).toHaveBeenCalledTimes(1));
    await act(async () => {
      slowRead.answer(CUSTOMERS['CUST-1'] as RecordDocument);
      await slowRead.promise;
    });

    expect(vi.mocked(adapter.saveRecord).mock.calls[0]?.[0].data).toEqual({ musteri: 'CUST-1' });
    expect(screen.getByLabelText('Müşteri adı')).toHaveValue('');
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

    expect(screen.getByLabelText('Müşteri adı')).toHaveValue('');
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
   */
  async function keepDraftOverNewerRecord(newerRecord: RecordDocument) {
    const user = userEvent.setup();
    const slowRead = pendingRead();
    const adapter = createAdapter(() => slowRead.promise);
    let formReads = 0;
    vi.mocked(adapter.getRecord).mockImplementation(async (params: GetRecordParams) => {
      if (params.doctype !== FORM_DOCTYPE) {
        return slowRead.promise;
      }
      formReads += 1;
      return formReads === 1 ? FORM_RECORD : newerRecord;
    });
    vi.mocked(adapter.saveRecord).mockRejectedValue(
      new RecordApiError({ code: 'conflict', message: 'someone else saved the record' }),
    );
    await renderForm(adapter);

    await user.click(screen.getByRole('combobox', { name: /Hedef/ }));
    await user.click(await screen.findByText('Birinci müşteri'));
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    await user.click(await screen.findByRole('button', { name: 'Taslağımı koru' }));
    await act(async () => {
      slowRead.answer({ name: 'CUST-1', title: 'Okunan başlık' });
      await slowRead.promise;
    });
    return adapter;
  }

  it('ignores the answer when the kept draft lies over another document type by then', async () => {
    const adapter = await keepDraftOverNewerRecord({
      ...FORM_RECORD,
      modified: '2026-11-22 10:00:00.000001',
      hedef_turu: 'Görev',
    });

    expect(screen.getByLabelText('Hedef türü')).toHaveValue('Görev');
    expect(screen.getByLabelText('Hedef başlığı')).toHaveValue('Eski başlık');
    expect(linkedReads(adapter)).toEqual([
      expect.objectContaining({ doctype: 'Proje', name: 'CUST-1' }),
    ]);
  });

  it('applies the answer when the kept draft still points to the record that was read', async () => {
    await keepDraftOverNewerRecord({
      ...FORM_RECORD,
      modified: '2026-11-22 10:00:00.000001',
      aciklama: 'Başkasının açıklaması',
    });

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
