/**
 * Short dates in the format of the user's country, for lists and tables.
 * The digits are Latin and the calendar is Gregorian in every browser.
 */
import type { Formatter } from './format';

/**
 * Calendar day. Example: "12/27/2026" in the US.
 * Without a country it is the long date. An unparseable value is returned as is.
 */
export function shortDate(format: Formatter, value: string): string {
  const long = format.date(value);
  return (long !== value && format.country?.shortDate?.(value)) || long;
}

/**
 * Frappe datetime value as a short date and a time in the user's zone. Example: "12/27/2026 2:30 pm".
 * Without a country the value is returned as is, so the screen keeps the text it had.
 */
export function shortDateTime(format: Formatter, value: string): string {
  const instant = format.parseDocumentDatetime(value);
  const write = format.country?.shortDate;
  if (!instant || !write) return value;
  const parts = new Intl.DateTimeFormat(undefined, {
    ...(format.timeZone && { timeZone: format.timeZone }),
    calendar: 'gregory',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const [year, month, day] = ['year', 'month', 'day'].map(
    (type) => parts.find((part) => part.type === type)?.value,
  );
  return `${write(`${year}-${month}-${day}`)} ${format.documentTime(value)}`;
}
