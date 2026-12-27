import type { InputNumberProps } from 'antd';
import { useMemo } from 'react';

import { FALLBACK_LOCALE } from './language';
import { useCountry } from './language-context';
import { UnreadNumber } from './unread-number';

export interface NumberInputOptions {
  /** Value of the field in the form. */
  value: unknown;
  /** Gets the unclear text, or `null` when the user clears that text. Numbers come from antd's `onChange`. */
  onChange: (next: UnreadNumber | null) => void;
  /** Digits after the decimal mark. Without it the value and the step decide. */
  precision?: number | undefined;
  /** Step of the field. antd uses 1. */
  step?: number | undefined;
  /** Off for a value that never has a thousands mark. Example: a coordinate. */
  grouping?: boolean | undefined;
}

/** What `readNumber` gives for unclear text. The country's code is lazy, so the value is repeated here. */
const UNREAD = 'NaN';
const decimals = (value: string) => value.split('.')[1]?.length ?? 0;

/**
 * Props that make an antd `InputNumber` show and read a number in the format of the user's country.
 * Spread them after `value`. The typed text stays as it is until the user leaves the field.
 * Unclear text stays in the field. The form gets an `UnreadNumber`, never the last number that was clear.
 * An old server sends no country format. Then the result is empty and the field works as before.
 */
export function useNumberInput({
  value,
  onChange,
  precision,
  step = 1,
  grouping = true,
}: NumberInputOptions): InputNumberProps<number> {
  const country = useCountry();
  const format = useMemo(() => {
    const { decimalMark, readNumber, writeNumber } = country ?? {};
    if (!decimalMark || !readNumber || !writeNumber) return undefined;
    const parse = (text: string | undefined) => readNumber(text ?? '', grouping);
    const props: InputNumberProps<number> = {
      decimalSeparator: decimalMark,
      // antd passes the text on as it is, so long numbers keep every digit.
      parser: parse as unknown as (text: string | undefined) => number,
      formatter: (number, { userTyping, input }) => {
        const plain = String(number ?? '');
        if (plain === UNREAD) return input;
        if (!/^-?\d+(?:\.\d+)?$/.test(plain)) return plain;
        if (userTyping && input !== '' && Number(parse(input)) === Number(plain)) return input;
        const digits = precision ?? Math.max(decimals(plain), decimals(String(step)));
        // `Intl` reads the decimal text itself, so 1.005 with 2 digits is 1.01, as in antd.
        return writeNumber(FALLBACK_LOCALE, plain as unknown as number, {
          useGrouping: false,
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
        });
      },
    };
    return { parse, props };
  }, [country, precision, step, grouping]);

  if (!format) return {};
  const unread = value instanceof UnreadNumber ? value : undefined;
  const settle = () => {
    if (unread && !unread.settled) onChange(new UnreadNumber(unread.text, true));
  };
  return {
    ...format.props,
    // antd calls this after its own `onChange`, which it skips for text that is not a number.
    onInput: (text) => {
      const read = format.parse(text);
      if (read === UNREAD) onChange(new UnreadNumber(text));
      else if (read === '' && unread) onChange(null);
    },
    onBlur: settle,
    onPressEnter: settle,
    // The arrows would replace the text with a number. `defaultValue` is the text when the field opens again.
    ...(unread && {
      value: Number.NaN,
      defaultValue: unread.text as unknown as number,
      keyboard: false,
      controls: false,
    }),
  };
}
