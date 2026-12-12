import { describe, expect, it } from 'vitest';
import { fetchDestinations } from '../conditions';
import type { DocField } from '../types';

const common = { read_only: false, sensitivity: 'standard', component: 'input' } as const;
const link: DocField = {
  ...common,
  fieldname: 'project',
  label: 'Proje',
  fieldtype: 'Link',
  options: 'Project',
};

function destination(fieldtype: string): DocField {
  return {
    ...common,
    fieldname: 'value',
    label: 'Değer',
    fieldtype,
    options: fieldtype.startsWith('Table') ? 'Line' : undefined,
    fetch_from: 'project.value',
    fetch_if_empty: true,
  };
}

function names(field: DocField, value: unknown) {
  return fetchDestinations([link, field], link, { value }, undefined).map(
    ({ field }) => field.fieldname,
  );
}

describe('fetch_if_empty eligibility', () => {
  it.each(['Table', 'Table MultiSelect'])('treats a zero-row %s as empty', (fieldtype) => {
    expect(names(destination(fieldtype), [])).toEqual(['value']);
    expect(names(destination(fieldtype), [{ name: 'R1' }])).toEqual([]);
  });
  it.each([
    ['Int', 0],
    ['Check', 0],
    ['Check', false],
    ['Data', 'Yerel'],
  ])('keeps an assigned %s value %s', (fieldtype, value) => {
    expect(names(destination(fieldtype), value)).toEqual([]);
  });
  it('preserves an assigned JSON array', () => {
    expect(names(destination('JSON'), [])).toEqual([]);
  });
  it.each([null, undefined, ''])('fills an empty scalar %s', (value) => {
    expect(names(destination('Data'), value)).toEqual(['value']);
  });
});
