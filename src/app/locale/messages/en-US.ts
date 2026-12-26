import { FALLBACK_LOCALE } from '../language';
import type { MessageKey } from './en-GB';
import { MACHINE_DRAFT, type VariantCatalog } from './variant';

/**
 * American English (CW-P49). Only the rows that differ from `en-GB` are here.
 * Example: `colour` becomes `color`, `recognised` becomes `recognized`.
 * Names that are not translated stay as they are. Example: `AI Studio`.
 */
export const enUS: VariantCatalog<MessageKey> = {
  root: FALLBACK_LOCALE,
  review: MACHINE_DRAFT,
  messages: {
    'genui.json.unknownBlock': 'This block was not recognized. Showing the raw data.',
    'languageDemo.spelling':
      'Spelling follows the English you chose. Example: color, center, organize.',
  },
};
