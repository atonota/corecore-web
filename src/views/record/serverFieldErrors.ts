import { localeBundle } from '@/app/locale';

import { isLayoutBreakFieldType } from './layout';
import { formatRecordMessage } from './messages';
import type { DocField, DocTypeMeta, RecordLocale } from './types';

/** Input from a server validation error. See `RecordApiError`. */
export interface ServerValidationDetail {
  serverMessages?: readonly string[] | undefined;
  missingFields?: readonly string[] | undefined;
}

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

/** Does `label` appear in `message` as a whole phrase? Letters next to it do not count. */
function containsPhrase(message: string, label: string, intlLocale: string): boolean {
  const haystack = message.toLocaleLowerCase(intlLocale);
  const needle = label.toLocaleLowerCase(intlLocale);
  let from = 0;
  for (;;) {
    const at = haystack.indexOf(needle, from);
    if (at < 0) return false;
    const before = at > 0 ? haystack.charAt(at - 1) : '';
    const after = haystack.charAt(at + needle.length);
    if (!LETTER_OR_DIGIT.test(before) && !LETTER_OR_DIGIT.test(after)) return true;
    from = at + 1;
  }
}

/**
 * Maps a Frappe validation error to form fields (G-71).
 *
 * 1. MandatoryError field names map directly. The text is the usual "required" message.
 * 2. Each server message maps to the field whose label it names. The longest label wins.
 *    When two different fields share that label, the message stays general. A wrong field is worse
 *    than no field.
 *
 * Messages that name no field are not returned. The form shows them in its general error area.
 */
export function mapServerFieldErrors(
  meta: DocTypeMeta,
  detail: ServerValidationDetail,
  locale: RecordLocale,
): Record<string, string> {
  const fields = meta.schema.fields.filter(
    (field) => !isLayoutBreakFieldType(field.fieldtype) && field.hidden !== true,
  );
  const byName = new Map(fields.map((field) => [field.fieldname, field]));
  const errors: Record<string, string> = {};
  const intlLocale = localeBundle(locale).intl;

  for (const fieldname of detail.missingFields ?? []) {
    const field = byName.get(fieldname);
    if (!field || errors[fieldname]) continue;
    errors[fieldname] = formatRecordMessage(locale, 'validationRequired', {
      label: field.label?.trim() || field.fieldname,
    });
  }

  for (const message of detail.serverMessages ?? []) {
    let best: DocField | undefined;
    let bestLength = 0;
    let tie = false;
    for (const field of fields) {
      const label = field.label?.trim();
      if (!label || label.length < 2 || !containsPhrase(message, label, intlLocale)) continue;
      if (label.length > bestLength) {
        best = field;
        bestLength = label.length;
        tie = false;
      } else if (label.length === bestLength) {
        tie = true;
      }
    }
    if (best && !tie && !errors[best.fieldname]) {
      errors[best.fieldname] = message;
    }
  }

  return errors;
}
