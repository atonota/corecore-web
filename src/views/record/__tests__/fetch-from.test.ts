import { describe, expect, it, vi } from 'vitest';

import { RecordApiError } from '../adapter';
import { buildFetchPlan, copiedChanges, fetchedValues, loadFetchedValues } from '../fetchFrom';
import type { DocField, RecordDocument, RecordErrorCode } from '../types';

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

describe('buildFetchPlan', () => {
  it('groups the copy rules under their link field', () => {
    const plan = buildFetchPlan([
      docField('customer', 'Link', { options: 'Customer' }),
      docField('customer_name', 'Data', { fetch_from: 'customer.customer_name' }),
      docField('tax_id', 'Data', { fetch_from: 'customer.tax_id' }),
      docField('party', 'Dynamic Link', { options: 'party_type' }),
      docField('party_name', 'Data', { fetch_from: 'party.title' }),
    ]);

    expect([...plan.entries()]).toEqual([
      [
        'customer',
        [
          { target: 'customer_name', source: 'customer_name' },
          { target: 'tax_id', source: 'tax_id' },
        ],
      ],
      ['party', [{ target: 'party_name', source: 'title' }]],
    ]);
  });

  it('skips a setting that does not name a link field of the same form', () => {
    const plan = buildFetchPlan([
      docField('customer', 'Data'),
      docField('customer_name', 'Data', { fetch_from: 'customer.customer_name' }),
      docField('supplier_name', 'Data', { fetch_from: 'supplier.supplier_name' }),
    ]);

    expect(plan.size).toBe(0);
  });

  it('skips a setting that is not exactly two names joined by a dot', () => {
    const plan = buildFetchPlan([
      docField('customer', 'Link', { options: 'Customer' }),
      docField('no_dot', 'Data', { fetch_from: 'customer' }),
      docField('no_source', 'Data', { fetch_from: 'customer.' }),
      docField('no_link', 'Data', { fetch_from: '.customer_name' }),
      docField('three_parts', 'Data', { fetch_from: 'customer.address.city' }),
      docField('no_setting', 'Data', { fetch_from: null }),
    ]);

    expect(plan.size).toBe(0);
  });

  it('copies into a table field only when the field is read-only', () => {
    const plan = buildFetchPlan([
      docField('customer', 'Link', { options: 'Customer' }),
      docField('open_rows', 'Table', { fetch_from: 'customer.rows' }),
      docField('locked_rows', 'Table', { fetch_from: 'customer.rows', read_only: true }),
    ]);

    expect(plan.get('customer')).toEqual([{ target: 'locked_rows', source: 'rows' }]);
  });
});

describe('fetchedValues', () => {
  const rules = [
    { target: 'customer_name', source: 'customer_name' },
    { target: 'credit_limit', source: 'credit_limit' },
    { target: 'territory', source: 'territory' },
  ];

  it('copies each source value of the linked record, and keeps zero and null', () => {
    const linked = { name: 'CUST-0001', customer_name: 'Acme', credit_limit: 0, territory: null };

    expect(fetchedValues(rules, linked)).toEqual({
      customer_name: 'Acme',
      credit_limit: 0,
      territory: null,
    });
  });

  it('empties a target when the linked record does not carry the source field', () => {
    expect(fetchedValues(rules, { name: 'CUST-0001', customer_name: 'Acme' })).toEqual({
      customer_name: 'Acme',
      credit_limit: '',
      territory: '',
    });
  });

  it('empties every target when the link field is empty', () => {
    const emptied = { customer_name: '', credit_limit: '', territory: '' };

    expect(fetchedValues(rules, undefined)).toEqual(emptied);
    expect(fetchedValues(rules, { customer_name: 'Acme' })).toEqual(emptied);
    expect(fetchedValues(rules, { name: '', customer_name: 'Acme' })).toEqual(emptied);
  });

  it('returns an own entry for a target that has the name of an object internal', () => {
    const internalRules = [{ target: '__proto__', source: 'title' }];

    expect(Object.entries(fetchedValues(internalRules, undefined))).toEqual([['__proto__', '']]);
    expect(Object.entries(fetchedValues(internalRules, { name: 'A', title: 'Acme' }))).toEqual([
      ['__proto__', 'Acme'],
    ]);
  });
});

describe('copiedChanges', () => {
  const fields = [
    docField('order', 'Link', { options: 'Order' }),
    docField('customer', 'Link', { options: 'Customer', fetch_from: 'order.customer' }),
    docField('customer_name', 'Data', { fetch_from: 'customer.customer_name' }),
    docField('party_type', 'Data', { fetch_from: 'customer.party_type' }),
    docField('party', 'Dynamic Link', { options: 'party_type', fetch_from: 'customer.party' }),
    docField('party_name', 'Data', { fetch_from: 'party.title' }),
    docField('note_type', 'Data', { fetch_from: 'party.note_type' }),
    docField('note', 'Dynamic Link', { options: 'note_type' }),
    docField('remark', 'Dynamic Link', { options: 'party_type' }),
  ];
  const plan = buildFetchPlan(fields);
  const formDoc = {
    order: 'SO-1',
    customer: 'CUST-A',
    customer_name: 'Ada',
    party_type: 'Project',
    party: 'PRJ-1',
    party_name: 'Old title',
    note_type: 'Task',
    note: 'TASK-1',
    remark: 'PRJ-9',
  };

  function changesOf(fetched: Record<string, unknown>) {
    const { values, staleLinks } = copiedChanges(fields, plan, formDoc, fetched);
    return { values: { ...values }, staleLinks };
  }

  it('returns only the copied values when they change no link and no document type', () => {
    expect(changesOf({ customer_name: 'Grace' })).toEqual({
      values: { customer_name: 'Grace' },
      staleLinks: [],
    });
  });

  it('names a link field that a copied value changed, and keeps the values of that link', () => {
    expect(changesOf({ customer: 'CUST-B' })).toEqual({
      values: { customer: 'CUST-B' },
      staleLinks: ['customer'],
    });
  });

  it('does not name a link field whose copied value is the same link', () => {
    expect(changesOf({ customer: ' CUST-A ' })).toEqual({
      values: { customer: ' CUST-A ' },
      staleLinks: [],
    });
  });

  it('empties each dynamic link of a changed document type, and what the link copied', () => {
    expect(changesOf({ party_type: 'Supplier' })).toEqual({
      values: {
        party_type: 'Supplier',
        party: null,
        party_name: '',
        note_type: '',
        note: null,
        remark: null,
      },
      staleLinks: ['party'],
    });
  });

  it('keeps the dynamic link when the copied document type is the one it has', () => {
    expect(changesOf({ party_type: 'Project', customer_name: 'Grace' })).toEqual({
      values: { party_type: 'Project', customer_name: 'Grace' },
      staleLinks: [],
    });
  });

  it('lets a copied value win over the emptying of the same field', () => {
    expect(changesOf({ party_type: 'Supplier', party: 'SUP-1' })).toEqual({
      values: { party_type: 'Supplier', party: 'SUP-1', remark: null },
      staleLinks: ['party'],
    });
  });

  it('returns an own entry for a field that has the name of an object internal', () => {
    const { values } = copiedChanges(fields, plan, formDoc, { ['__proto__']: 'x' });
    expect(Object.hasOwn(values, '__proto__')).toBe(true);
    expect(Object.getPrototypeOf(values)).toBeNull();
  });
});

describe('loadFetchedValues', () => {
  const rules = [
    { target: 'customer_name', source: 'customer_name' },
    { target: 'territory', source: 'territory' },
  ];
  const emptied = { customer_name: '', territory: '' };

  function adapterThatReturns(linkedRecord: RecordDocument) {
    return { getRecord: vi.fn().mockResolvedValue(linkedRecord) };
  }

  function adapterThatFails(error: unknown) {
    return { getRecord: vi.fn().mockRejectedValue(error) };
  }

  it('reads the linked record once and copies its values', async () => {
    const adapter = adapterThatReturns({
      name: 'CUST-0001',
      customer_name: 'Acme',
      territory: 'TR',
    });
    const signal = new AbortController().signal;

    const changes = await loadFetchedValues(adapter, {
      doctype: 'Customer',
      name: 'CUST-0001',
      rules,
      signal,
    });

    expect(changes).toEqual({ customer_name: 'Acme', territory: 'TR' });
    expect(adapter.getRecord.mock.calls).toEqual([
      [{ doctype: 'Customer', name: 'CUST-0001', signal }],
    ]);
  });

  it('sends no request for an empty link field and empties the targets', async () => {
    const adapter = adapterThatReturns({ name: 'CUST-0001', customer_name: 'Acme' });

    expect(await loadFetchedValues(adapter, { doctype: 'Customer', name: '', rules })).toEqual(
      emptied,
    );
    expect(await loadFetchedValues(adapter, { doctype: '', name: 'CUST-0001', rules })).toEqual(
      emptied,
    );
    expect(adapter.getRecord).not.toHaveBeenCalled();
  });

  it('sends no request when the link field has no copy rule', async () => {
    const adapter = adapterThatReturns({ name: 'CUST-0001' });

    expect(
      Object.keys(
        await loadFetchedValues(adapter, { doctype: 'Customer', name: 'CUST-0001', rules: [] }),
      ),
    ).toEqual([]);
    expect(adapter.getRecord).not.toHaveBeenCalled();
  });

  it.each<RecordErrorCode>(['unauthorized', 'not_found'])(
    'empties the targets when the linked record cannot be read (%s)',
    async (code) => {
      const adapter = adapterThatFails(new RecordApiError({ code, message: 'refused' }));

      expect(
        await loadFetchedValues(adapter, { doctype: 'Customer', name: 'CUST-0001', rules }),
      ).toEqual(emptied);
    },
  );

  it.each<RecordErrorCode>(['network', 'session_expired', 'server_error'])(
    'throws the error again when the read fails for another reason (%s)',
    async (code) => {
      const failure = new RecordApiError({ code, message: 'failed' });

      await expect(
        loadFetchedValues(adapterThatFails(failure), {
          doctype: 'Customer',
          name: 'CUST-0001',
          rules,
        }),
      ).rejects.toBe(failure);
    },
  );

  it('throws again an error that is not a record error', async () => {
    const aborted = new DOMException('aborted', 'AbortError');

    await expect(
      loadFetchedValues(adapterThatFails(aborted), {
        doctype: 'Customer',
        name: 'CUST-0001',
        rules,
      }),
    ).rejects.toBe(aborted);
  });
});
