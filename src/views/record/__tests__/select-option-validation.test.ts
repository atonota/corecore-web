import { describe, expect, it } from 'vitest';

import { deriveSelectChoices } from '../selectChoices';
import type { DocField, DocTypeMeta, DocTypeSchema } from '../types';
import { validateRecordDraft } from '../validation';

function docField(fieldname: string, fieldtype: string, extra: Partial<DocField> = {}): DocField {
  return {
    fieldname,
    fieldtype,
    label: fieldname,
    read_only: false,
    component: null,
    sensitivity: 'standard',
    ...extra,
  };
}

function schemaWith(name: string, fields: DocField[]): DocTypeSchema {
  return {
    name,
    module: 'Sample',
    fields,
    title_field: null,
    search_fields: '',
    sort_field: null,
    sensitivity: 'standard',
  };
}

function metaWith(
  fields: DocField[],
  childTables: Record<string, DocTypeSchema> = {},
): DocTypeMeta {
  return {
    schema: schemaWith('Sample', fields),
    meta_hash: 'hash',
    perm_version: 'version',
    child_tables: childTables,
    catalog_version: 1,
    mobile_cache_allowed: false,
  };
}

const UNKNOWN_OPTION_MESSAGE = 'status must be one of the listed options.';

function statusErrors(field: DocField, status: unknown): Record<string, string> {
  return validateRecordDraft(metaWith([field]), { status }, 'en');
}

describe('deriveSelectChoices', () => {
  it('reads the lines of the options text and leaves out empty lines', () => {
    const field = docField('status', 'Select', { options: '\nOpen\n  Closed  \n\n' });

    expect(deriveSelectChoices(field)).toEqual([
      { value: 'Open', label: 'Open' },
      { value: 'Closed', label: 'Closed' },
    ]);
  });

  it('prefers the choice list of the server over the options text', () => {
    const field = docField('status', 'Select', {
      options: 'Open\nClosed',
      choices: [{ value: 'open', label: 'Açık' }],
    });

    expect(deriveSelectChoices(field)).toEqual([{ value: 'open', label: 'Açık' }]);
  });
});

describe('select option validation', () => {
  const statusField = docField('status', 'Select', { options: 'Open\nClosed' });

  it('accepts a value that is one of the options', () => {
    expect(statusErrors(statusField, 'Closed')).toEqual({});
    expect(statusErrors(statusField, ' Closed ')).toEqual({});
  });

  it('refuses a value that is not one of the options', () => {
    expect(statusErrors(statusField, 'Archived')).toEqual({ status: UNKNOWN_OPTION_MESSAGE });
    expect(statusErrors(statusField, 'closed')).toEqual({ status: UNKNOWN_OPTION_MESSAGE });
    expect(statusErrors(statusField, 7)).toEqual({ status: UNKNOWN_OPTION_MESSAGE });
  });

  it('refuses a list or an object, even when its text form is an option', () => {
    for (const collection of [['Open'], [], { value: 'Open' }]) {
      expect(statusErrors(statusField, collection)).toEqual({ status: UNKNOWN_OPTION_MESSAGE });
    }
  });

  it('writes the message in the language of the form', () => {
    expect(validateRecordDraft(metaWith([statusField]), { status: 'Archived' }, 'tr')).toEqual({
      status: 'status alanında listedeki seçeneklerden birini seçin.',
    });
  });

  it('checks the value against the choice list of the server', () => {
    const field = docField('status', 'Select', {
      options: 'Open\nClosed',
      choices: [{ value: 'open', label: 'Açık' }],
    });

    expect(statusErrors(field, 'open')).toEqual({});
    expect(statusErrors(field, 'Open')).toEqual({ status: UNKNOWN_OPTION_MESSAGE });
  });

  it('accepts a shown choice whose stored value has spaces around it', () => {
    const field = docField('status', 'Select', {
      choices: [
        { value: ' Open ', label: 'Open' },
        { value: 'Closed', label: 'Closed' },
      ],
    });

    expect(statusErrors(field, ' Open ')).toEqual({});
    expect(statusErrors(field, ' Closed ')).toEqual({});
    expect(statusErrors(field, 'Open')).toEqual({ status: UNKNOWN_OPTION_MESSAGE });
  });

  it('accepts an empty value of a field that is not required', () => {
    for (const emptyValue of ['', null, undefined, '   ']) {
      expect(statusErrors(statusField, emptyValue)).toEqual({});
    }
  });

  it('accepts any value when the field has no options', () => {
    for (const options of [undefined, null, '']) {
      expect(statusErrors(docField('status', 'Select', { options }), 'Archived')).toEqual({});
    }
  });

  it('does not check the naming series field', () => {
    const field = docField('naming_series', 'Select', { options: 'A-.#####' });

    expect(validateRecordDraft(metaWith([field]), { naming_series: 'B-.#####' }, 'en')).toEqual({});
  });

  it('does not check a field type that takes free text', () => {
    const field = docField('status', 'Autocomplete', { options: 'Open\nClosed' });

    expect(statusErrors(field, 'Archived')).toEqual({});
  });

  it('does not check a field that the user cannot change', () => {
    const field = docField('status', 'Select', { options: 'Open\nClosed', read_only: true });

    expect(statusErrors(field, 'Archived')).toEqual({});
  });
});

describe('select option validation in table rows', () => {
  const ROW_MESSAGE = 'Row 2: state must be one of the listed options.';
  const tableField = docField('tasks', 'Table', { options: 'Sample Task' });

  function rowErrors(stateField: DocField, rows: unknown[]): Record<string, string> {
    const childTables = { 'Sample Task': schemaWith('Sample Task', [stateField]) };
    return validateRecordDraft(metaWith([tableField], childTables), { tasks: rows }, 'en');
  }

  const stateField = docField('state', 'Select', { options: 'Open\nClosed' });

  it('accepts rows whose values are options', () => {
    expect(rowErrors(stateField, [{ state: 'Open' }, { state: ' Closed ' }])).toEqual({});
  });

  it('names the row and the field of a value that is not an option', () => {
    const rows = [{ state: 'Open' }, { state: 'Archived' }, { state: 'Lost' }];

    expect(rowErrors(stateField, rows)).toEqual({ tasks: ROW_MESSAGE });
  });

  it('writes the row message in the language of the form', () => {
    const childTables = { 'Sample Task': schemaWith('Sample Task', [stateField]) };
    const draft = { tasks: [{ state: 'Archived' }] };

    expect(validateRecordDraft(metaWith([tableField], childTables), draft, 'tr')).toEqual({
      tasks: 'Satır 1: state alanında listedeki seçeneklerden birini seçin.',
    });
  });

  it('accepts a row with an empty value or without the field', () => {
    expect(rowErrors(stateField, [{ state: '' }, {}, { state: null }])).toEqual({});
  });

  it('does not check a row field that has no options or takes free text', () => {
    const rows = [{ state: 'Open' }, { state: 'Archived' }];

    expect(rowErrors(docField('state', 'Select'), rows)).toEqual({});
    expect(rowErrors(docField('state', 'Autocomplete', { options: 'Open\nClosed' }), rows)).toEqual(
      {},
    );
  });

  it('does not check a row field that the user cannot change or see', () => {
    const rows = [{ state: 'Open' }, { state: 'Archived' }];
    const options = 'Open\nClosed';

    expect(rowErrors(docField('state', 'Select', { options, read_only: true }), rows)).toEqual({});
    expect(rowErrors(docField('state', 'Select', { options, hidden: true }), rows)).toEqual({});
  });

  describe('a field that is written only once', () => {
    const onceField = docField('state', 'Select', { options: 'Open\nClosed', set_only_once: true });
    const childTables = { 'Sample Task': schemaWith('Sample Task', [onceField]) };
    const savedRows = [
      { name: 'row-1', state: 'Archived' },
      { name: 'row-2', state: '' },
    ];

    function savedRecordErrors(rows: unknown[], isExistingRecord = true): Record<string, string> {
      return validateRecordDraft(metaWith([tableField], childTables), { tasks: rows }, 'en', {
        isExistingRecord,
        baseRecord: { tasks: savedRows },
      });
    }

    it('does not check the saved value of a saved row', () => {
      expect(savedRecordErrors([{ name: 'row-1', state: 'Archived' }])).toEqual({});
    });

    it('checks a saved row whose saved value is empty', () => {
      const rows = [
        { name: 'row-1', state: 'Archived' },
        { name: 'row-2', state: 'Lost' },
      ];

      expect(savedRecordErrors(rows)).toEqual({ tasks: ROW_MESSAGE });
    });

    it('checks a new row of a saved record', () => {
      const withoutName = [{ name: 'row-1', state: 'Archived' }, { state: 'Lost' }];
      const withNewName = [
        { name: 'row-1', state: 'Archived' },
        { name: 'new-row', state: 'Lost' },
      ];

      expect(savedRecordErrors(withoutName)).toEqual({ tasks: ROW_MESSAGE });
      expect(savedRecordErrors(withNewName)).toEqual({ tasks: ROW_MESSAGE });
    });

    it('finds the saved row by its name, not by its place', () => {
      const rows = [
        { name: 'row-2', state: 'Lost' },
        { name: 'row-1', state: 'Archived' },
      ];

      expect(savedRecordErrors(rows)).toEqual({
        tasks: 'Row 1: state must be one of the listed options.',
      });
      expect(savedRecordErrors([rows[1], { name: 'row-2', state: 'Open' }])).toEqual({});
    });

    it('checks every row of a record that is not saved yet', () => {
      const rows = [{ name: 'row-1', state: 'Archived' }];

      expect(savedRecordErrors(rows, false)).toEqual({
        tasks: 'Row 1: state must be one of the listed options.',
      });
    });
  });

  it('reports only the first problem of a row, in the order of the fields', () => {
    const titleField = docField('title', 'Data', { reqd: true });
    const draft = { tasks: [{ title: 'First', state: 'Open' }, { state: 'Archived' }] };
    const titleFirst = { 'Sample Task': schemaWith('Sample Task', [titleField, stateField]) };
    const stateFirst = { 'Sample Task': schemaWith('Sample Task', [stateField, titleField]) };

    expect(validateRecordDraft(metaWith([tableField], titleFirst), draft, 'en')).toEqual({
      tasks: 'Row 2: title is required.',
    });
    expect(validateRecordDraft(metaWith([tableField], stateFirst), draft, 'en')).toEqual({
      tasks: ROW_MESSAGE,
    });
  });
});
