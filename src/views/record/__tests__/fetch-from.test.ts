import { describe, expect, it } from 'vitest';

import { buildFetchPlan, fetchedValues } from '../fetchFrom';
import type { DocField } from '../types';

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
