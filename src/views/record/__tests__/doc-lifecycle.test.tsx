import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
