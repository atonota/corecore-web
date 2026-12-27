import { localeBundle, translate, type MessageKey, type MessageValues } from '@/app/locale';

import type { RecordLocale } from './types';

/**
 * Text of the record view (CW-P5). The text lives in the shared catalogue:
 * `src/app/locale/messages/en-GB.ts` is the English source and `tr.ts` is the Turkish translation.
 * The record keys start with `record.`. A missing translation shows the en-GB text.
 * Counted text uses the shared ICU plural format. Example: `{count, plural, one {# unsaved change} other {# unsaved changes}}`.
 */
type RecordCatalogKey = Extract<MessageKey, `record.${string}`>;

export type RecordMessageKey = RecordCatalogKey extends `record.${infer Key}` ? Key : never;

export function formatRecordMessage(
  locale: RecordLocale,
  key: RecordMessageKey,
  params?: MessageValues,
): string {
  return translate(locale, `record.${key}`, params);
}

export function formatRecordInteger(locale: RecordLocale, value: number): string {
  // The formatting locale comes from the locale mapping file (IC-13).
  return new Intl.NumberFormat(localeBundle(locale).intl, { maximumFractionDigits: 0 }).format(
    value,
  );
}
