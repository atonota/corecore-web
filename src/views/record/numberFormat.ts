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

// What a person writes around a number is a blank, a currency sign or a percent sign. This
// is the text from its first to its last sign that is none of them.
const NUMBER_PART = /[^\s\p{Sc}%](?:.*[^\s\p{Sc}%])?/su;
const AFTER_THE_MINUS = /^-[\s\p{Sc}%]+/u;
// A blank that does not break the line. In a format with a blank as its group mark, people
// and programs write this blank too. In another format it stays a blank, so it is no number.
const NO_BREAK_BLANKS = /[\u00a0\u202f]/g;
// A plain number text: digits, one decimal point and an exponent with a small e.
const PLAIN_NUMBER = /^-?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:e[+-]?[0-9]+)?$/;

/** The text that the field takes for no number. The field writes nothing to the record for it. */
export const NO_NUMBER = 'NaN';

/**
 * Reads a text that the user typed with the marks of a number format back as a plain number
 * text. The groups are optional, and only the whole digits can have them. The size of a group
 * is not checked: deleting a digit of a grouped number leaves a short group. What a person writes around a number is dropped: a blank, a
 * currency sign and a percent sign. The same sign in the middle of the text is not dropped:
 * 1 2 is not twelve.
 *
 * A text that is not a plain number after that gives `NO_NUMBER`. The field alone would read
 * a number out of some of these texts: 0xe as fourteen. A dot is the decimal mark only in a
 * format that says so. A text of blanks is an empty field.
 */
export function plainNumberText(typed: string, marks: NumberMarks): string {
  if (typed.trim() === '') {
    return '';
  }
  const number = (NUMBER_PART.exec(typed)?.[0] ?? '').replace(AFTER_THE_MINUS, '-');
  const text = number.replace(NO_BREAK_BLANKS, ' ');
  const endOfWhole = text.search(marks.decimal === ',' ? /[,e]/ : /[.e]/);
  const whole = endOfWhole < 0 ? text : text.slice(0, endOfWhole);
  const withoutGroups = whole.split(marks.group).join('') + text.slice(whole.length);
  if (marks.decimal !== '.' && withoutGroups.includes('.')) {
    return NO_NUMBER;
  }
  const plain = withoutGroups.split(marks.decimal).join('.');
  return PLAIN_NUMBER.test(plain) ? plain : NO_NUMBER;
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
