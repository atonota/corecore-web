import { act, render, renderHook } from '@testing-library/react';
import { createElement, useLayoutEffect } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { RecordApiError } from '../adapter';
import type { DocField, RecordDataAdapter, RecordDocument } from '../types';
import { useFetchFrom, type FetchFromControls } from '../useFetchFrom';

function docField(fieldname: string, fieldtype: string, extra: Partial<DocField> = {}): DocField {
  return {
    fieldname,
    fieldtype,
    read_only: false,
    component: null,
    sensitivity: 'standard',
    ...extra,
  };
}

const FIELDS: DocField[] = [
  docField('employee', 'Link', { options: 'Employee' }),
  docField('employee_name', 'Data', { fetch_from: 'employee.full_name' }),
  docField('department', 'Data', { fetch_from: 'employee.department' }),
  docField('company', 'Link', { options: 'Company' }),
  docField('company_city', 'Data', { fetch_from: 'company.city' }),
  docField('party_type', 'Link', { options: 'DocType' }),
  docField('party', 'Dynamic Link', { options: 'party_type' }),
  docField('party_name', 'Data', { fetch_from: 'party.title' }),
  docField('project', 'Link', { options: 'Project' }),
];

interface PendingRead {
  doctype: string;
  name: string;
  signal: AbortSignal | undefined;
  resolve: (linked: RecordDocument) => void;
  reject: (reason: unknown) => void;
}

/** A stand-in adapter. Each read waits until the test answers it. */
function pendingAdapter() {
  const reads: PendingRead[] = [];
  const getRecord: RecordDataAdapter['getRecord'] = (params) =>
    new Promise<RecordDocument>((resolve, reject) => {
      reads.push({
        doctype: params.doctype,
        name: params.name,
        signal: params.signal,
        resolve,
        reject,
      });
    });
  return { reads, adapter: { getRecord: vi.fn(getRecord) } };
}

const readEmptyDoc = () => ({});

type FormDoc = Readonly<Record<string, unknown>>;

/**
 * The hook reads the record of the form when an answer arrives. Here that record is `doc`,
 * with the values of every request on top. `changeDoc` puts other values on top later.
 */
function mountHook(fields: DocField[] = FIELDS, doc: FormDoc = {}) {
  const { reads, adapter } = pendingAdapter();
  const onFetched = vi.fn();
  let formDoc = doc;
  const changeDoc = (changed: FormDoc) => {
    formDoc = { ...formDoc, ...changed };
  };
  const mounted = renderHook(
    (props: { fields: DocField[]; onFetched: typeof onFetched }) => {
      const controls = useFetchFrom({
        adapter,
        fields: props.fields,
        readDoc: () => formDoc,
        onFetched: props.onFetched,
      });
      const requestFetch: FetchFromControls['requestFetch'] = (linkFieldName, requestDoc) => {
        changeDoc(requestDoc);
        controls.requestFetch(linkFieldName, requestDoc);
      };
      return { ...controls, requestFetch };
    },
    { initialProps: { fields, onFetched } },
  );
  return { reads, adapter, onFetched, changeDoc, ...mounted };
}

/** Lets the answered reads reach the hook. */
async function settle() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

function readAt(reads: PendingRead[], index: number): PendingRead {
  const read = reads[index];
  if (!read) {
    throw new Error(`read ${index} was not started`);
  }
  return read;
}

describe('useFetchFrom', () => {
  it('reads the linked record and reports the value of every copy target', async () => {
    const { reads, onFetched, result } = mountHook();

    act(() => result.current.requestFetch('employee', { employee: 'EMP-1' }));
    expect(reads.map((read) => [read.doctype, read.name])).toEqual([['Employee', 'EMP-1']]);
    expect(onFetched).not.toHaveBeenCalled();

    readAt(reads, 0).resolve({ name: 'EMP-1', full_name: 'Ada', department: 'Sales' });
    await settle();
    expect(onFetched.mock.calls).toEqual([
      ['employee', { employee_name: 'Ada', department: 'Sales' }],
    ]);
  });

  it('starts no read for a link field without a copy rule', async () => {
    const { adapter, onFetched, result } = mountHook();

    act(() => result.current.requestFetch('project', { project: 'PRJ-1' }));
    act(() => result.current.requestFetch('employee_name', { employee_name: 'Ada' }));
    act(() => result.current.requestFetch('missing', { missing: 'X' }));
    await settle();
    expect(adapter.getRecord).not.toHaveBeenCalled();
    expect(onFetched).not.toHaveBeenCalled();
  });

  it('empties the copy targets without a read when the link field is empty', async () => {
    const { adapter, onFetched, result } = mountHook();

    for (const emptyLink of ['', '   ', null, undefined]) {
      act(() => result.current.requestFetch('employee', { employee: emptyLink }));
      await settle();
    }
    expect(adapter.getRecord).not.toHaveBeenCalled();
    expect(onFetched.mock.calls).toEqual(
      Array.from({ length: 4 }, () => ['employee', { employee_name: '', department: '' }]),
    );
  });

  it('reads the document type of a dynamic link from the field it points to', async () => {
    const { reads, adapter, onFetched, result } = mountHook();

    act(() => result.current.requestFetch('party', { party_type: 'Customer', party: 'CUST-1' }));
    expect(reads.map((read) => [read.doctype, read.name])).toEqual([['Customer', 'CUST-1']]);
    readAt(reads, 0).resolve({ name: 'CUST-1', title: 'Acme' });
    await settle();
    expect(onFetched.mock.calls).toEqual([['party', { party_name: 'Acme' }]]);

    act(() => result.current.requestFetch('party', { party_type: '', party: 'CUST-1' }));
    await settle();
    expect(adapter.getRecord).toHaveBeenCalledTimes(1);
    expect(onFetched.mock.calls[1]).toEqual(['party', { party_name: '' }]);
  });

  it('stops the older read of the same link field and reports only the newer one', async () => {
    const { reads, onFetched, result } = mountHook();

    act(() => result.current.requestFetch('employee', { employee: 'EMP-1' }));
    act(() => result.current.requestFetch('employee', { employee: 'EMP-2' }));
    expect(readAt(reads, 0).signal?.aborted).toBe(true);
    expect(readAt(reads, 1).signal?.aborted).toBe(false);

    readAt(reads, 1).resolve({ name: 'EMP-2', full_name: 'Bea', department: 'Ops' });
    await settle();
    readAt(reads, 0).resolve({ name: 'EMP-1', full_name: 'Ada', department: 'Sales' });
    await settle();
    expect(onFetched.mock.calls).toEqual([
      ['employee', { employee_name: 'Bea', department: 'Ops' }],
    ]);
  });

  it('ignores the older read when its answer comes first', async () => {
    const { reads, onFetched, result } = mountHook();

    act(() => result.current.requestFetch('employee', { employee: 'EMP-1' }));
    act(() => result.current.requestFetch('employee', { employee: 'EMP-2' }));
    readAt(reads, 0).resolve({ name: 'EMP-1', full_name: 'Ada', department: 'Sales' });
    await settle();
    expect(onFetched).not.toHaveBeenCalled();

    readAt(reads, 1).resolve({ name: 'EMP-2', full_name: 'Bea', department: 'Ops' });
    await settle();
    expect(onFetched.mock.calls).toEqual([
      ['employee', { employee_name: 'Bea', department: 'Ops' }],
    ]);
  });

  it('keeps the reads of different link fields apart', async () => {
    const { reads, onFetched, result } = mountHook();

    act(() => result.current.requestFetch('employee', { employee: 'EMP-1' }));
    act(() => result.current.requestFetch('company', { company: 'COMP-1' }));
    expect(reads.map((read) => read.signal?.aborted)).toEqual([false, false]);

    readAt(reads, 1).resolve({ name: 'COMP-1', city: 'Izmir' });
    readAt(reads, 0).resolve({ name: 'EMP-1', full_name: 'Ada', department: 'Sales' });
    await settle();
    expect(onFetched.mock.calls).toEqual([
      ['company', { company_city: 'Izmir' }],
      ['employee', { employee_name: 'Ada', department: 'Sales' }],
    ]);
  });

  it('reports nothing after the reads are cancelled', async () => {
    const { reads, onFetched, result } = mountHook();

    act(() => result.current.requestFetch('employee', { employee: 'EMP-1' }));
    act(() => result.current.requestFetch('company', { company: 'COMP-1' }));
    act(() => result.current.cancelFetches());
    expect(reads.map((read) => read.signal?.aborted)).toEqual([true, true]);

    readAt(reads, 0).resolve({ name: 'EMP-1', full_name: 'Ada', department: 'Sales' });
    readAt(reads, 1).resolve({ name: 'COMP-1', city: 'Izmir' });
    await settle();
    expect(onFetched).not.toHaveBeenCalled();
  });

  it('reads again after a cancel', async () => {
    const { reads, onFetched, result } = mountHook();

    act(() => result.current.requestFetch('employee', { employee: 'EMP-1' }));
    act(() => result.current.cancelFetches());
    act(() => result.current.requestFetch('employee', { employee: 'EMP-2' }));
    readAt(reads, 1).resolve({ name: 'EMP-2', full_name: 'Bea', department: 'Ops' });
    await settle();
    expect(onFetched.mock.calls).toEqual([
      ['employee', { employee_name: 'Bea', department: 'Ops' }],
    ]);
  });

  it('stops the running reads when the form goes away', async () => {
    const { reads, onFetched, result, unmount } = mountHook();

    act(() => result.current.requestFetch('employee', { employee: 'EMP-1' }));
    unmount();
    expect(readAt(reads, 0).signal?.aborted).toBe(true);

    readAt(reads, 0).resolve({ name: 'EMP-1', full_name: 'Ada', department: 'Sales' });
    await settle();
    expect(onFetched).not.toHaveBeenCalled();
  });

  it('keeps the values of the form when a read fails, and reads again later', async () => {
    const { reads, onFetched, result } = mountHook();

    act(() => result.current.requestFetch('employee', { employee: 'EMP-1' }));
    readAt(reads, 0).reject(new RecordApiError({ code: 'network', status: 0, message: 'offline' }));
    await settle();
    expect(onFetched).not.toHaveBeenCalled();

    act(() => result.current.requestFetch('employee', { employee: 'EMP-1' }));
    readAt(reads, 1).resolve({ name: 'EMP-1', full_name: 'Ada', department: 'Sales' });
    await settle();
    expect(onFetched.mock.calls).toEqual([
      ['employee', { employee_name: 'Ada', department: 'Sales' }],
    ]);
  });

  it('does not let a failed older read end the newer read', async () => {
    const { reads, onFetched, result } = mountHook();

    act(() => result.current.requestFetch('employee', { employee: 'EMP-1' }));
    act(() => result.current.requestFetch('employee', { employee: 'EMP-2' }));
    readAt(reads, 0).reject(new DOMException('stopped', 'AbortError'));
    await settle();
    act(() => result.current.cancelFetches());
    expect(readAt(reads, 1).signal?.aborted).toBe(true);
    expect(onFetched).not.toHaveBeenCalled();
  });

  it('empties the copy targets when the user may not read the linked record', async () => {
    const { reads, onFetched, result } = mountHook();

    act(() => result.current.requestFetch('employee', { employee: 'EMP-9' }));
    readAt(reads, 0).reject(
      new RecordApiError({ code: 'unauthorized', status: 403, message: 'denied' }),
    );
    await settle();
    expect(onFetched.mock.calls).toEqual([['employee', { employee_name: '', department: '' }]]);
  });

  it('calls the listener of the latest render', async () => {
    const { reads, onFetched, result, rerender } = mountHook();
    const laterListener = vi.fn();

    act(() => result.current.requestFetch('employee', { employee: 'EMP-1' }));
    rerender({ fields: FIELDS, onFetched: laterListener });
    readAt(reads, 0).resolve({ name: 'EMP-1', full_name: 'Ada', department: 'Sales' });
    await settle();
    expect(onFetched).not.toHaveBeenCalled();
    expect(laterListener.mock.calls).toEqual([
      ['employee', { employee_name: 'Ada', department: 'Sales' }],
    ]);
  });

  it('follows the copy rules of the latest fields', async () => {
    const { reads, onFetched, result, rerender } = mountHook();
    const laterFields = [
      docField('employee', 'Link', { options: 'Employee' }),
      docField('grade', 'Data', { fetch_from: 'employee.grade' }),
    ];

    rerender({ fields: laterFields, onFetched });
    act(() => result.current.requestFetch('company', { company: 'COMP-1' }));
    act(() => result.current.requestFetch('employee', { employee: 'EMP-1' }));
    expect(reads.map((read) => read.doctype)).toEqual(['Employee']);
    readAt(reads, 0).resolve({ name: 'EMP-1', grade: 'A' });
    await settle();
    expect(onFetched.mock.calls).toEqual([['employee', { grade: 'A' }]]);
  });

  it('drops a read that started before the fields changed', async () => {
    const { reads, onFetched, result, rerender } = mountHook();
    const laterFields = [docField('employee', 'Link', { options: 'Employee' })];

    act(() => result.current.requestFetch('employee', { employee: 'EMP-1' }));
    rerender({ fields: laterFields, onFetched });
    expect(readAt(reads, 0).signal?.aborted).toBe(true);

    readAt(reads, 0).resolve({ name: 'EMP-1', full_name: 'Ada', department: 'Sales' });
    await settle();
    expect(onFetched).not.toHaveBeenCalled();
  });

  it('reads again when the fields change during a read, for example their language', async () => {
    const { reads, onFetched, result, rerender } = mountHook();

    act(() => result.current.requestFetch('employee', { employee: 'EMP-1' }));
    rerender({ fields: FIELDS.map((field) => ({ ...field, label: 'Other words' })), onFetched });
    expect(readAt(reads, 0).signal?.aborted).toBe(true);
    expect(readAt(reads, 1)).toMatchObject({ doctype: 'Employee', name: 'EMP-1' });

    readAt(reads, 1).resolve({ name: 'EMP-1', full_name: 'Ada', department: 'Sales' });
    await settle();
    expect(onFetched.mock.calls).toEqual([
      ['employee', { employee_name: 'Ada', department: 'Sales' }],
    ]);
    expect(reads).toHaveLength(2);
  });

  it('drops a read that started under another adapter', async () => {
    const earlier = pendingAdapter();
    const later = pendingAdapter();
    const onFetched = vi.fn();
    // The form still points to the record of the first read when that read answers. So only
    // the change of the adapter keeps the answer out.
    let employee = 'EMP-1';
    const { result, rerender } = renderHook(
      (props: { adapter: typeof earlier.adapter }) =>
        useFetchFrom({
          adapter: props.adapter,
          fields: FIELDS,
          readDoc: () => ({ employee }),
          onFetched,
        }),
      { initialProps: { adapter: earlier.adapter } },
    );

    act(() => result.current.requestFetch('employee', { employee: 'EMP-1' }));
    rerender({ adapter: later.adapter });
    expect(readAt(earlier.reads, 0).signal?.aborted).toBe(true);

    readAt(earlier.reads, 0).resolve({ name: 'EMP-1', full_name: 'Ada', department: 'Sales' });
    await settle();
    expect(onFetched).not.toHaveBeenCalled();

    employee = 'EMP-2';
    act(() => result.current.requestFetch('employee', { employee: 'EMP-2' }));
    readAt(later.reads, 0).resolve({ name: 'EMP-2', full_name: 'Grace', department: 'Ops' });
    await settle();
    expect(onFetched.mock.calls).toEqual([
      ['employee', { employee_name: 'Grace', department: 'Ops' }],
    ]);
    expect(earlier.adapter.getRecord).toHaveBeenCalledTimes(1);
  });

  const ORDER_FIELDS: DocField[] = [
    docField('order', 'Link', { options: 'Order' }),
    docField('customer', 'Link', { options: 'Customer', fetch_from: 'order.customer' }),
    docField('customer_name', 'Data', { fetch_from: 'customer.customer_name' }),
  ];

  it('stops the running read of a link field that a copied value changed', async () => {
    const formDoc = { order: 'SO-1', customer: 'CUST-A' };
    const { reads, adapter, onFetched, result } = mountHook(ORDER_FIELDS, formDoc);

    act(() => result.current.requestFetch('customer', formDoc));
    act(() => result.current.requestFetch('order', formDoc));
    readAt(reads, 1).resolve({ name: 'SO-1', customer: 'CUST-B' });
    await settle();
    expect(readAt(reads, 0).signal?.aborted).toBe(true);

    readAt(reads, 0).resolve({ name: 'CUST-A', customer_name: 'Ada' });
    await settle();
    expect(onFetched.mock.calls).toEqual([['order', { customer: 'CUST-B' }]]);
    // The copied link starts no read of its own.
    expect(adapter.getRecord).toHaveBeenCalledTimes(2);
  });

  it('keeps the running read of a link field that a copied value left as it was', async () => {
    const formDoc = { order: 'SO-1', customer: 'CUST-A' };
    const { reads, onFetched, result } = mountHook(ORDER_FIELDS, formDoc);

    act(() => result.current.requestFetch('customer', formDoc));
    act(() => result.current.requestFetch('order', formDoc));
    readAt(reads, 1).resolve({ name: 'SO-1', customer: 'CUST-A' });
    await settle();
    expect(readAt(reads, 0).signal?.aborted).toBe(false);

    readAt(reads, 0).resolve({ name: 'CUST-A', customer_name: 'Ada' });
    await settle();
    expect(onFetched.mock.calls).toEqual([
      ['order', { customer: 'CUST-A' }],
      ['customer', { customer_name: 'Ada' }],
    ]);
  });

  it('reports a dynamic link as emptied when a copied value changes its document type', async () => {
    const typeFields: DocField[] = [
      docField('employee', 'Link', { options: 'Employee' }),
      docField('party_type', 'Data', { fetch_from: 'employee.party_type' }),
      docField('party', 'Dynamic Link', { options: 'party_type' }),
      docField('party_name', 'Data', { fetch_from: 'party.title' }),
    ];
    const formDoc = { employee: 'EMP-1', party_type: 'Customer', party: 'C-1', party_name: 'Old' };
    const { reads, onFetched, result } = mountHook(typeFields, formDoc);

    act(() => result.current.requestFetch('party', formDoc));
    act(() => result.current.requestFetch('employee', formDoc));
    readAt(reads, 1).resolve({ name: 'EMP-1', party_type: 'Supplier' });
    await settle();

    expect(readAt(reads, 0).signal?.aborted).toBe(true);
    expect(onFetched.mock.calls).toEqual([
      ['employee', { party_type: 'Supplier', party: null, party_name: '' }],
    ]);
  });

  it('stops the read of a dynamic link when a copied document type comes with the same name', async () => {
    const partyFields: DocField[] = [
      docField('order', 'Link', { options: 'Order' }),
      docField('party_type', 'Data', { fetch_from: 'order.party_type' }),
      docField('party', 'Dynamic Link', {
        options: 'party_type',
        read_only: true,
        fetch_from: 'order.party',
      }),
      docField('party_name', 'Data', { fetch_from: 'party.title' }),
    ];
    const formDoc = { order: 'SO-1', party_type: 'Customer', party: 'X', party_name: 'Old' };
    const { reads, adapter, onFetched, result, changeDoc } = mountHook(partyFields, formDoc);

    act(() => result.current.requestFetch('party', formDoc));
    act(() => result.current.requestFetch('order', formDoc));
    readAt(reads, 1).resolve({ name: 'SO-1', party_type: 'Supplier', party: 'X' });
    await settle();
    expect(readAt(reads, 0).signal?.aborted).toBe(true);
    changeDoc({ party_type: 'Supplier', party: 'X' });

    // The next order brings the first document type back, with the same name.
    act(() => result.current.requestFetch('order', { order: 'SO-2' }));
    readAt(reads, 2).resolve({ name: 'SO-2', party_type: 'Customer', party: 'X' });
    await settle();
    changeDoc({ party_type: 'Customer', party: 'X' });

    readAt(reads, 0).resolve({ name: 'X', title: 'Title of the first read' });
    await settle();
    expect(onFetched.mock.calls).toEqual([
      ['order', { party_type: 'Supplier', party: 'X' }],
      ['order', { party_type: 'Customer', party: 'X' }],
    ]);
    expect(adapter.getRecord).toHaveBeenCalledTimes(3);
  });

  it('drops the answer when the link field points to another record by then', async () => {
    const changedDocs: FormDoc[] = [{ party_type: 'Supplier' }, { party: 'C-2' }, { party: '' }];
    for (const changed of changedDocs) {
      const { reads, onFetched, result, changeDoc } = mountHook();

      act(() => result.current.requestFetch('party', { party_type: 'Customer', party: 'C-1' }));
      changeDoc(changed);
      readAt(reads, 0).resolve({ name: 'C-1', title: 'Acme' });
      await settle();
      expect(onFetched).not.toHaveBeenCalled();

      // The next read of the same link field is reported again.
      act(() => result.current.requestFetch('party', { party_type: 'Customer', party: 'C-1' }));
      readAt(reads, 1).resolve({ name: 'C-1', title: 'Acme' });
      await settle();
      expect(onFetched.mock.calls).toEqual([['party', { party_name: 'Acme' }]]);
    }
  });

  it('reports the answer when the link field still points to the record that was read', async () => {
    const { reads, onFetched, result, changeDoc } = mountHook();

    act(() => result.current.requestFetch('party', { party_type: 'Customer', party: 'C-1' }));
    changeDoc({ party_type: ' Customer ', party: 'C-1 ', project: 'PRJ-2', party_name: 'Old' });
    readAt(reads, 0).resolve({ name: 'C-1', title: 'Acme' });
    await settle();

    expect(onFetched.mock.calls).toEqual([['party', { party_name: 'Acme' }]]);
  });

  it('leaves the link field that answered alone when its copies lead back to it', async () => {
    const backFields = [
      docField('kind', 'Data', { fetch_from: 'origin.kind' }),
      docField('holder', 'Dynamic Link', { options: 'kind' }),
      docField('origin', 'Link', { options: 'Origin', fetch_from: 'holder.origin' }),
      docField('origin_title', 'Data', { fetch_from: 'origin.title' }),
    ];
    const formDoc = { kind: 'Project', holder: 'PRJ-1', origin: 'ORG-1', origin_title: 'Old' };
    const { reads, onFetched, result } = mountHook(backFields, formDoc);

    act(() => result.current.requestFetch('origin', formDoc));
    readAt(reads, 0).resolve({ name: 'ORG-1', kind: 'Task', title: 'Title of ORG-1' });
    await settle();

    expect(onFetched.mock.calls).toEqual([
      ['origin', { kind: 'Task', origin_title: 'Title of ORG-1', holder: null }],
    ]);
  });

  it('stops the running reads inside the commit that removes the form', () => {
    const { reads, adapter } = pendingAdapter();
    const stoppedInCommit: (boolean | undefined)[] = [];
    const probe: { requestFetch?: FetchFromControls['requestFetch'] } = {};

    function Probe() {
      const controls = useFetchFrom({
        adapter,
        fields: FIELDS,
        readDoc: readEmptyDoc,
        onFetched: vi.fn(),
      });
      probe.requestFetch = controls.requestFetch;
      // The cleanup of this effect runs in the same commit, after the cleanup of the hook.
      useLayoutEffect(
        () => () => {
          stoppedInCommit.push(readAt(reads, 0).signal?.aborted);
        },
        [],
      );
      return null;
    }

    const { unmount } = render(createElement(Probe));
    act(() => probe.requestFetch?.('employee', { employee: 'EMP-1' }));
    unmount();

    expect(stoppedInCommit).toEqual([true]);
  });
});
