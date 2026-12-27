import type { InputNumberProps } from 'antd';
import { useMemo } from 'react';

import { FALLBACK_LOCALE } from './language';
import { useCountry } from './language-context';

export interface NumberInputOptions {
  /** Digits after the decimal mark. Without it the value and the step decide. */
  precision?: number | undefined;
  /** Step of the field. antd uses 1. */
  step?: number | undefined;
  /** Off for a value that never has a thousands mark. Example: a coordinate. */
  grouping?: boolean | undefined;
}

const decimals = (value: string) => value.split('.')[1]?.length ?? 0;

/**
 * Props that make an antd `InputNumber` show and read a number in the format of the user's country.
 * The typed text stays as it is until the user leaves the field.
 * An old server sends no country format. Then the result is empty and the field works as before.
 */
export function useNumberInput({
  precision,
  step = 1,
  grouping = true,
}: NumberInputOptions = {}): Pick<
  InputNumberProps<number>,
  'decimalSeparator' | 'parser' | 'formatter'
> {
  const country = useCountry();
  return useMemo(() => {
    const { decimalMark, readNumber, writeNumber } = country ?? {};
    if (!decimalMark || !readNumber || !writeNumber) return {};
    const parse = (text: string | undefined) => readNumber(text ?? '', grouping);
    return {
      decimalSeparator: decimalMark,
      // antd passes the text on as it is, so long numbers keep every digit.
      parser: parse as unknown as (text: string | undefined) => number,
      formatter: (value, { userTyping, input }) => {
        const plain = String(value ?? '');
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
  }, [country, precision, step, grouping]);
}
