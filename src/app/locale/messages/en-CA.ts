import { FALLBACK_LOCALE } from '../language';
import type { MessageKey } from './en-GB';
import { MACHINE_DRAFT, type VariantCatalog } from './variant';

/**
 * Canadian English (CW-P49). Only the rows that differ from `en-GB` are here.
 * Canadian English keeps `colour` and `centre`, but writes `-ize`. Example: `recognized`.
 */
export const enCA: VariantCatalog<MessageKey> = {
  root: FALLBACK_LOCALE,
  review: MACHINE_DRAFT,
  messages: {
    'genui.json.unknownBlock': 'This block was not recognized. Showing the raw data.',
    'languageDemo.spelling':
      'Spelling follows the English you chose. Example: colour, centre, organize.',
  },
};
