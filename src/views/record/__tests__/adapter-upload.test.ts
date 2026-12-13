import { describe, expect, it, vi } from 'vitest';

import { type ApiClient, ApiError } from '@/api';

import { createDocumentRecordAdapter, type RecordApiError } from '../adapter';

type UploadApi = Pick<ApiClient, 'requestDocument' | 'uploadFile'>;

function createApi(uploadFile: UploadApi['uploadFile']): UploadApi {
  return {
    requestDocument: vi.fn<UploadApi['requestDocument']>(),
    uploadFile,
  };
}

const params = {
  file: new File(['contract'], 'contract.pdf', { type: 'application/pdf' }),
  doctype: 'Employee',
  fieldname: 'contract_file',
};

describe('record adapter file upload', () => {
  it('uploads the file without binding it to a record and returns its address', async () => {
    const uploadFile = vi.fn<UploadApi['uploadFile']>().mockResolvedValue({
      name: 'FILE-0001',
      file_url: '/private/files/contract.pdf',
    });
    const adapter = createDocumentRecordAdapter({ api: createApi(uploadFile) });

    await expect(adapter.uploadFile?.(params)).resolves.toBe('/private/files/contract.pdf');
    expect(uploadFile).toHaveBeenCalledTimes(1);
    expect(uploadFile).toHaveBeenCalledWith({ file: params.file });
  });

  it('offers no upload when the API client has none', () => {
    const adapter = createDocumentRecordAdapter({
      api: { requestDocument: vi.fn<UploadApi['requestDocument']>() },
    });

    expect(adapter.uploadFile).toBeUndefined();
  });

  it('turns an API error into a record error with a plain message', async () => {
    const uploadFile = vi
      .fn<UploadApi['uploadFile']>()
      .mockRejectedValue(new ApiError({ kind: 'forbidden', status: 403 }));
    const adapter = createDocumentRecordAdapter({ api: createApi(uploadFile), locale: 'en' });

    await expect(adapter.uploadFile?.(params)).rejects.toMatchObject({
      name: 'RecordApiError',
      code: 'unauthorized',
      status: 403,
    } satisfies Partial<RecordApiError>);
  });

  it('passes an unknown error through unchanged', async () => {
    const failure = new TypeError('unexpected');
    const uploadFile = vi.fn<UploadApi['uploadFile']>().mockRejectedValue(failure);
    const adapter = createDocumentRecordAdapter({ api: createApi(uploadFile) });

    await expect(adapter.uploadFile?.(params)).rejects.toBe(failure);
  });
});
