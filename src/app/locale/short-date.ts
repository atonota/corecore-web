/**
 * Short dates in the format of the user's country, for lists and tables.
 * Explicit calendar or digit preferences use the localized display formatter.
 */
import type { Formatter } from './format';

/**
 * Calendar day. Example: "12/27/2026" in the US.
 * Without a country it is the long date. An unparseable value is returned as is.
 */
export function shortDate(format: Formatter, value: string): string {
  const long = format.date(value);
  if (format.preferences.calendar || format.preferences.numberingSystem) return long;
  return (long !== value && format.country?.shortDate?.(value)) || long;
}

/**
 * Frappe datetime value as a short date and a time in the user's zone. Example: "12/27/2026 2:30 pm".
 * Without a country date pattern, explicit display preferences still apply.
 */
export function shortDateTime(format: Formatter, value: string): string {
  if (format.preferences.calendar || format.preferences.numberingSystem)
    return format.documentDateTime(value);
  const write = format.country?.shortDate;
  if (!write) return format.preferences.hourCycle ? format.documentDateTime(value) : value;
  const instant = format.parseDocumentDatetime(value);
  if (!instant) return value;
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
