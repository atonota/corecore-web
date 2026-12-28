import { describe, expect, it, vi } from 'vitest';

import { RecordApiError } from '../adapter';
import {
  buildFetchPlan,
  copiedChanges,
  draftWithoutStaleCopies,
  fetchedValues,
  linkedRecordKey,
  loadFetchedValues,
} from '../fetchFrom';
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

  it('returns nothing when no value was copied', () => {
    expect(changesOf({})).toEqual({ values: {}, staleLinks: [] });
  });

  it('empties each dynamic link when the copied document type is empty', () => {
    expect(changesOf({ party_type: null })).toEqual({
      values: {
        party_type: null,
        party: null,
        party_name: '',
        note_type: '',
        note: null,
        remark: null,
      },
      staleLinks: ['party'],
    });
  });

  it('empties what a dynamic link copied when the copied name of that link is empty', () => {
    expect(changesOf({ party_type: 'Supplier', party: '' })).toEqual({
      values: {
        party_type: 'Supplier',
        party: '',
        party_name: '',
        note_type: '',
        note: null,
        remark: null,
      },
      staleLinks: ['party'],
    });
  });

  it('empties what a link field copied when the copied value of that link is empty', () => {
    expect(changesOf({ customer: '' })).toEqual({
      values: {
        customer: '',
        customer_name: '',
        party_type: '',
        party: null,
        party_name: '',
        note_type: '',
        note: null,
        remark: null,
      },
      staleLinks: ['customer', 'party'],
    });
  });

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

  it('empties a dynamic link whose settings name the type field with spaces around it', () => {
    const paddedFields = fields.map((field) =>
      field.fieldname === 'party' ? { ...field, options: ' party_type ' } : field,
    );
    const { values } = copiedChanges(paddedFields, buildFetchPlan(paddedFields), formDoc, {
      party_type: 'Supplier',
    });

    expect({ ...values }).toEqual(changesOf({ party_type: 'Supplier' }).values);
  });

  it('keeps a filled field that is copied only when it is empty', () => {
    const guardedFields = fields.map((field) =>
      ['customer_name', 'party_name'].includes(field.fieldname)
        ? { ...field, fetch_if_empty: true }
        : field,
    );
    const guardedPlan = buildFetchPlan(guardedFields);
    const copied = { customer_name: 'Grace', party_type: 'Supplier' };

    const filled = copiedChanges(guardedFields, guardedPlan, formDoc, copied);
    expect({ ...filled.values }).toEqual({
      party_type: 'Supplier',
      party: null,
      note_type: '',
      note: null,
      remark: null,
    });

    const empty = copiedChanges(
      guardedFields,
      guardedPlan,
      { ...formDoc, customer_name: '' },
      copied,
    );
    expect(empty.values['customer_name']).toBe('Grace');
  });

  it('empties its own guarded copy when a copied value changes the link to another record', () => {
    const guardedFields = fields.map((field) =>
      field.fieldname === 'customer_name' ? { ...field, fetch_if_empty: true } : field,
    );
    const guardedPlan = buildFetchPlan(guardedFields);
    const changesWith = (isOwnCopy: (fieldName: string) => boolean) => ({
      ...copiedChanges(guardedFields, guardedPlan, formDoc, { customer: 'CUST-B' }, '', isOwnCopy)
        .values,
    });

    expect(changesWith((name) => name === 'customer_name')).toEqual({
      customer: 'CUST-B',
      customer_name: '',
    });
    expect(changesWith(() => false)).toEqual({ customer: 'CUST-B' });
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

  it('names a dynamic link whose copied document type is another one and whose name stays', () => {
    expect(changesOf({ party_type: 'Supplier', party: 'PRJ-1' })).toEqual({
      values: { party_type: 'Supplier', party: 'PRJ-1', remark: null },
      staleLinks: ['party'],
    });
  });

  describe('with two dynamic links of one document type, where one copies into the other', () => {
    const copySource = docField('copy_source', 'Dynamic Link', { options: 'kind' });
    const copyTarget = docField('copy_target', 'Dynamic Link', {
      options: 'kind',
      read_only: true,
      fetch_from: 'copy_source.related',
    });
    const otherFields = [
      docField('source', 'Link', { options: 'Source' }),
      docField('kind', 'Data', { fetch_from: 'source.kind' }),
      docField('target_title', 'Data', { fetch_from: 'copy_target.title' }),
    ];
    const overlapDoc = {
      kind: 'Project',
      copy_source: 'PRJ-1',
      copy_target: 'PRJ-2',
      target_title: 'Old title',
    };

    it.each([
      ['the copying link comes first', [copySource, copyTarget]],
      ['the copying link comes last', [copyTarget, copySource]],
    ])('empties what the second link copied when %s', (_order, dynamicLinks) => {
      const overlapFields = [...otherFields, ...dynamicLinks];
      const { values, staleLinks } = copiedChanges(
        overlapFields,
        buildFetchPlan(overlapFields),
        overlapDoc,
        { kind: 'Task' },
      );
      expect({ ...values }).toEqual({
        kind: 'Task',
        copy_source: null,
        copy_target: null,
        target_title: '',
      });
      expect([...staleLinks].sort()).toEqual(['copy_source', 'copy_target']);
    });
  });

  const ruleFields = [
    docField('kind', 'Data'),
    docField('owner_record', 'Dynamic Link', { options: 'kind' }),
    docField('city', 'Link', { options: 'City', fetch_from: 'owner_record.city' }),
    docField('city_name', 'Data', { fetch_from: 'city.title' }),
    docField('first_street', 'Link', { options: 'Street', fetch_from: 'city.first_street' }),
    docField('street_name', 'Data', { fetch_from: 'first_street.title' }),
  ];
  const ruleDoc = {
    kind: 'Project',
    owner_record: 'PRJ-1',
    city: 'Ankara',
    city_name: 'Ankara',
    first_street: 'ST-1',
    street_name: 'Old street',
  };

  it('empties what a link field copied when a copy rule empties that link field', () => {
    const { values, staleLinks } = copiedChanges(ruleFields, buildFetchPlan(ruleFields), ruleDoc, {
      kind: 'Task',
    });
    expect({ ...values }).toEqual({
      kind: 'Task',
      owner_record: null,
      city: '',
      city_name: '',
      first_street: '',
      street_name: '',
    });
    expect(staleLinks).toEqual(['owner_record', 'city', 'first_street']);
  });

  it('keeps a copied link field and what it copied when a copy rule would empty that field', () => {
    const { values, staleLinks } = copiedChanges(ruleFields, buildFetchPlan(ruleFields), ruleDoc, {
      kind: 'Task',
      city: 'Izmir',
    });
    expect({ ...values }).toEqual({ kind: 'Task', owner_record: null, city: 'Izmir' });
    expect([...staleLinks].sort()).toEqual(['city', 'owner_record']);
  });

  it('ends when the copy rules of emptied link fields lead back to their start', () => {
    const loopFields = [
      docField('kind', 'Data'),
      docField('loop_first', 'Dynamic Link', {
        options: 'kind',
        read_only: true,
        fetch_from: 'loop_second.other',
      }),
      docField('loop_second', 'Link', { options: 'Side', fetch_from: 'loop_first.other' }),
    ];
    const { values } = copiedChanges(
      loopFields,
      buildFetchPlan(loopFields),
      { kind: 'Project', loop_first: 'SIDE-1', loop_second: 'SIDE-2' },
      { kind: 'Task' },
    );
    expect({ ...values }).toEqual({ kind: 'Task', loop_first: null, loop_second: '' });
  });

  it('leaves the link field that answered alone when copy rules lead back to it', () => {
    const backFields = [
      docField('kind', 'Data', { fetch_from: 'origin.kind' }),
      docField('holder', 'Dynamic Link', { options: 'kind' }),
      docField('origin', 'Link', { options: 'Origin', fetch_from: 'holder.origin' }),
      docField('origin_title', 'Data', { fetch_from: 'origin.title' }),
    ];
    const backDoc = { kind: 'Project', holder: 'PRJ-1', origin: 'ORG-1', origin_title: 'Old' };
    const answer = { kind: 'Task', origin_title: 'Title of ORG-1' };
    const backPlan = buildFetchPlan(backFields);

    const answered = copiedChanges(backFields, backPlan, backDoc, answer, 'origin');
    expect({ ...answered.values }).toEqual({ ...answer, holder: null });
    expect(answered.staleLinks).toEqual(['holder']);

    // Without the name of the link field that answered, the same rules empty that field.
    const unnamed = copiedChanges(backFields, backPlan, backDoc, answer);
    expect({ ...unnamed.values }).toEqual({ ...answer, holder: null, origin: '' });
  });

  it('ends when an emptied copy leads into dynamic links that name each other', () => {
    const ringFields = [
      docField('lead', 'Link', { options: 'Lead' }),
      docField('client', 'Link', { options: 'Client', fetch_from: 'lead.client' }),
      docField('ring_a', 'Dynamic Link', {
        options: 'ring_b',
        read_only: true,
        fetch_from: 'client.ring',
      }),
      docField('ring_b', 'Dynamic Link', { options: 'ring_a' }),
    ];
    const { values } = copiedChanges(
      ringFields,
      buildFetchPlan(ringFields),
      { lead: 'LEAD-1', client: 'CL-1', ring_a: 'A', ring_b: 'B' },
      { client: '' },
    );
    expect({ ...values }).toEqual({ client: '', ring_a: null, ring_b: null });
  });

  describe('with a dynamic link that names the document type of another dynamic link', () => {
    const chainFields = [
      docField('source', 'Link', { options: 'Source' }),
      docField('kind', 'Data', { fetch_from: 'source.kind' }),
      docField('target_type', 'Dynamic Link', {
        options: 'kind',
        read_only: true,
        fetch_from: 'source.target_type',
      }),
      docField('target_record', 'Dynamic Link', { options: 'target_type' }),
      docField('record_title', 'Data', { fetch_from: 'target_record.title' }),
      docField('side_record', 'Dynamic Link', { options: 'kind' }),
      docField('side_note', 'Dynamic Link', { options: 'side_record' }),
    ];
    const chainPlan = buildFetchPlan(chainFields);
    const chainDoc = {
      kind: 'DocType',
      target_type: 'Project',
      target_record: 'PRJ-1',
      record_title: 'Old title',
    };

    function chainChangesOf(fetched: Record<string, unknown>) {
      const { values, staleLinks } = copiedChanges(chainFields, chainPlan, chainDoc, fetched);
      return { values: { ...values }, staleLinks };
    }

    it('keeps what depends on a field whose copied value is the value it has', () => {
      expect(chainChangesOf({ kind: 'Other', target_type: 'Project' })).toEqual({
        values: { kind: 'Other', target_type: 'Project', side_record: null, side_note: null },
        staleLinks: [],
      });
    });

    it('empties what depends on a field whose copied value is another value', () => {
      expect(chainChangesOf({ kind: 'Other', target_type: 'Task' })).toEqual({
        values: {
          kind: 'Other',
          target_type: 'Task',
          target_record: null,
          record_title: '',
          side_record: null,
          side_note: null,
        },
        staleLinks: ['target_record'],
      });
    });

    it('empties the whole chain when no value is copied into it', () => {
      expect(chainChangesOf({ kind: 'Other' })).toEqual({
        values: {
          kind: 'Other',
          target_type: null,
          target_record: null,
          record_title: '',
          side_record: null,
          side_note: null,
        },
        staleLinks: ['target_record'],
      });
    });

    it('ends when dynamic links name each other', () => {
      const loopFields = [
        docField('loop_a', 'Dynamic Link', { options: 'loop_b', read_only: true }),
        docField('loop_b', 'Dynamic Link', { options: 'loop_a' }),
      ];
      const { values } = copiedChanges(loopFields, buildFetchPlan(loopFields), {}, { loop_a: 'X' });
      expect({ ...values }).toEqual({ loop_a: 'X', loop_b: null });
    });
  });

  it('returns an own entry for a field that has the name of an object internal', () => {
    const { values } = copiedChanges(fields, plan, formDoc, { ['__proto__']: 'x' });
    expect(Object.hasOwn(values, '__proto__')).toBe(true);
    expect(Object.getPrototypeOf(values)).toBeNull();
  });
});

describe('draftWithoutStaleCopies', () => {
  const fields = [
    docField('party_type', 'Data'),
    docField('party', 'Dynamic Link', { options: 'party_type' }),
    docField('party_name', 'Data', { fetch_from: 'party.title' }),
    docField('city', 'Link', { options: 'City', fetch_from: 'party.city' }),
    docField('city_name', 'Data', { fetch_from: 'city.title' }),
    docField('remark', 'Data'),
  ];
  const partyField = fields[1];
  const cityField = fields[3];
  if (!partyField || !cityField) {
    throw new Error('the link fields of the test are missing');
  }
  const draft = { party: 'X', party_name: 'Title of X', city: 'Izmir', city_name: 'Izmir' };
  const olderRecord = { party_type: 'Customer', party: 'OLD', remark: 'r' };
  const copiedDoc = { ...olderRecord, ...draft };
  const sources = new Map([
    ['party_name', { linkFieldName: 'party', record: linkedRecordKey(partyField, copiedDoc) }],
    ['city', { linkFieldName: 'party', record: linkedRecordKey(partyField, copiedDoc) }],
    ['city_name', { linkFieldName: 'city', record: linkedRecordKey(cityField, copiedDoc) }],
  ]);

  it('keeps every copied value when the newer record leaves the link fields as they were', () => {
    const newer = { ...olderRecord, remark: 'another remark' };
    expect(draftWithoutStaleCopies(fields, sources, newer, draft)).toEqual({ draft, removed: [] });
  });

  it('removes what a dynamic link copied when the newer record has another document type', () => {
    const newer = { ...olderRecord, party_type: 'Supplier', city: 'Ankara' };
    expect(draftWithoutStaleCopies(fields, sources, newer, draft)).toEqual({
      draft: { party: 'X' },
      removed: ['party_name', 'city', 'city_name'],
    });
  });

  it('keeps a value of the draft that has no copy source', () => {
    const written = { ...draft, party_name: 'Written by the user' };
    const copied = new Map([...sources].filter(([target]) => target !== 'party_name'));
    const newer = { ...olderRecord, party_type: 'Supplier', city: 'Ankara' };
    expect(draftWithoutStaleCopies(fields, copied, newer, written).draft).toEqual({
      party: 'X',
      party_name: 'Written by the user',
    });
  });

  it('passes over a copy source whose value is no longer in the draft', () => {
    const newer = { ...olderRecord, party_type: 'Supplier' };
    expect(draftWithoutStaleCopies(fields, sources, newer, { party: 'X' })).toEqual({
      draft: { party: 'X' },
      removed: [],
    });
  });

  it('keeps a draft value that has the name of an object internal', () => {
    const { draft: kept } = draftWithoutStaleCopies(fields, sources, olderRecord, {
      ['__proto__']: 'x',
    });
    expect(Object.hasOwn(kept, '__proto__')).toBe(true);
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
