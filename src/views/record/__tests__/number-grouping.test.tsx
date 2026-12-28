import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { CatalogField } from '../catalog';
import {
  groupedNumberText,
  NO_NUMBER,
  numberGrouping,
  numberMarksOf,
  plainNumberText,
} from '../numberFormat';
import type { NumberMarks } from '../numberFormat';
import type { DocField, DocTypeMeta, RecordDataAdapter, SiteFormatting } from '../types';

const META: DocTypeMeta = {
  schema: {
    name: 'Sample Record',
    module: 'Sample',
    sensitivity: 'standard',
    fields: [],
    title_field: 'title',
    search_fields: 'title',
    sort_field: null,
  },
  child_tables: {},
  catalog_version: 2,
  meta_hash: 'aaaa',
  perm_version: 'bbbb',
  mobile_cache_allowed: false,
};

const FLOAT_FIELD: DocField = {
  fieldname: 'quantity',
  fieldtype: 'Float',
  label: 'Quantity',
  read_only: false,
  component: 'float',
  sensitivity: 'standard',
};

const PERCENT_FIELD: DocField = {
  fieldname: 'share',
  fieldtype: 'Percent',
  label: 'Share',
  read_only: false,
  component: 'percent',
  sensitivity: 'standard',
};

const CURRENCY_FIELD: DocField = {
  fieldname: 'amount',
  fieldtype: 'Currency',
  label: 'Amount',
  read_only: false,
  component: 'currency',
  sensitivity: 'standard',
};

function formattingFor(numberFormat: string): SiteFormatting {
  return {
    time_zone: 'Europe/Istanbul',
    currency: 'TRY',
    number_format: numberFormat,
    rounding_method: "Banker's Rounding",
  };
}

function stubAdapter(): RecordDataAdapter {
  return {
    getDocTypeMeta: vi.fn(),
    getRecord: vi.fn(),
    saveRecord: vi.fn(),
    searchLink: vi.fn(),
  };
}

function marksOf(numberFormat: string): NumberMarks {
  const marks = numberMarksOf(numberFormat);
  if (marks === undefined) {
    throw new Error(`no marks for ${numberFormat}`);
  }
  return marks;
}

function FieldHarness(props: {
  field: DocField;
  numberFormat: string;
  first: unknown;
  onChange?: (fieldname: string, next: unknown) => void;
}) {
  const [held, setHeld] = useState<unknown>(props.first);
  return (
    <CatalogField
      field={props.field}
      value={held}
      doc={{ [props.field.fieldname]: held }}
      doctype="Sample Record"
      meta={META}
      adapter={stubAdapter()}
      locale="tr"
      formatting={formattingFor(props.numberFormat)}
      onChange={(fieldname, next) => {
        setHeld(next);
        props.onChange?.(fieldname, next);
      }}
    />
  );
}

describe('digit groups of a number format (G-69)', () => {
  it.each([
    ['#,###.##', '1,234,567.5'],
    ['#.###,##', '1.234.567,5'],
    ['# ###.##', '1 234 567.5'],
    ['# ###,##', '1 234 567,5'],
    ["#'###.##", "1'234'567.5"],
    ['#, ###.##', '1, 234, 567.5'],
    ['#,##,###.##', '12,34,567.5'],
    ['#,###.###', '1,234,567.5'],
  ])('writes 1234567.5 in the format %s as %s', (numberFormat, shown) => {
    expect(groupedNumberText('1234567.5', marksOf(numberFormat))).toBe(shown);
  });

  it.each([
    ['#,###.##', '1,234,567.5'],
    ['#.###,##', '1.234.567,5'],
    ['# ###.##', '1 234 567.5'],
    ['# ###,##', '1 234 567,5'],
    ["#'###.##", "1'234'567.5"],
    ['#, ###.##', '1, 234, 567.5'],
    ['#,##,###.##', '12,34,567.5'],
    ['#,###.###', '1,234,567.5'],
  ])('reads the text of the format %s back as 1234567.5', (numberFormat, shown) => {
    expect(plainNumberText(shown, marksOf(numberFormat))).toBe('1234567.5');
  });

  it.each([
    ['0', '0'],
    ['999', '999'],
    ['1000', '1.000'],
    ['-1234.5', '-1.234,5'],
    ['-999', '-999'],
    ['0.125', '0,125'],
  ])('writes %s as %s in the format #.###,##', (plain, shown) => {
    expect(groupedNumberText(plain, marksOf('#.###,##'))).toBe(shown);
  });

  it.each([
    ['99999', '99,999'],
    ['100000', '1,00,000'],
    ['12345678', '1,23,45,678'],
  ])('groups %s by two after the first three digits in the format #,##,###.##', (plain, shown) => {
    expect(groupedNumberText(plain, marksOf('#,##,###.##'))).toBe(shown);
  });

  it('fills the decimals with zeros up to the precision', () => {
    const marks = marksOf('#.###,##');
    expect(groupedNumberText('1234.5', marks, 2)).toBe('1.234,50');
    expect(groupedNumberText('1234', marks, 2)).toBe('1.234,00');
    expect(groupedNumberText('1234', marks, 0)).toBe('1.234');
    expect(groupedNumberText('1234', marks)).toBe('1.234');
  });

  it.each([
    ['1234.567', 2, '1.234,57'],
    ['1234.564', 2, '1.234,56'],
    ['1234.565', 2, '1.234,57'],
    ['999.995', 2, '1.000,00'],
    ['-999.995', 2, '-1.000,00'],
    ['1234.5', 0, '1.235'],
    ['0.004', 2, '0,00'],
    ['-0.004', 2, '0,00'],
    ['0.005', 2, '0,01'],
    ['12345678901234567890.125', 2, '12.345.678.901.234.567.890,13'],
  ])('rounds %s to %i decimals as %s', (plain, precision, shown) => {
    expect(groupedNumberText(plain, marksOf('#.###,##'), precision)).toBe(shown);
  });

  it('leaves a text that is not a plain number as it is', () => {
    const marks = marksOf('#.###,##');
    expect(groupedNumberText('', marks, 2)).toBe('');
    expect(groupedNumberText('-', marks, 2)).toBe('-');
    expect(groupedNumberText('1.2.3', marks)).toBe('1.2.3');
  });

  it('reads a typed number without groups, and takes no other text for a number', () => {
    const marks = marksOf('#.###,##');
    expect(plainNumberText('7,25', marks)).toBe('7.25');
    expect(plainNumberText('-1.234,5', marks)).toBe('-1234.5');
    expect(plainNumberText(',5', marks)).toBe('.5');
    expect(plainNumberText('5,', marks)).toBe('5.');
    expect(plainNumberText('', marks)).toBe('');
    expect(plainNumberText(' ', marks)).toBe('');
    // What a person writes around a number is dropped: a blank, a currency sign, a percent sign.
    expect(plainNumberText('₺ 1.234,5', marks)).toBe('1234.5');
    expect(plainNumberText('1.234,5 ₺', marks)).toBe('1234.5');
    expect(plainNumberText('-₺5', marks)).toBe('-5');
    expect(plainNumberText('₺-5', marks)).toBe('-5');
    expect(plainNumberText('50 %', marks)).toBe('50');
    // The field reads 1e3 as a thousand.
    expect(plainNumberText('1e3', marks)).toBe('1e3');
    expect(plainNumberText('1e3', marksOf('#,###.##'))).toBe('1e3');
    expect(plainNumberText('1e+3', marks)).toBe('1e+3');
    expect(plainNumberText('1,5e-3', marks)).toBe('1.5e-3');
    // Every other text is no number, also when the field would read a number out of it.
    const noNumbers = [
      '-',
      '+5',
      '1e',
      '1,5E3',
      '1.234,5 TL',
      '12ş3',
      '(1.234,5)',
      '12/3',
      '1,2,3',
      '0xe',
      '0x1e',
      '₺',
      '%',
      // A sign in the middle of a number is not around it: 1 2 is not twelve.
      '1 2',
      '12\t34',
      '5%5',
      '1₺2',
      '1€50',
      '1e-₺3',
      // A no-break space is no group mark of this format.
      '1\xa0234,5',
    ];
    for (const typed of noNumbers) {
      expect(plainNumberText(typed, marks), typed).toBe(NO_NUMBER);
    }
    // In a format with a blank as the group mark, a no-break space is that blank.
    const blankGroups = marksOf('# ###,##');
    expect(plainNumberText('1 234,5', blankGroups)).toBe('1234.5');
    expect(plainNumberText('1\xa0234,5', blankGroups)).toBe('1234.5');
    expect(plainNumberText('1\u202f234,5 €', blankGroups)).toBe('1234.5');
    expect(plainNumberText('1,\xa0234.5', marksOf('#, ###.##'))).toBe('1234.5');
    expect(plainNumberText('12\t34', blankGroups)).toBe(NO_NUMBER);
    expect(plainNumberText('1€50', blankGroups)).toBe(NO_NUMBER);
    // A dot is no mark of this format, so a text with a dot is no number in it.
    expect(plainNumberText('1.5', blankGroups)).toBe(NO_NUMBER);
    expect(plainNumberText('1.234,5', blankGroups)).toBe(NO_NUMBER);
    expect(plainNumberText('₺ - 5', marks)).toBe('-5');
    expect(plainNumberText('1\n2', marks)).toBe(NO_NUMBER);
  });

  it.each([
    ['#,###.##', '1.2,3'],
    ['#,###.##', '1e1,2'],
    ['#,###.##', '1,234.5,6'],
    ['#.###,##', '1,2.3'],
    ['# ###,##', '1,2 3'],
    ['# ###,##', '1e1 2'],
    ["#'###.##", "1.2'3"],
    ['#, ###.##', '1.2, 3'],
  ])('takes no group mark after the whole digits in the format %s: %s', (numberFormat, typed) => {
    expect(plainNumberText(typed, marksOf(numberFormat))).toBe(NO_NUMBER);
  });

  it.each(['#.###', '#,###', 'unknown', '', 'constructor'])(
    'has no marks for the format "%s"',
    (numberFormat) => {
      expect(numberMarksOf(numberFormat)).toBeUndefined();
    },
  );

  it('gives the same formatter and parser for the same format and precision', () => {
    const first = numberGrouping('#.###,##', 2);
    expect(numberGrouping('#.###,##', 2)).toBe(first);
    expect(numberGrouping('#.###,##', 3)).not.toBe(first);
    expect(numberGrouping('#.###,##')).not.toBe(first);
    expect(numberGrouping('#,###.##', 2)).not.toBe(first);
    expect(numberGrouping('#.###', 2)).toEqual({});
  });

  it('has no marks when the site gives no number format', () => {
    expect(numberMarksOf(undefined)).toBeUndefined();
  });
});

describe('number field with digit groups (G-69)', () => {
  it('shows a Float value with the groups of the format #.###,##', () => {
    render(<FieldHarness field={FLOAT_FIELD} numberFormat="#.###,##" first={1234567.5} />);

    expect(screen.getByRole('spinbutton', { name: /Quantity/ })).toHaveValue('1.234.567,5');
  });

  it('shows a Percent value with the groups of the format #,###.##', () => {
    render(<FieldHarness field={PERCENT_FIELD} numberFormat="#,###.##" first={1250.5} />);

    expect(screen.getByRole('spinbutton', { name: /Share/ })).toHaveValue('1,250.5');
  });

  it('shows a Currency value with groups and two decimals', () => {
    render(<FieldHarness field={CURRENCY_FIELD} numberFormat="#.###,##" first={1234.5} />);

    expect(screen.getByRole('spinbutton', { name: /Amount/ })).toHaveValue('1.234,50');
  });

  it('keeps the typed text while the user types, and groups it when the user leaves the field', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <FieldHarness
        field={CURRENCY_FIELD}
        numberFormat="#.###,##"
        first={null}
        onChange={onChange}
      />,
    );

    const input = screen.getByRole('spinbutton', { name: /Amount/ });
    await user.type(input, '1234567,5');

    expect(input).toHaveValue('1234567,5');
    expect(onChange).toHaveBeenLastCalledWith('amount', 1234567.5);

    await user.tab();

    expect(input).toHaveValue('1.234.567,50');
  });

  it('keeps the typed text when the form draws the field again with the same value', async () => {
    const user = userEvent.setup();
    const drawn = <FieldHarness field={CURRENCY_FIELD} numberFormat="#.###,##" first={null} />;
    const { rerender } = render(drawn);

    const input = screen.getByRole('spinbutton', { name: /Amount/ });
    await user.type(input, '1234,');
    rerender(<FieldHarness field={CURRENCY_FIELD} numberFormat="#.###,##" first={null} />);

    expect(input).toHaveValue('1234,');
  });

  it('shows a loaded value with more decimals than the precision as a rounded value', () => {
    render(<FieldHarness field={CURRENCY_FIELD} numberFormat="#.###,##" first={1234.567} />);

    expect(screen.getByRole('spinbutton', { name: /Amount/ })).toHaveValue('1.234,57');
  });

  it('reads a dot as a group mark in the format #.###,##', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <FieldHarness field={FLOAT_FIELD} numberFormat="#.###,##" first={null} onChange={onChange} />,
    );

    await user.type(screen.getByRole('spinbutton', { name: /Quantity/ }), '7.25');

    expect(onChange).toHaveBeenLastCalledWith('quantity', 725);
  });

  it('reads a text that the user types with groups', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <FieldHarness field={FLOAT_FIELD} numberFormat="#.###,##" first={null} onChange={onChange} />,
    );

    const input = screen.getByRole('spinbutton', { name: /Quantity/ });
    await user.type(input, '1.234,5');

    expect(onChange).toHaveBeenLastCalledWith('quantity', 1234.5);

    // A pasted power of ten keeps its size. A text with other letters does not reach the record.
    await user.clear(input);
    await user.paste('1e3');
    expect(onChange).toHaveBeenLastCalledWith('quantity', 1000);
    await user.clear(input);
    onChange.mockClear();
    await user.paste('12abc');
    expect(onChange).not.toHaveBeenCalled();
    // A letter outside the English alphabet is a letter too, so the first text is not 123.
    for (const pasted of ['12ş3', '(12)', '12/3', '0xe', '1 2', '5%5', '1₺2', '₺']) {
      await user.clear(input);
      onChange.mockClear();
      await user.paste(pasted);
      expect(onChange).not.toHaveBeenCalled();
    }
    // A text that is no number leaves the number of the record as it is.
    await user.clear(input);
    await user.type(input, '7');
    expect(onChange).toHaveBeenLastCalledWith('quantity', 7);
    for (const pasted of ['0xe', '₺', '1 2']) {
      onChange.mockClear();
      (input as HTMLInputElement).select();
      await user.paste(pasted);
      expect(onChange).not.toHaveBeenCalled();
    }
  });

  it('reads an edit of a grouped value', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <FieldHarness
        field={FLOAT_FIELD}
        numberFormat="#.###,##"
        first={1234.5}
        onChange={onChange}
      />,
    );

    const input = screen.getByRole('spinbutton', { name: /Quantity/ });
    await user.type(input, '7');

    expect(input).toHaveValue('1.234,57');
    expect(onChange).toHaveBeenLastCalledWith('quantity', 1234.57);
  });

  // Deleting digits leaves a short group behind. The field must read it, or it would put the
  // older number back when the user leaves it.
  it('reads a grouped value while the user deletes its last digits', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <FieldHarness field={FLOAT_FIELD} numberFormat="# ###,##" first={1234} onChange={onChange} />,
    );

    const input = screen.getByRole('spinbutton', { name: /Quantity/ });
    await user.type(input, '{Backspace}{Backspace}');
    expect(input).toHaveValue('1 2');
    await user.tab();

    expect(onChange).toHaveBeenLastCalledWith('quantity', 12);
    expect(input).toHaveValue('12');
  });

  it('keeps the number of the record when a pasted text has a group mark in its decimals', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <FieldHarness field={FLOAT_FIELD} numberFormat="#,###.##" first={7} onChange={onChange} />,
    );

    const input = screen.getByRole<HTMLInputElement>('spinbutton', { name: /Quantity/ });
    for (const pasted of ['1.2,3', '1e1,2']) {
      input.select();
      await user.paste(pasted);
    }

    expect(onChange).not.toHaveBeenCalled();
  });

  it('gives no value when the user clears the field', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <FieldHarness
        field={FLOAT_FIELD}
        numberFormat="#.###,##"
        first={1234.5}
        onChange={onChange}
      />,
    );

    await user.clear(screen.getByRole('spinbutton', { name: /Quantity/ }));

    expect(onChange).toHaveBeenLastCalledWith('quantity', null);
  });

  it('shows a value without groups in a format that has no decimal mark', () => {
    render(<FieldHarness field={FLOAT_FIELD} numberFormat="#,###" first={1234567.5} />);

    expect(screen.getByRole('spinbutton', { name: /Quantity/ })).toHaveValue('1234567.5');
  });
});
