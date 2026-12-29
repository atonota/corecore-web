import { localeBundle } from './locale-map';
import { translate, type MessageKey } from './messages';
import { writeActiveNumber } from './number-format';

/** Limits of a number field. */
export interface NumberRule {
  min?: number | undefined;
  max?: number | undefined;
  /** Most digits after the decimal mark. */
  precision?: number | undefined;
  /** Text key of the name in the error, if it is not the name of the form field. Example: Latitude. */
  labelKey?: MessageKey | undefined;
}

export type NumberProblem = Extract<
  MessageKey,
  | 'record.validationDigits'
  | 'record.validationInteger'
  | 'record.validationNonNegative'
  | 'record.validationNumber'
  | 'record.validationPair'
  | 'record.validationRange'
  | 'record.validationTooLong'
>;

/**
 * Text in a number field that is not a clear number in the user's country, or that breaks a limit.
 * Examples: `1,2345` in the US, `-5` where the number cannot be negative.
 * The form holds it in place of a number, so the text stays in the field and the form is not saved.
 */
export class UnreadNumber {
  constructor(
    readonly text: string,
    readonly problem: NumberProblem,
    readonly rule: NumberRule = {},
    /** `true` once the user left the field or pressed Enter. Only then the field shows the error. */
    readonly settled = false,
  ) {}

  /** Error with an example in the user's number format. */
  message(locale: Parameters<typeof translate>[0], fieldLabel: string): string {
    const { problem, rule } = this;
    const { min, max, precision: digits = 2 } = rule;
    const label = rule.labelKey ? translate(locale, rule.labelKey) : fieldLabel;
    const write = (value: number, options?: Intl.NumberFormatOptions) =>
      writeActiveNumber(localeBundle(locale).intl, value, options);
    const error = translate(locale, problem, {
      label,
      digits,
      min: write(min ?? 0),
      max: write(max ?? 0),
    });
    if (!/(?:Digits|Integer|Number)$/.test(problem)) return error;
    const example = write(digits ? 1234.56 : 1234, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    return `${error} ${translate(locale, 'record.validationExample', { example })}`;
  }

  /** The text never goes to the server: `JSON.stringify` leaves the key out. */
  toJSON(): undefined {
    return undefined;
  }
}
