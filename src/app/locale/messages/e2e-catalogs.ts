import { matchLocale } from '../language';
import type { Catalog } from './format-message';
import type { MessageKey } from './en-GB';

/**
 * Keys the `fi-FI` test catalogue leaves out (CW-P20-A). The help panel shows all three.
 * A browser test opens the help panel in `fi-FI` and expects exactly these keys in the record.
 */
export const E2E_FI_MISSING: readonly MessageKey[] = [
  'controls.switch.status.on',
  'controls.switch.status.off',
  'help.translationReport.action',
];

/**
 * Test catalogues of the e2e build. The product build does not include this file:
 * the only caller reads it behind `import.meta.env.MODE === 'e2e'`.
 * The `fi-FI` catalogue copies the source text and leaves out three keys.
 * So the missing key counter can be tested with a known number of keys.
 */
export function e2eCatalogs(
  source: Readonly<Record<MessageKey, string>>,
): Record<string, Catalog<MessageKey>> {
  const fi = Object.fromEntries(
    Object.entries(source).filter(([key]) => !E2E_FI_MISSING.includes(key as MessageKey)),
  ) as Catalog<MessageKey>;
  // The tag comes from the language list, so it is the same tag the language button chooses.
  const tag = matchLocale('fi');
  return tag ? { [tag]: fi } : {};
}
