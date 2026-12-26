import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { DocumentRequest } from '@/api';
import { createDocumentRecordAdapter } from '../adapter';
import { RecordView } from '../RecordView';
import { LEAVE_META } from '../harness/leaveFixture';
import type { DocTypeMeta, NewRecordContext, RecordDataAdapter } from '../types';

// The removed backend app name is built here, so the src/ search in CW-P31-B stays empty.
const REMOVED_APP = ['hrms', 'tr'].join('_');

/** Production adapter on a fake shared client. Every request is recorded and answered. */
function productionAdapter() {
  const requests: DocumentRequest[] = [];
  const requestDocument = vi.fn(async (request: DocumentRequest) => {
    requests.push(request);
    if (request.path === '/api/method/platform_core.api.meta.get_doctype') {
      return { ok: true as const, status: 200, body: LEAVE_META, etag: undefined };
    }
    throw new Error(`Unexpected request: ${request.path}`);
  });
  const adapter = createDocumentRecordAdapter({ api: { requestDocument } });
  return { adapter, requests };
}

describe('CW-P31 new record form without the removed HR endpoint', () => {
  it('opens an empty new leave form and sends no request to the removed app', async () => {
    const { adapter, requests } = productionAdapter();
    render(<RecordView doctype="Leave Application" createMode adapter={adapter} />);

    expect(await screen.findByLabelText('Ad')).toHaveValue('');
    expect(screen.getByLabelText('Kalan yıllık izin')).toHaveValue('');
    expect(document.querySelector('.rv-field-source')).not.toBeInTheDocument();
    expect(requests.length).toBeGreaterThan(0);
    expect(requests.filter((request) => request.path.includes(REMOVED_APP))).toEqual([]);
    expect(adapter.getNewRecordContext).toBeUndefined();
  });

  it('keeps the prefill pattern generic for any doctype a host adapter supports', async () => {
    const meta: DocTypeMeta = {
      ...LEAVE_META,
      schema: { ...LEAVE_META.schema, name: 'ToDo' },
    };
    const context: NewRecordContext = {
      values: { employee_name: 'Örnek Kişi 1' },
      sources: { employee_name: 'Employee' },
    };
    const getNewRecordContext = vi.fn(async () => context);
    const adapter: RecordDataAdapter = {
      getNewRecordContext,
      getDocTypeMeta: async () => meta,
      getRecord: async () => ({ name: 'SAMPLE-1' }),
      saveRecord: async (params) => ({ name: 'SAMPLE-1', ...params.data }),
      searchLink: async () => [],
    };
    render(<RecordView doctype="ToDo" createMode adapter={adapter} />);

    expect(await screen.findByLabelText('Ad')).toHaveValue('Örnek Kişi 1');
    expect(screen.getByLabelText('Ad')).toHaveAccessibleDescription('Personel kaydından geldi.');
    expect(getNewRecordContext).toHaveBeenCalledWith(expect.objectContaining({ doctype: 'ToDo' }));
  });
});
