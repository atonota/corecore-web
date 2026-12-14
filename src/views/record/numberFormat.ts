import type { InputNumberProps } from 'antd';

/** The marks of a number format: what separates the decimals and the groups of digits. */
export interface NumberMarks {
  decimal: '.' | ',';
  group: string;
  /** How many digits a group holds after the first group of three. */
  laterGroupSize: 2 | 3;
}

// The number formats of the site settings that have a decimal mark. The formats `#.###` and
// `#,###` have none and are not listed: a number field works without groups for them.
const NUMBER_MARKS: ReadonlyMap<string, NumberMarks> = new Map<string, NumberMarks>([
  ['#,###.##', { decimal: '.', group: ',', laterGroupSize: 3 }],
  ['#.###,##', { decimal: ',', group: '.', laterGroupSize: 3 }],
  ['# ###.##', { decimal: '.', group: ' ', laterGroupSize: 3 }],
  ['# ###,##', { decimal: ',', group: ' ', laterGroupSize: 3 }],
  ["#'###.##", { decimal: '.', group: "'", laterGroupSize: 3 }],
  ['#, ###.##', { decimal: '.', group: ', ', laterGroupSize: 3 }],
  ['#,##,###.##', { decimal: '.', group: ',', laterGroupSize: 2 }],
  ['#,###.###', { decimal: '.', group: ',', laterGroupSize: 3 }],
]);

/** The marks of a number format, or nothing for a format that is not listed. */
export function numberMarksOf(numberFormat: string | undefined): NumberMarks | undefined {
  return numberFormat === undefined ? undefined : NUMBER_MARKS.get(numberFormat);
}

export function decimalSeparatorOf(numberFormat: string | undefined): '.' | ',' {
  return numberMarksOf(numberFormat)?.decimal ?? '.';
}

function groupedDigits(digits: string, marks: NumberMarks): string {
  const groups: string[] = [];
  let rest = digits;
  let size = 3;
  while (rest.length > size) {
    groups.unshift(rest.slice(-size));
    rest = rest.slice(0, -size);
    size = marks.laterGroupSize;
  }
  groups.unshift(rest);
  return groups.join(marks.group);
}

/**
 * Rounds the digits of a number to `precision` decimals. A 5 rounds away from zero. The digits
 * are counted as text, so a number of any length keeps every digit.
 */
function roundedDigits(digits: string, decimals: string, precision: number): [string, string] {
  if (decimals.length <= precision) {
    return [digits, decimals.padEnd(precision, '0')];
  }
  const kept = BigInt(digits + decimals.slice(0, precision));
  const rounded = decimals.charAt(precision) >= '5' ? kept + 1n : kept;
  const text = rounded.toString().padStart(precision + 1, '0');
  return [text.slice(0, text.length - precision), text.slice(text.length - precision)];
}

/**
 * Writes a plain number text such as `-1234.5` with the marks of a number format.
 *
 * `precision` is the count of decimals: missing decimals are filled with zeros, and further
 * decimals are rounded. A loaded value can hold more decimals than the field shows. A number
 * that rounds to zero is written without a minus sign. A text that is not a plain number is
 * returned as it is, for example an empty text.
 */
export function groupedNumberText(plain: string, marks: NumberMarks, precision?: number): string {
  const parts = /^(-?)([0-9]+)(?:\.([0-9]*))?$/.exec(plain);
  if (parts === null) {
    return plain;
  }
  const [, sign = '', digits = '', decimals = ''] = parts;
  const [whole, shown] =
    precision === undefined ? [digits, decimals] : roundedDigits(digits, decimals, precision);
  const signed = /[1-9]/.test(whole + shown) ? sign : '';
  return signed + groupedDigits(whole, marks) + (shown === '' ? '' : marks.decimal + shown);
}

/**
 * Reads a text that the user typed with the marks of a number format back as a plain number
 * text. The groups are optional. A blank and a currency sign are dropped. Letters stay, as
 * in the field without a format: the field reads 1e3 as a thousand and takes no other text
 * with letters. Without its letter 1e3 would read as 13.
 */
export function plainNumberText(typed: string, marks: NumberMarks): string {
  const withoutGroups = typed.split(marks.group).join('');
  return withoutGroups
    .split(marks.decimal)
    .join('.')
    .replace(/[^\w.-]+/g, '');
}

/** What a number field needs to show and to read the groups of digits. */
export type NumberGrouping = Pick<InputNumberProps<number>, 'formatter' | 'parser'>;

const NO_GROUPING: NumberGrouping = {};
// One grouping for each number format and precision. See `numberGrouping`.
const groupings = new Map<string, NumberGrouping>();

/**
 * The formatter and the parser of a number field for a number format. A format that is not
 * listed gives neither, so the field works without groups.
 *
 * The typed text is kept while the user types, so the cursor does not jump. The groups come
 * when the user leaves the field.
 *
 * The same format and precision give the same formatter each time. The field writes its text
 * again whenever it gets another formatter, so a new one on each drawing of the form would
 * group the text while the user types.
 */
export function numberGrouping(
  numberFormat: string | undefined,
  precision?: number,
): NumberGrouping {
  const marks = numberMarksOf(numberFormat);
  if (marks === undefined) {
    return NO_GROUPING;
  }
  const name = JSON.stringify([numberFormat, precision ?? null]);
  let grouping = groupings.get(name);
  if (grouping === undefined) {
    grouping = {
      formatter: (plain, typing) =>
        typing.userTyping ? typing.input : groupedNumberText(String(plain ?? ''), marks, precision),
      // The field reads the returned text itself, and an empty text means no value. So the
      // text is returned as it is: `Number('')` would turn a cleared field into 0.
      parser: (typed) => plainNumberText(typed ?? '', marks) as unknown as number,
    };
    groupings.set(name, grouping);
  }
  return grouping;
}
