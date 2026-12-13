import { describe, expect, it } from 'vitest';

import { deriveSelectChoices } from '../selectChoices';
import type { DocField, DocTypeMeta } from '../types';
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

function metaWith(fields: DocField[]): DocTypeMeta {
  return {
    schema: {
      name: 'Sample',
      module: 'Sample',
      fields,
      title_field: null,
      search_fields: '',
      sort_field: null,
      sensitivity: 'standard',
    },
    meta_hash: 'hash',
    perm_version: 'version',
    child_tables: {},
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
