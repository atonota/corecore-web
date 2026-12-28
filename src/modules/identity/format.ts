/**
 * The only place that formats the usage numbers and the month. The locale comes from the shared
 * `useFormat()` helper; nothing here depends on a language. Replace this body to use a new helper.
 */
import { useFormat } from '@/app/locale';

export function useUsageFormat() {
  const { number, intl } = useFormat();
  return {
    count: (value: number) => number(value),
    /** One person or more. The two texts have a `{count}` place. */
    people: (value: number, texts: { one: string; other: string }) =>
      (new Intl.PluralRules(intl).select(value) === 'one' ? texts.one : texts.other).replace(
        '{count}',
        number(value),
      ),
    /** Calendar month. Example: `2026-12` -> "December 2026". The client has checked the value. */
    month: (value: string) =>
      new Intl.DateTimeFormat(intl, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
        new Date(`${value}-01T00:00:00Z`),
      ),
  };
}
