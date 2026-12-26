import { FALLBACK_LOCALE } from '../language';
import type { MessageKey } from './en-GB';
import { MACHINE_DRAFT, type VariantCatalog } from './variant';

/**
 * Australian English (CW-P49). Only the rows that differ from `en-GB` are here.
 * Today no row differs: Australian English also writes `colour`, `centre` and `recognised`.
 * So every text comes from `en-GB`. Add a row only for a real difference.
 */
export const enAU: VariantCatalog<MessageKey> = {
  root: FALLBACK_LOCALE,
  review: MACHINE_DRAFT,
  messages: {},
};
