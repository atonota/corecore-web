import type { InputNumberProps } from 'antd';
import { useMemo, useState, type FocusEvent } from 'react';
import { flushSync } from 'react-dom';

import { FALLBACK_LOCALE } from './language';
import type { CountryRules } from './country-formats';
import { useCountry } from './language-context';
import { UnreadNumber, type NumberProblem, type NumberRule } from './unread-number';

export interface NumberInputOptions extends NumberRule {
  /** Value of the field in the form. */
  value: unknown;
  /** Gets the wrong text, or `null` when the user clears that text. Numbers come from antd's `onChange`. */
  onChange: (next: UnreadNumber | null) => void;
  /** Step of the field. antd uses 1. */
  step?: number | undefined;
  /**
   * `false` for a value that never has a thousands mark. Example: a coordinate.
   * `'read'` for a value that is read with the mark but shown without it. Example: 2026 may be a year.
   */
  grouping?: boolean | 'read' | undefined;
  /** Format of a field that must never read `3.000` as 3, also when the server sends no format. */
  fallback?: CountryRules | undefined;
}

/** What `readNumber` gives for unclear text. The country's code is lazy, so the value is repeated here. */
const UNREAD = 'NaN';

/**
 * The digits of a decimal without the zeros around them, and the power of ten behind them.
 * Every way to write one number gives the same result: `.5`, `0.50` and `5e-1` are 5 and -1.
 */
function decimalOf(text: string): { digits: string; power: number } {
  const [number = '', power = '0'] = text.replace(/^-/, '').split('e');
  const [whole = '', fraction = ''] = number.split('.');
  const all = (whole + fraction).replace(/^0+/, '');
  const digits = all.replace(/0+$/, '');
  return {
    digits,
    power: digits ? Number(power) - fraction.length + all.length - digits.length : 0,
  };
}
/** Digits after the decimal mark, without zeros at the end: 12.500 has one digit. */
const decimals = (value: string) => Math.max(0, -decimalOf(value).power);

/** Whether a JavaScript number keeps the value of the text. */
function isExact(read: string): boolean {
  const text = decimalOf(read);
  const kept = decimalOf(String(Number(read)));
  return text.digits === kept.digits && text.power === kept.power;
}

/** Finds the limit that a plain decimal such as `1234.56` breaks. */
function problemOf(read: string, { min, max, precision }: NumberRule): NumberProblem | undefined {
  const wrong = precision !== undefined && decimals(read) > precision;
  if (precision === 0 && (wrong || read === UNREAD)) return 'record.validationInteger';
  if (read === UNREAD) return 'record.validationNumber';
  if (wrong) return 'record.validationDigits';
  if (!isExact(read)) return 'record.validationTooLong';
  const number = Number(read);
  if (min === 0 && number < 0) return 'record.validationNonNegative';
  if ((min !== undefined && number < min) || (max !== undefined && number > max))
    return 'record.validationRange';
  return undefined;
}

/**
 * Props that make an antd `InputNumber` show and read a number in the format of the user's country.
 * Spread them after `value`, `min`, `max` and `precision`. The typed text stays as it is until the
 * user leaves the field. Unclear text and text that breaks a limit stay in the field: antd neither
 * rounds the number nor moves it into the limits. The form gets an `UnreadNumber`.
 * The field shows the thousands mark while the user is not in it. Inside the field the number has no
 * mark, because deleting a digit of `1.234` would leave the unclear text `1.23`.
 * An old server sends no country format. Then the field uses `fallback`, or works as before.
 */
export function useNumberInput({
  value,
  onChange,
  step = 1,
  grouping = true,
  min,
  max,
  precision,
  labelKey,
  fallback,
}: NumberInputOptions): InputNumberProps<number> {
  const country = useCountry() ?? fallback;
  const [editing, setEditing] = useState(false);
  const marks = grouping === true && !editing;
  const format = useMemo(() => {
    const { decimalMark, readNumber, writeNumber } = country ?? {};
    if (!decimalMark || !readNumber || !writeNumber) return undefined;
    const read = (text: string) => readNumber(text, grouping !== false);
    const formatter: NonNullable<InputNumberProps<number>['formatter']> = (
      number,
      { userTyping, input },
    ) => {
      const plain = String(number ?? '');
      if (plain === UNREAD) return input;
      if (!/^-?\d+(?:\.\d+)?(?:e-\d+)?$/.test(plain)) return plain;
      if (userTyping && input !== '' && Number(read(input)) === Number(plain)) return input;
      // `Intl` throws for more than 100 digits. The stored number stays as it is.
      const digits = precision ?? Math.min(100, Math.max(decimals(plain), decimals(String(step))));
      // `Intl` reads the decimal text itself, so 1.005 with 2 digits is 1.01, as in antd.
      return writeNumber(FALLBACK_LOCALE, plain as unknown as number, {
        useGrouping: marks,
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });
    };
    return { read, formatter, decimalSeparator: decimalMark };
  }, [country, precision, step, grouping, marks]);

  const onBlur = ({ target }: FocusEvent<HTMLInputElement>) => {
    // When the whole window loses the focus, the field stays active and keeps its text and selection.
    if (document.activeElement !== target) setEditing(false);
  };
  // The country's format may arrive while the user is in the field.
  if (!format) return { onFocus: ({ target }) => setEditing(!target.readOnly), onBlur };
  const rule = { min, max, precision, labelKey };
  const { read, formatter, decimalSeparator } = format;
  const unread = value instanceof UnreadNumber ? value : undefined;
  const stored = typeof value === 'number' ? String(value) : '';
  const check = (text: string): [string, NumberProblem?] => {
    // The box may round a stored number. Its own text means that number, so leaving the field changes nothing.
    if (stored && text === formatter(value as number, { userTyping: false, input: '' }))
      return [stored];
    // Another country's format may read the unclear text as a number. Only new typing may do that.
    if (unread && text === unread.text) return [UNREAD, unread.problem];
    const plain = read(text);
    const problem = plain === '' ? undefined : problemOf(plain, rule);
    return problem ? [UNREAD, problem] : [plain];
  };
  const settle = () => {
    if (unread && !unread.settled)
      onChange(new UnreadNumber(unread.text, unread.problem, rule, true));
  };
  return {
    decimalSeparator,
    formatter,
    // antd passes the text on as it is, so long numbers keep every digit.
    parser: ((text = '') => check(text)[0]) as unknown as (text?: string) => number,
    // antd calls this after its own `onChange`, which it skips for text that is not a number.
    onInput: (text: string) => {
      const [plain, problem] = check(text);
      if (problem) onChange(new UnreadNumber(text, problem, rule));
      else if (plain === '' && unread) onChange(null);
    },
    onFocus: ({ target }: FocusEvent<HTMLInputElement>) => {
      if (target.readOnly) return;
      // The plain text would drop a selection of the whole text, as the Tab key or a script makes it.
      // So the text changes after the script that moved the focus, and the selection comes back.
      queueMicrotask(() => {
        if (document.activeElement !== target) return;
        const { selectionStart, selectionEnd, value: shown } = target;
        flushSync(() => setEditing(true));
        if (shown && selectionStart === 0 && selectionEnd === shown.length) target.select();
      });
    },
    onBlur: (event: FocusEvent<HTMLInputElement>) => {
      settle();
      onBlur(event);
    },
    onPressEnter: settle,
    // antd would round to `precision` when the user leaves the field. The formatter writes the digits.
    precision: undefined,
    // antd would move a stored number into the limits, and the arrows would replace the wrong text.
    ...((unread || problemOf(stored, rule)) && {
      min: undefined,
      max: undefined,
      keyboard: false,
      controls: false,
    }),
    // `defaultValue` is the text when the field opens again.
    ...(unread && { value: Number.NaN, defaultValue: unread.text as unknown as number }),
  } as object;
}
