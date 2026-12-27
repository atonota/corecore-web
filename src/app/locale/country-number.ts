/**
 * Number format of the user's country. The first page does not download this file. The boot data sends it in `locale.formats.number_format`.
 * Only the separators and the digit groups come from the country. Words, such as unit names, stay
 * in the UI language. Digits are always Latin.
 */

/** Thousands mark and decimal mark of each format. */
const SEPARATORS = {
  '#.###,##': ['.', ','],
  '#,###.##': [',', '.'],
  '# ###,##': ['\u00a0', ','],
  '# ###.##': ['\u00a0', '.'],
  "#'###.##": ['\u2019', '.'],
  '#,##,###.##': [',', '.'],
} as const;

export type NumberFormatCode = keyof typeof SEPARATORS;

/** India groups the last three digits, then two by two: 12,34,567. */
const INDIAN: NumberFormatCode = '#,##,###.##';

export const NUMBER_FORMATS = Object.keys(SEPARATORS) as NumberFormatCode[];

/** Decimal mark of a number format. Example: `,` for `#.###,##`. */
export const decimalMark = (code: NumberFormatCode): ',' | '.' => SEPARATORS[code][1];

/** Writes a number in the language `intl`, with the marks of the country format `code`. */
export function writeCountryNumber(
  intl: string,
  value: number,
  options: Intl.NumberFormatOptions | undefined,
  code: NumberFormatCode,
): string {
  const [group, decimal] = SEPARATORS[code];
  const parts = new Intl.NumberFormat(intl, options).formatToParts(value);
  const digits = parts.reduce(
    (all, { type, value }) => (type === 'integer' ? all + value : all),
    '',
  );
  const grouped = parts.some(({ type }) => type === 'group')
    ? digits.replace(code === INDIAN ? /\B(?=(?:\d{2})*\d{3}$)/g : /\B(?=(?:\d{3})+$)/g, group)
    : digits;
  let written = false;
  return parts
    .map(({ type, value }) => {
      if (type === 'decimal') return decimal;
      if (type === 'group') return '';
      if (type !== 'integer') return value;
      if (written) return '';
      written = true;
      return grouped;
    })
    .join('');
}

/** Reads `text` with one thousands mark and one decimal mark. Broken groups yield no result. */
function readGrouped(text: string, group: string, decimal: string, middle: string) {
  return new RegExp(
    `^-?[1-9]\\d{0,2}(?:\\${group}\\d${middle})*\\${group}\\d{3}(?:\\${decimal}\\d*)?$`,
  ).test(text)
    ? text.replaceAll(group, '').replace(decimal, '.')
    : undefined;
}

/**
 * Turns typed text into a plain decimal such as `1234.56`. The country format decides first:
 * for `#.###,##` the text `1.234,56` is 1234.56 and `1.234` is 1234.
 * A mark that cannot be a thousands mark is the decimal mark: `1.5` is 1.5 there.
 * Unclear text such as `1.23.4` is returned as it is; it is not a number, so the field rejects it.
 * With `grouping` off, a single mark is always the decimal mark. Example: a coordinate.
 */
export function parseTypedNumber(text: string, code: NumberFormatCode, grouping = true): string {
  const [group, decimal] = SEPARATORS[code];
  const other = decimal === ',' ? '.' : ',';
  const middle = code === INDIAN ? '{2,3}' : '{3}';
  const clean = text
    // Full-width digits and marks, then Arabic and Persian digits and marks.
    .normalize('NFKC')
    .replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) & 15))
    .replace(/\u066b/g, decimal)
    .replace(/\u066c/g, group)
    .replace(/\u2212/g, '-')
    .replace(/\u3002/g, '.')
    .replace(/[^\w.,-]+/g, '');
  return (
    (grouping && group === other ? readGrouped(clean, group, decimal, middle) : undefined) ??
    (/^-?\d*[.,]?\d*$/.test(clean) ? clean.replace(',', '.') : undefined) ??
    readGrouped(clean, other, decimal, middle) ??
    readGrouped(clean, decimal, other, middle) ??
    clean
  );
}
