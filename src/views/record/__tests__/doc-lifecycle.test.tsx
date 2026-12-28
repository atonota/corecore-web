import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfigProvider } from 'antd';
import { describe, expect, it, vi } from 'vitest';

import type { ApiClient, DocumentRequest, DocumentResponse } from '@/api';
import { ApiError } from '@/api';

import { createDocumentRecordAdapter, RecordApiError } from '../adapter';
import { RecordView } from '../index';
import type { DocTypeMeta, RecordDataAdapter, RecordDocument } from '../types';

// G-71: document lifecycle buttons (Save, Submit, Cancel, Amend) and server field errors.

function makeMeta(isSubmittable: boolean | 'absent'): DocTypeMeta {
  return {
    schema: {
      name: 'Leave Application',
      module: 'HRMS TR',
      sensitivity: 'standard',
      title_field: null,
      search_fields: 'employee_name',
      sort_field: 'modified',
      ...(isSubmittable === 'absent' ? {} : { is_submittable: isSubmittable }),
      fields: [
        {
          fieldname: 'employee_name',
          fieldtype: 'Data',
          label: 'Çalışan Adı',
          read_only: false,
          component: 'input',
          sensitivity: 'standard',
        },
        {
          fieldname: 'description',
          fieldtype: 'Small Text',
          label: 'Açıklama',
          read_only: false,
          component: 'small-text',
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
}

const DRAFT: RecordDocument = {
  name: 'HR-LAP-1',
  modified: '2026-12-03 09:00:00.000001',
  docstatus: 0,
  employee_name: 'Örnek Kişi',
  description: 'Yıllık izin',
};

function createAdapter(
  record: RecordDocument,
  overrides?: Partial<RecordDataAdapter>,
  isSubmittable: boolean | 'absent' = true,
): RecordDataAdapter {
  return {
    getDocTypeMeta: vi.fn(async () => makeMeta(isSubmittable)),
    getRecord: vi.fn(async () => record),
    saveRecord: vi.fn(async (params) => ({
      ...record,
      ...params.data,
      name: params.name ?? 'HR-LAP-1-1',
      docstatus: 0 as const,
      modified: '2026-12-03 10:00:00.000001',
    })),
    searchLink: vi.fn(async () => []),
    submitRecord: vi.fn(async (params) => ({ ...params.record, docstatus: 1 as const })),
    cancelRecord: vi.fn(async () => ({ ...record, docstatus: 2 as const })),
    ...overrides,
  };
}

async function confirmDialog(user: ReturnType<typeof userEvent.setup>, name: string) {
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name }));
}

describe('RecordView document lifecycle buttons (G-71)', () => {
  it('saves a dirty draft, then offers Submit and submits after confirmation', async () => {
    const user = userEvent.setup();
    const adapter = createAdapter(DRAFT);
    render(<RecordView doctype="Leave Application" name="HR-LAP-1" adapter={adapter} />);

    const input = await screen.findByLabelText(/Açıklama/);
    await user.clear(input);
    await user.type(input, 'Yeni açıklama');
    // A dirty draft must be saved first. Submit is not offered yet.
    expect(screen.queryByRole('button', { name: 'Onayla' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    await waitFor(() => expect(adapter.saveRecord).toHaveBeenCalledTimes(1));

    await user.click(await screen.findByRole('button', { name: 'Onayla' }));
    await confirmDialog(user, 'Kaydı onayla');

    await waitFor(() => expect(adapter.submitRecord).toHaveBeenCalledTimes(1));
    expect(adapter.submitRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        doctype: 'Leave Application',
        record: expect.objectContaining({
          name: 'HR-LAP-1',
          modified: '2026-12-03 10:00:00.000001',
          description: 'Yeni açıklama',
        }),
      }),
    );
    expect(await screen.findByText('Onaylı')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Kaydet' })).toBeNull();
    expect(screen.getByRole('button', { name: 'İptal et' })).toBeInTheDocument();
  });

  it('does not submit when the confirmation is dismissed', async () => {
    const user = userEvent.setup();
    const adapter = createAdapter(DRAFT);
    render(<RecordView doctype="Leave Application" name="HR-LAP-1" adapter={adapter} />);

    await user.click(await screen.findByRole('button', { name: 'Onayla' }));
    await confirmDialog(user, 'Vazgeç');
    expect(adapter.submitRecord).not.toHaveBeenCalled();
    expect(screen.getByText('Taslak')).toBeInTheDocument();
  });

  it('cancels a submitted record after confirmation', async () => {
    const user = userEvent.setup();
    const adapter = createAdapter({ ...DRAFT, docstatus: 1 });
    render(<RecordView doctype="Leave Application" name="HR-LAP-1" adapter={adapter} />);

    await user.click(await screen.findByRole('button', { name: 'İptal et' }));
    await confirmDialog(user, 'Kaydı iptal et');

    await waitFor(() =>
      expect(adapter.cancelRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          doctype: 'Leave Application',
          record: expect.objectContaining({ name: 'HR-LAP-1' }),
        }),
      ),
    );
    expect(await screen.findByRole('button', { name: 'Değiştir' })).toBeInTheDocument();
  });

  it('amends a cancelled record into a new draft linked by amended_from', async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    const adapter = createAdapter({ ...DRAFT, docstatus: 2 });
    render(
      <RecordView
        doctype="Leave Application"
        name="HR-LAP-1"
        adapter={adapter}
        onSaved={onSaved}
      />,
    );

    await user.click(await screen.findByRole('button', { name: 'Değiştir' }));

    await waitFor(() => expect(adapter.saveRecord).toHaveBeenCalledTimes(1));
    const params = vi.mocked(adapter.saveRecord).mock.calls[0]?.[0];
    expect(params?.name).toBeUndefined();
    expect(params?.data).toEqual({
      employee_name: 'Örnek Kişi',
      description: 'Yıllık izin',
      amended_from: 'HR-LAP-1',
    });
    await waitFor(() =>
      expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ name: 'HR-LAP-1-1' })),
    );
    expect(await screen.findByText('Taslak')).toBeInTheDocument();
  });

  it('shows no lifecycle buttons when the DocType is not submittable', async () => {
    const adapter = createAdapter({ ...DRAFT, docstatus: 0 }, undefined, 'absent');
    render(<RecordView doctype="Leave Application" name="HR-LAP-1" adapter={adapter} />);
    await screen.findByDisplayValue('Örnek Kişi');
    expect(screen.queryByRole('button', { name: 'Onayla' })).toBeNull();
  });

  it('shows a server field error under the matching field', async () => {
    const user = userEvent.setup();
    const adapter = createAdapter(DRAFT, {
      saveRecord: vi.fn(async () => {
        throw new RecordApiError({
          code: 'validation',
          message: 'Hata: Değer eksik: Çalışan Adı',
          serverMessages: ['Hata: Değer eksik: Çalışan Adı'],
        });
      }),
    });
    render(<RecordView doctype="Leave Application" name="HR-LAP-1" adapter={adapter} />);

    const description = await screen.findByLabelText(/Açıklama/);
    await user.type(description, ' ek');
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));

    const nameInput = screen.getByLabelText(/Çalışan Adı/);
    await waitFor(() => expect(nameInput).toHaveAttribute('aria-invalid', 'true'));
    expect(nameInput).toHaveAccessibleDescription(/Değer eksik: Çalışan Adı/);
    expect(screen.getByLabelText(/Açıklama/)).not.toHaveAttribute('aria-invalid', 'true');
  });

  it('maps MandatoryError field names to the fields', async () => {
    const user = userEvent.setup();
    const adapter = createAdapter(DRAFT, {
      saveRecord: vi.fn(async () => {
        throw new RecordApiError({
          code: 'validation',
          message: 'Sunucu gönderilen değerleri doğrulamadı.',
          missingFields: ['description'],
        });
      }),
    });
    render(<RecordView doctype="Leave Application" name="HR-LAP-1" adapter={adapter} />);

    const nameInput = await screen.findByLabelText(/Çalışan Adı/);
    await user.type(nameInput, ' İki');
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));

    const description = screen.getByLabelText(/Açıklama/);
    await waitFor(() => expect(description).toHaveAttribute('aria-invalid', 'true'));
    expect(description).toHaveAccessibleDescription(/Açıklama alanı zorunludur/);
  });
});

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (reason: unknown) => void = () => undefined;
  const promise = new Promise<T>((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return { promise, resolve, reject };
}

const FORBIDDEN = () =>
  new RecordApiError({
    code: 'unauthorized',
    status: 403,
    message: 'Bu kaydı görüntüleme yetkiniz bulunmuyor.',
  });
const fail = (error: () => RecordApiError) =>
  vi.fn(async () => {
    throw error();
  });
const title = () => screen.getByRole('heading', { level: 1 });
const fields = () => document.querySelector('.rv-fields');

/** The three actions: the record they start from, the way to run them and the adapter call. */
const ACTIONS = [
  { call: 'submitRecord', docstatus: 0, button: 'Onayla', confirm: 'Kaydı onayla' },
  { call: 'cancelRecord', docstatus: 1, button: 'İptal et', confirm: 'Kaydı iptal et' },
  { call: 'saveRecord', docstatus: 2, button: 'Değiştir', confirm: undefined },
] as const;
type Action = (typeof ACTIONS)[number];

async function start(action: Action, override: Partial<RecordDataAdapter>) {
  const user = userEvent.setup();
  const adapter = createAdapter({ ...DRAFT, docstatus: action.docstatus }, override);
  // jsdom fires no animation events. Without motion the dialog runs its close step at once.
  const view = (locale: 'tr' | 'en') => (
    <ConfigProvider theme={{ token: { motion: false } }}>
      <RecordView doctype="Leave Application" name="HR-LAP-1" adapter={adapter} locale={locale} />
    </ConfigProvider>
  );
  const { rerender } = render(view('tr'));
  await user.click(await screen.findByRole('button', { name: action.button }));
  if (action.confirm) await confirmDialog(user, action.confirm);
  return { user, adapter, setLocale: (locale: 'tr' | 'en') => rerender(view(locale)) };
}

describe('RecordView after a lifecycle action', () => {
  it.each(ACTIONS)('$button: a 403 keeps the form and names the action', async (action) => {
    const { setLocale } = await start(action, { [action.call]: fail(FORBIDDEN) });
    expect(await screen.findByText('Bu işlem için yetkiniz yok.')).toHaveRole('generic');
    expect(screen.getByRole('alert')).toHaveTextContent('Bu işlem için yetkiniz yok.');
    expect(screen.getByLabelText(/Açıklama/)).toBeInTheDocument();
    expect(screen.queryByText('Bu kaydı görüntüleme yetkiniz bulunmuyor.')).toBeNull();
    // The dialog is gone and the button has the focus, so the user can go on.
    await waitFor(() => expect(screen.getByRole('button', { name: action.button })).toHaveFocus());
    setLocale('en');
    expect(await screen.findByText('You do not have permission for this action.')).toBeVisible();
  });

  it('a 403 on save keeps the draft', async () => {
    const user = userEvent.setup();
    const adapter = createAdapter(DRAFT, { saveRecord: fail(FORBIDDEN) });
    render(<RecordView doctype="Leave Application" name="HR-LAP-1" adapter={adapter} />);
    await user.type(await screen.findByLabelText(/Açıklama/), ' ek');
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    expect(await screen.findByText('Bu işlem için yetkiniz yok.')).toBeInTheDocument();
    expect(screen.getByLabelText(/Açıklama/)).toHaveValue('Yıllık izin ek');
  });

  it('Save keeps the focus while it runs, then the title takes it and the result is announced', async () => {
    const user = userEvent.setup();
    const wait = deferred<RecordDocument>();
    const adapter = createAdapter(DRAFT, { saveRecord: vi.fn(() => wait.promise) }, false);
    render(<RecordView doctype="Leave Application" name="HR-LAP-1" adapter={adapter} />);
    await user.type(await screen.findByLabelText(/Açıklama/), ' ek');
    const button = screen.getByRole('button', { name: 'Kaydet' });
    await user.click(button);
    expect(button).toBeEnabled();
    expect(button).toHaveClass('ant-btn-loading');
    expect(button).toHaveFocus();
    await user.click(button);
    expect(adapter.saveRecord).toHaveBeenCalledOnce();
    await act(async () => wait.resolve({ ...DRAFT, description: 'Yıllık izin ek' }));
    // The button stays on the page but is disabled now, so it cannot keep the focus.
    expect(title()).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('Kayıt kaydedildi.');
  });

  it('Save does not take the focus from a field the user types in', async () => {
    const user = userEvent.setup();
    const wait = deferred<RecordDocument>();
    const adapter = createAdapter(DRAFT, { saveRecord: vi.fn(() => wait.promise) });
    render(<RecordView doctype="Leave Application" name="HR-LAP-1" adapter={adapter} />);
    await user.type(await screen.findByLabelText(/Açıklama/), ' ek');
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    const nameInput = screen.getByLabelText(/Çalışan Adı/);
    await user.click(nameInput);
    await act(async () => wait.resolve({ ...DRAFT, description: 'Yıllık izin ek' }));
    expect(await screen.findByText('Kayıt kaydedildi.')).toBeInTheDocument();
    expect(nameInput).toHaveFocus();
  });

  it.each([
    ['an error', FORBIDDEN],
    ['a conflict', () => new RecordApiError({ code: 'conflict', message: 'x' })],
  ])('%s brings its banner into view below the sticky header', async (_, error) => {
    const scrolled: { element: Element; margin: string; options: unknown }[] = [];
    const original = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');
    Element.prototype.scrollIntoView = function (this: HTMLElement, options) {
      scrolled.push({ element: this, margin: this.style.scrollMarginBlockStart, options });
    };
    const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(120);
    try {
      await start(ACTIONS[0], { submitRecord: fail(error) });
      const alert = await screen.findByRole('alert');
      const call = scrolled.find((entry) => entry.element === alert);
      expect(call?.margin).toBe('120px');
      // An instant step is no motion, so it also fits `prefers-reduced-motion`.
      expect(call?.options).toEqual({ block: 'nearest', behavior: 'instant' });
    } finally {
      height.mockRestore();
      if (original) Object.defineProperty(Element.prototype, 'scrollIntoView', original);
      else Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    }
  });

  it('a record saved from the new form reads its own server version after a conflict', async () => {
    const user = userEvent.setup();
    const getRecord = vi
      .fn(async (): Promise<RecordDocument> => ({ ...DRAFT, description: 'Sunucudaki metin' }))
      .mockRejectedValueOnce(new RecordApiError({ code: 'network', message: 'x' }));
    const adapter = createAdapter(DRAFT, {
      getRecord,
      submitRecord: fail(() => new RecordApiError({ code: 'conflict', message: 'x' })),
    });
    render(
      <ConfigProvider theme={{ token: { motion: false } }}>
        <RecordView doctype="Leave Application" createMode adapter={adapter} />
      </ConfigProvider>,
    );
    await user.type(await screen.findByLabelText(/Açıklama/), 'Yeni');
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    await user.click(await screen.findByRole('button', { name: 'Onayla' }));
    await confirmDialog(user, 'Kaydı onayla');
    await user.click(await screen.findByRole('button', { name: 'Sunucu sürümünü yükle' }));
    expect(await screen.findByDisplayValue('Sunucudaki metin')).toBeInTheDocument();
    expect(getRecord).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'HR-LAP-1-1' }));
    await waitFor(() => expect(title()).toHaveFocus());
  });

  it('an ended session still opens the sign-in state', async () => {
    await start(ACTIONS[0], {
      submitRecord: fail(() => new RecordApiError({ code: 'session_expired', message: 'x' })),
    });
    expect(await screen.findByText(/Oturum süresi doldu/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Açıklama/)).toBeNull();
  });

  it.each([
    [ACTIONS[0], 'Kayıt onaylandı.'],
    [ACTIONS[1], 'Kayıt iptal edildi.'],
    [ACTIONS[2], 'Yeni taslak oluşturuldu.'],
  ] as const)('$button: success moves the focus to the title and is announced', async (a, text) => {
    await start(a, {});
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(text));
    await waitFor(() => expect(title()).toHaveFocus());
    expect(title()).toHaveAttribute('tabindex', '-1');
    // The dialog's own close step must not take the focus back.
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(title()).toHaveFocus();
  });

  it.each(ACTIONS)('$button: shows progress and locks the fields while it runs', async (action) => {
    const wait = deferred<RecordDocument>();
    await start(action, { [action.call]: vi.fn(() => wait.promise) });
    const button = screen.getByRole('button', { name: new RegExp(action.button) });
    await waitFor(() => expect(button).toHaveClass('ant-btn-loading'));
    // A disabled button loses the focus, so progress alone blocks the second click.
    expect(button).toBeEnabled();
    expect(fields()).toHaveAttribute('inert');
    await act(async () => wait.reject(FORBIDDEN()));
    expect(fields()).not.toHaveAttribute('inert');
    expect(button).not.toHaveClass('ant-btn-loading');
  });

  it('keeps the text that is typed while a save runs', async () => {
    const user = userEvent.setup();
    const wait = deferred<RecordDocument>();
    const adapter = createAdapter(DRAFT, { saveRecord: vi.fn(() => wait.promise) });
    render(<RecordView doctype="Leave Application" name="HR-LAP-1" adapter={adapter} />);
    const input = await screen.findByLabelText(/Açıklama/);
    await user.type(input, ' bir');
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    await user.type(input, ' iki');
    await act(async () => {
      wait.resolve({ ...DRAFT, description: 'Yıllık izin bir', modified: '2026-12-03 10:00:00' });
      await wait.promise;
    });
    expect(input).toHaveValue('Yıllık izin bir iki');
    // The later text is a new draft, so it can be saved next.
    expect(screen.queryByRole('button', { name: 'Onayla' })).toBeNull();
  });

  it('locks the fields while a new record is saved', async () => {
    const user = userEvent.setup();
    const wait = deferred<RecordDocument>();
    const adapter = createAdapter(DRAFT, { saveRecord: vi.fn(() => wait.promise) });
    render(<RecordView doctype="Leave Application" createMode adapter={adapter} />);
    const input = await screen.findByLabelText(/Açıklama/);
    await user.type(input, 'bir');
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    expect(input.closest('[inert]')).not.toBeNull();
    await act(async () => {
      wait.resolve({ ...DRAFT, description: 'bir' });
      await wait.promise;
    });
    expect((await screen.findByLabelText(/Açıklama/)).closest('[inert]')).toBeNull();
  });

  it('a conflict without a draft offers only the server version', async () => {
    const latest = { ...DRAFT, modified: 'v2', description: 'Sunucudaki metin' };
    const getRecord = vi
      .fn(async (): Promise<RecordDocument> => latest)
      .mockResolvedValueOnce(DRAFT);
    const { user } = await start(ACTIONS[0], {
      getRecord,
      submitRecord: fail(() => new RecordApiError({ code: 'conflict', message: 'x' })),
    });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Devam etmek için sunucu sürümünü yükleyin.');
    expect(alert).not.toHaveTextContent(/Taslağınız/);
    expect(within(alert).getAllByRole('button')).toHaveLength(1);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await user.click(within(alert).getByRole('button', { name: 'Sunucu sürümünü yükle' }));
    expect(await screen.findByDisplayValue('Sunucudaki metin')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(title()).toHaveFocus();
  });

  it('a conflict reads the record again when its new version did not arrive', async () => {
    const getRecord = vi
      .fn(async (): Promise<RecordDocument> => ({ ...DRAFT, description: 'Sunucudaki metin' }))
      .mockResolvedValueOnce(DRAFT)
      .mockRejectedValueOnce(new RecordApiError({ code: 'network', message: 'x' }));
    const { user } = await start(ACTIONS[0], {
      getRecord,
      submitRecord: fail(() => new RecordApiError({ code: 'conflict', message: 'x' })),
    });
    const alert = await screen.findByRole('alert');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await user.click(within(alert).getByRole('button', { name: 'Sunucu sürümünü yükle' }));
    expect(await screen.findByDisplayValue('Sunucudaki metin')).toBeInTheDocument();
    await waitFor(() => expect(title()).toHaveFocus());
  });

  it('a conflict with a draft still offers to keep the draft', async () => {
    const user = userEvent.setup();
    const adapter = createAdapter(DRAFT, {
      saveRecord: fail(() => new RecordApiError({ code: 'conflict', message: 'x' })),
    });
    render(<RecordView doctype="Leave Application" name="HR-LAP-1" adapter={adapter} />);
    await user.type(await screen.findByLabelText(/Açıklama/), ' ek');
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Taslağınız form içinde korundu.');
    expect(within(alert).getAllByRole('button')).toHaveLength(2);
  });

  it('keeps the form definition of a language chosen while the action runs', async () => {
    const wait = deferred<RecordDocument>();
    const getDocTypeMeta = vi.fn(async ({ language }: { language?: string | undefined }) => {
      const meta = makeMeta(true);
      if (language !== 'en') return meta;
      const translated = meta.schema.fields.map((field) =>
        field.fieldname === 'description' ? { ...field, label: 'Description' } : field,
      );
      return { ...meta, schema: { ...meta.schema, fields: translated } };
    });
    const { setLocale } = await start(ACTIONS[0], {
      getDocTypeMeta,
      submitRecord: vi.fn(() => wait.promise),
    });
    setLocale('en');
    expect(await screen.findByLabelText(/Description/)).toBeInTheDocument();
    await act(async () => wait.resolve({ ...DRAFT, docstatus: 1 }));
    expect(await screen.findByText('Submitted')).toBeInTheDocument();
    expect(screen.getByText('Description')).toBeInTheDocument();
    expect(screen.queryByText('Açıklama')).toBeNull();
  });
});

function fakeApi(response: DocumentResponse) {
  const requestDocument = vi.fn(async (_req: DocumentRequest) => response);
  return { api: { requestDocument } as Pick<ApiClient, 'requestDocument'>, requestDocument };
}

describe('document record adapter lifecycle requests (G-71)', () => {
  it('submits through the record address and sends the version it read', async () => {
    const { api, requestDocument } = fakeApi({
      ok: true,
      status: 200,
      etag: undefined,
      body: { message: { ...DRAFT, docstatus: 1 } },
    });
    const adapter = createDocumentRecordAdapter({ api });
    const saved = await adapter.submitRecord?.({ doctype: 'Leave Application', record: DRAFT });
    expect(saved?.docstatus).toBe(1);
    expect(requestDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'PUT',
        path: '/api/resource/Leave%20Application/HR-LAP-1',
        body: { docstatus: 1, modified: DRAFT.modified },
      }),
    );
  });

  it('cancels through the record address and sends the version it read', async () => {
    const { api, requestDocument } = fakeApi({
      ok: true,
      status: 200,
      etag: undefined,
      body: { message: { ...DRAFT, docstatus: 2 } },
    });
    const adapter = createDocumentRecordAdapter({ api });
    const saved = await adapter.cancelRecord?.({
      doctype: 'Leave Application',
      record: { ...DRAFT, docstatus: 1 },
    });
    expect(saved?.docstatus).toBe(2);
    expect(requestDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'PUT',
        path: '/api/resource/Leave%20Application/HR-LAP-1',
        body: { docstatus: 2, modified: DRAFT.modified },
      }),
    );
  });

  it('does not send a status change without the version of the record', async () => {
    const { api, requestDocument } = fakeApi({ ok: true, status: 200, etag: undefined, body: {} });
    const adapter = createDocumentRecordAdapter({ api });
    const { modified: _modified, ...unversioned } = DRAFT;
    await expect(
      adapter.submitRecord?.({ doctype: 'Leave Application', record: unversioned }),
    ).rejects.toMatchObject({ code: 'validation' });
    expect(requestDocument).not.toHaveBeenCalled();
  });

  it('keeps every server message and the MandatoryError field names', async () => {
    const messages = JSON.stringify([
      JSON.stringify({ message: 'Değer eksik: <b>Çalışan Adı</b>' }),
      JSON.stringify({ message: 'Değer eksik: Açıklama' }),
    ]);
    const { api } = fakeApi({
      ok: false,
      error: new ApiError({ kind: 'invalid_request', status: 417, code: 'MandatoryError' }),
      body: {
        exc_type: 'MandatoryError',
        exception:
          'frappe.exceptions.MandatoryError: [Leave Application, HR-LAP-1]: employee_name, description',
        _server_messages: messages,
      },
    });
    const adapter = createDocumentRecordAdapter({ api });
    const error = await adapter
      .saveRecord({ doctype: 'Leave Application', name: 'HR-LAP-1', modified: 'x', data: {} })
      .catch((err: unknown) => err);
    expect(error).toBeInstanceOf(RecordApiError);
    const recordError = error as RecordApiError;
    expect(recordError.code).toBe('validation');
    expect(recordError.serverMessages).toEqual([
      'Değer eksik: Çalışan Adı',
      'Değer eksik: Açıklama',
    ]);
    expect(recordError.missingFields).toEqual(['employee_name', 'description']);
  });
});
