/**
 * Writes a number in the UI language, or with the marks of the user's country if they are known.
 * The country's own code is in `country-formats.ts`. The first page does not download it.
 */
import type { CountryRules } from './country-formats';

export const writeNumber = (
  intl: string,
  value: number,
  options?: Intl.NumberFormatOptions,
  country?: CountryRules | null,
): string =>
  country?.writeNumber?.(intl, value, options) ??
  new Intl.NumberFormat(intl, options).format(value);

/** Country of the open screen. The language provider keeps it current, like the Day.js locale. */
let active: CountryRules | null | undefined;

export function setActiveCountry(country: CountryRules | null | undefined): void {
  active = country;
}

/** `writeNumber` for code outside the React hooks. Example: the `#` of a counted message. */
export const writeActiveNumber = (
  intl: string,
  value: number,
  options?: Intl.NumberFormatOptions,
): string => writeNumber(intl, value, options, active);
