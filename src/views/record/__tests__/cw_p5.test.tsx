import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { enGB } from '@/app/locale/messages/en-GB';
import { tr } from '@/app/locale/messages/tr';

import { formatRecordMessage, RecordView } from '../index';
import * as recordIndex from '../index';
import type { DocTypeMeta, RecordDataAdapter, RecordDocument } from '../types';

/**
 * CW-P5: record view text comes from the shared catalogue (`src/app/locale/messages/`).
 * The source text is English. Plural text uses the shared ICU format, not a `replace()` resolver.
 */
const META: DocTypeMeta = {
  schema: {
    name: 'Leave Application',
    module: 'HRMS TR',
    sensitivity: 'standard',
    title_field: 'employee_name',
    search_fields: 'employee_name',
    sort_field: 'modified',
    fields: [
      {
        fieldname: 'employee_name',
        fieldtype: 'Data',
        label: 'Employee',
        reqd: true,
        read_only: false,
        component: 'input',
        sensitivity: 'standard',
      },
      {
        fieldname: 'description',
        fieldtype: 'Small Text',
        label: 'Description',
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

const RECORD: RecordDocument = {
  name: 'HR-LAP-CW-P5',
  modified: '2026-12-26 09:00:00.000001',
  docstatus: 0,
  employee_name: 'Sample Person',
  description: 'Annual leave',
};

function adapter(): RecordDataAdapter {
  return {
    getDocTypeMeta: vi.fn(async () => META),
    getRecord: vi.fn(async () => RECORD),
    saveRecord: vi.fn(async () => RECORD),
    searchLink: vi.fn(async () => []),
  };
}

describe('CW-P5-A: the record screen is English in the en language', () => {
  it('loading text, save bar and plural count come from the shared catalogue', async () => {
    const user = userEvent.setup();
    render(
      <RecordView
        doctype="Leave Application"
        name="HR-LAP-CW-P5"
        adapter={adapter()}
        locale="en"
      />,
    );
    expect(screen.getByText('Loading record...')).toBeInTheDocument();
    const employee = await screen.findByDisplayValue('Sample Person');
    await user.type(employee, ' A');
    expect(await screen.findByText('1 unsaved change')).toBeInTheDocument();
    await user.type(screen.getByDisplayValue('Annual leave'), ' B');
    expect(await screen.findByText('2 unsaved changes')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
  });
});

describe('CW-P5-B: record counts use the shared ICU plural format', () => {
  it('writes the singular and plural forms', () => {
    expect(formatRecordMessage('en', 'unsavedChangesCount', { count: 1 })).toBe('1 unsaved change');
    expect(formatRecordMessage('en', 'unsavedChangesCount', { count: 5 })).toBe(
      '5 unsaved changes',
    );
    expect(formatRecordMessage('en', 'validationErrorCount', { count: 1 })).toBe(
      '1 field has an error.',
    );
    expect(formatRecordMessage('en', 'validationErrorCount', { count: 5 })).toBe(
      '5 fields have errors.',
    );
    expect(formatRecordMessage('tr', 'unsavedChangesCount', { count: 1 })).toBe(
      '1 kaydedilmemiş değişiklik',
    );
  });
});

describe('CW-P5: the record catalogue lives in the shared catalogue', () => {
  it('every record key is in the en-GB source and the Turkish catalogue', () => {
    const keys = Object.keys(enGB).filter((key) => key.startsWith('record.'));
    expect(keys.length).toBeGreaterThan(100);
    for (const key of keys) expect(tr, key).toHaveProperty([key]);
    expect(enGB).toHaveProperty(['record.loadingRecord'], 'Loading record...');
  });

  it('the record catalogue has no own dictionary or replace resolver', () => {
    const source = readFileSync(join(import.meta.dirname, '..', 'messages.ts'), 'utf8');
    expect(source).not.toMatch(/\.replace\(|unsavedChangesSingle/);
    expect(recordIndex).not.toHaveProperty('RECORD_MESSAGES');
  });
});
