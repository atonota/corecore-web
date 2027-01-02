import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { RecordApiError } from '../adapter';
import { CatalogField } from '../catalog';
import { AttachField } from '../fields/SpecializedFields';
import { RecordView } from '../RecordView';
import type { DocField, DocTypeMeta, RecordDataAdapter } from '../types';

const META: DocTypeMeta = {
  schema: {
    name: 'Expense Claim',
    module: 'HRMS TR',
    sensitivity: 'standard',
    fields: [],
    title_field: null,
    search_fields: '',
    sort_field: null,
  },
  child_tables: {},
  catalog_version: 2,
  meta_hash: 'aaaa',
  perm_version: 'bbbb',
  mobile_cache_allowed: false,
};

const ATTACH_FIELD: DocField = {
  fieldname: 'receipt',
  fieldtype: 'Attach',
  label: 'Makbuz',
  read_only: false,
  component: 'attach',
  sensitivity: 'standard',
};

function createStubAdapter(uploadFile?: RecordDataAdapter['uploadFile']): RecordDataAdapter {
  return {
    getDocTypeMeta: vi.fn(),
    getRecord: vi.fn(),
    saveRecord: vi.fn(),
    searchLink: vi.fn(async () => []),
    ...(uploadFile ? { uploadFile } : {}),
  };
}

async function selectAttachmentFile(container: HTMLElement, file: File): Promise<void> {
  const user = userEvent.setup();
  const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]');
  if (!fileInput) {
    throw new Error('Missing file input');
  }
  await user.upload(fileInput, file);
}

describe('Save and Submit wait for a running upload', () => {
  const meta: DocTypeMeta = {
    ...META,
    schema: {
      ...META.schema,
      is_submittable: true,
      fields: [
        {
          fieldname: 'files_section',
          fieldtype: 'Section Break',
          label: 'Ekler',
          collapsible: true,
          read_only: false,
          component: 'section',
          sensitivity: 'standard',
        },
        ATTACH_FIELD,
        { ...ATTACH_FIELD, fieldname: 'note', fieldtype: 'Data', label: 'Not', component: 'input' },
      ],
    },
  };
  const record = { name: 'EXP-1', modified: 'v1', docstatus: 0 as const, receipt: null, note: '' };

  async function open(startUpload = true) {
    let finish: (url: string) => void = () => undefined;
    let fail: (reason: Error) => void = () => undefined;
    const uploadFile = vi.fn(
      () =>
        new Promise<string>((resolve, reject) => {
          finish = resolve;
          fail = reject;
        }),
    );
    const adapter: RecordDataAdapter = {
      ...createStubAdapter(uploadFile),
      getDocTypeMeta: vi.fn(async () => meta),
      getRecord: vi.fn(async () => record),
      submitRecord: vi.fn(),
    };
    const view = (name: string) => (
      <RecordView doctype="Expense Claim" name={name} adapter={adapter} />
    );
    const { container, rerender } = render(view('EXP-1'));
    expect(await screen.findByRole('button', { name: 'Kesinleştir' })).toBeEnabled();
    const choose = async () => {
      await selectAttachmentFile(container, new File(['x'], 'a.pdf', { type: 'application/pdf' }));
      await waitFor(() => expect(uploadFile).toHaveBeenCalledOnce());
    };
    if (startUpload) await choose();
    return {
      adapter,
      choose,
      finish: (url: string) => finish(url),
      fail: () => fail(new Error('x')),
      showRecord: (name: string) => rerender(view(name)),
    };
  }
  const waiting = () => screen.findByRole('button', { name: 'Dosya yükleniyor' });

  it('Submit waits, and Save opens when the file has arrived', async () => {
    const { finish } = await open();
    expect(await waiting()).toBeDisabled();
    await act(async () => finish('/files/a.pdf'));
    expect(await screen.findByRole('button', { name: 'Kaydet' })).toBeEnabled();
  });

  it('Enter in a field does not save during the upload', async () => {
    const { adapter, fail } = await open();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/Not/), 'metin{Enter}');
    expect(await waiting()).toBeDisabled();
    expect(adapter.saveRecord).not.toHaveBeenCalled();
    await act(async () => fail());
    expect(await screen.findByRole('button', { name: 'Kaydet' })).toBeEnabled();
  });

  it('a closed section keeps the upload: the buttons wait and the file reaches the record', async () => {
    const { finish } = await open();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Ekler/ }));
    expect(await waiting()).toBeDisabled();
    // The closed fields are out of sight, out of the Tab order and not read out.
    expect(screen.queryByRole('textbox', { name: /Not/ })).toBeNull();
    expect(screen.getByLabelText(/Not/)).not.toBeVisible();
    await act(async () => finish('/files/a.pdf'));
    expect(await screen.findByRole('button', { name: 'Kaydet' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: /Ekler/ }));
    expect(screen.getByText('/files/a.pdf')).toBeVisible();
  });

  it('another record does not wait for the upload of the previous one', async () => {
    const { finish, showRecord } = await open();
    expect(await waiting()).toBeDisabled();
    showRecord('EXP-2');
    expect(await screen.findByRole('button', { name: 'Kesinleştir' })).toBeEnabled();
    await act(async () => finish('/files/a.pdf'));
    expect(screen.queryByText('/files/a.pdf')).toBeNull();
    expect(screen.getByRole('button', { name: 'Kesinleştir' })).toBeEnabled();
  });

  it('Discard ends a running upload, and its file does not come back', async () => {
    const { finish } = await open();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/Not/), 'metin');
    await user.click(screen.getByRole('button', { name: 'Vazgeç' }));
    expect(await screen.findByRole('button', { name: 'Kesinleştir' })).toBeEnabled();
    await act(async () => finish('/files/a.pdf'));
    expect(screen.queryByText('/files/a.pdf')).toBeNull();
    expect(screen.getByRole('button', { name: 'Kesinleştir' })).toBeEnabled();
  });

  it('the server version ends a running upload, and its file does not come back', async () => {
    const { adapter, finish, choose } = await open(false);
    const user = userEvent.setup();
    vi.mocked(adapter.saveRecord).mockRejectedValue(
      new RecordApiError({ code: 'conflict', message: 'x' }),
    );
    await user.type(screen.getByLabelText(/Not/), 'metin');
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    const load = await screen.findByRole('button', { name: 'Sunucu sürümünü yükle' });
    await choose();
    expect(await waiting()).toBeDisabled();
    await user.click(load);
    expect(await screen.findByRole('button', { name: 'Kesinleştir' })).toBeEnabled();
    await act(async () => finish('/files/a.pdf'));
    expect(screen.queryByText('/files/a.pdf')).toBeNull();
  });
});

describe('AttachField adapter upload (G-69)', () => {
  it('passes the selected file, doctype, and fieldname to adapter.uploadFile', async () => {
    const uploadFile = vi.fn(async () => '/files/yuklenen-makbuz.pdf');
    const onChange = vi.fn();
    const file = new File(['ornek'], 'makbuz.pdf', { type: 'application/pdf' });

    const { container } = render(
      <CatalogField
        field={ATTACH_FIELD}
        value={null}
        doc={{}}
        doctype="Expense Claim"
        meta={META}
        adapter={createStubAdapter(uploadFile)}
        locale="tr"
        onChange={onChange}
      />,
    );

    await selectAttachmentFile(container, file);

    await waitFor(() => {
      expect(uploadFile).toHaveBeenCalledTimes(1);
    });
    expect(uploadFile).toHaveBeenCalledWith({
      file,
      doctype: 'Expense Claim',
      fieldname: 'receipt',
    });
  });

  it('passes the uploaded path to onChange once upload succeeds while showing loading state', async () => {
    let resolveUpload!: (uploadedUrl: string) => void;
    const uploadFile = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveUpload = resolve;
        }),
    );
    const onChange = vi.fn();
    const file = new File(['ornek'], 'makbuz.pdf', { type: 'application/pdf' });

    const { container } = render(
      <CatalogField
        field={ATTACH_FIELD}
        value={null}
        doc={{}}
        doctype="Expense Claim"
        meta={META}
        adapter={createStubAdapter(uploadFile)}
        locale="tr"
        onChange={onChange}
      />,
    );

    await selectAttachmentFile(container, file);

    const uploadButton = screen.getByRole('button', { name: /Dosya seç/ });
    expect(uploadButton).toHaveClass('ant-btn-loading');
    expect(onChange).not.toHaveBeenCalled();

    resolveUpload('/files/yuklenen-makbuz-9f2a.pdf');

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith('receipt', '/files/yuklenen-makbuz-9f2a.pdf');
    });
    expect(uploadButton).not.toHaveClass('ant-btn-loading');
  });

  it('does not call onChange and shows an alert when upload fails', async () => {
    const uploadFile = vi.fn(async () => {
      throw new Error('upload failed');
    });
    const onChange = vi.fn();
    const file = new File(['ornek'], 'makbuz.pdf', { type: 'application/pdf' });

    const { container } = render(
      <CatalogField
        field={ATTACH_FIELD}
        value={null}
        doc={{}}
        doctype="Expense Claim"
        meta={META}
        adapter={createStubAdapter(uploadFile)}
        locale="tr"
        onChange={onChange}
      />,
    );

    await selectAttachmentFile(container, file);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Dosya yüklenemedi. Yeniden deneyin.');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('falls back to /files/<filename> when adapter does not provide uploadFile', async () => {
    const onChange = vi.fn();
    const file = new File(['ornek'], 'makbuz.pdf', { type: 'application/pdf' });

    const { container } = render(
      <CatalogField
        field={ATTACH_FIELD}
        value={null}
        doc={{}}
        doctype="Expense Claim"
        meta={META}
        adapter={createStubAdapter()}
        locale="tr"
        onChange={onChange}
      />,
    );

    await selectAttachmentFile(container, file);

    expect(onChange).toHaveBeenCalledWith('receipt', '/files/makbuz.pdf');
  });

  it('ignores in-flight upload completion after the user clears the field', async () => {
    const user = userEvent.setup();
    let resolveUpload!: (uploadedUrl: string) => void;
    const uploadFile = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveUpload = resolve;
        }),
    );
    const onChange = vi.fn();
    const file = new File(['ornek'], 'yeni-makbuz.pdf', { type: 'application/pdf' });

    const { container } = render(
      <CatalogField
        field={ATTACH_FIELD}
        value="/files/mevcut-makbuz.pdf"
        doc={{ receipt: '/files/mevcut-makbuz.pdf' }}
        doctype="Expense Claim"
        meta={META}
        adapter={createStubAdapter(uploadFile)}
        locale="tr"
        onChange={onChange}
      />,
    );

    await selectAttachmentFile(container, file);
    await waitFor(() => {
      expect(uploadFile).toHaveBeenCalledTimes(1);
    });

    await user.click(screen.getByRole('button', { name: 'Eki kaldır' }));
    expect(onChange).toHaveBeenCalledWith('receipt', null);

    await act(async () => {
      resolveUpload('/files/yuklenen-yeni-makbuz.pdf');
    });

    expect(onChange).not.toHaveBeenCalledWith('receipt', '/files/yuklenen-yeni-makbuz.pdf');
    expect(onChange).toHaveBeenLastCalledWith('receipt', null);
  });

  it('ignores in-flight upload completion after AttachField becomes readOnly', async () => {
    let resolveUpload!: (uploadedUrl: string) => void;
    const upload = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveUpload = resolve;
        }),
    );
    const onChange = vi.fn();
    const file = new File(['ornek'], 'makbuz.pdf', { type: 'application/pdf' });
    const a11y = {
      controlId: 'rv-fld-receipt',
      labelId: 'rv-fld-receipt-label',
      ariaDescribedBy: undefined,
      ariaInvalid: false,
    };

    const { container, rerender } = render(
      <AttachField
        value={null}
        isImage={false}
        readOnly={false}
        locale="tr"
        a11y={a11y}
        upload={upload}
        onChange={onChange}
      />,
    );

    await selectAttachmentFile(container, file);
    await waitFor(() => {
      expect(upload).toHaveBeenCalledTimes(1);
    });

    rerender(
      <AttachField
        value={null}
        isImage={false}
        readOnly={true}
        locale="tr"
        a11y={a11y}
        upload={upload}
        onChange={onChange}
      />,
    );

    await act(async () => {
      resolveUpload('/files/yuklenen-makbuz.pdf');
    });

    expect(onChange).not.toHaveBeenCalled();
  });

  it('shows an alert and keeps the select button enabled when uploadFile throws synchronously', async () => {
    const uploadFile = vi.fn((): Promise<string> => {
      throw new Error('sync failure');
    });
    const onChange = vi.fn();
    const file = new File(['ornek'], 'makbuz.pdf', { type: 'application/pdf' });

    const { container } = render(
      <CatalogField
        field={ATTACH_FIELD}
        value={null}
        doc={{}}
        doctype="Expense Claim"
        meta={META}
        adapter={createStubAdapter(uploadFile)}
        locale="tr"
        onChange={onChange}
      />,
    );

    await selectAttachmentFile(container, file);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Dosya yüklenemedi. Yeniden deneyin.');
    const uploadButton = screen.getByRole('button', { name: /Dosya seç/ });
    expect(uploadButton).not.toBeDisabled();
    expect(uploadButton).not.toHaveClass('ant-btn-loading');
    expect(container.querySelector('input[type="file"]')).not.toBeDisabled();
    expect(onChange).not.toHaveBeenCalled();
  });
});
