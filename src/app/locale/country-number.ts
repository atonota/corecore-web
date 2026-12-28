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

/** Digit groups between the first group and the last three digits. */
const GROUPS = { world: ['{1,3}', '{3}'], india: ['{1,2}', '{2}'] } as const;

/** Reads `text` with one thousands mark and one decimal mark. Broken groups yield no result. */
function readGrouped(text: string, group: string, decimal: string, code: NumberFormatCode) {
  const styles = code === INDIAN ? [GROUPS.india, GROUPS.world] : [GROUPS.world];
  return styles.some(([first, middle]) =>
    new RegExp(
      `^-?(?!0)\\d${first}(?:${group}\\d${middle})*${group}\\d{3}(?:${decimal}\\d*)?$`,
    ).test(text),
  )
    ? text.replace(new RegExp(group, 'g'), '').replace(new RegExp(decimal), '.')
    : undefined;
}

/** Result for text that is not a clear number. antd reads it as "not a number". */
export const UNREAD = 'NaN';

/**
 * Turns typed text into a plain decimal such as `1234.56`. The country format decides first:
 * for `#.###,##` the text `1.234,56` is 1234.56 and `1.234` is 1234.
 * The country's thousands mark is never the decimal mark: `1.5` is unclear there.
 * Another single mark is the decimal mark: `1.5` is 1.5 in France, where a space groups the digits.
 * Unclear text such as `1.23.4` gives `UNREAD`. Empty text gives empty text.
 * With `grouping` off, a single mark is always the decimal mark. Example: a coordinate.
 */
export function parseTypedNumber(text: string, code: NumberFormatCode, grouping = true): string {
  const [group, decimal] = SEPARATORS[code];
  const other = decimal === ',' ? '.' : ',';
  // The other mark groups the digits here, so alone it cannot be the decimal mark.
  const strict = grouping && group === other;
  const clean = text
    // Full-width digits and marks, then Arabic and Persian digits and marks.
    .normalize('NFKC')
    .replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) & 15))
    .replace(/\u066b/g, decimal)
    .replace(/\u066c/g, group)
    .replace(/\u2212/g, '-')
    .replace(/\u3002/g, '.')
    // Marks of the text direction, then a currency or percent sign at either end.
    .replace(/[\u200e\u200f\u061c]/g, '')
    .replace(/^(\s*-?\s*)\p{Sc}|[\p{Sc}%]\s*$/gu, '$1')
    .trim()
    .replace(/^-\s+/, '-')
    .replace(/'/g, '\u2019');
  let read: string | undefined;
  if (/[\s\u2019]/.test(clean)) {
    const mark = clean.includes('\u2019') ? '\u2019' : '\\s';
    read = readGrouped(clean, mark, strict ? `[${decimal}]` : '[.,]', code);
  } else if (/^-?\d*[.,]?\d*$/.test(clean) && !(strict && clean.includes(other))) {
    read = clean.replace(',', '.');
  } else {
    read =
      readGrouped(clean, `[${other}]`, `[${decimal}]`, code) ??
      readGrouped(clean, `[${decimal}]`, `[${other}]`, code);
  }
  if (read === '' && text.trim() === '') return '';
  return read !== undefined && /\d/.test(read) ? read : UNREAD;
}
