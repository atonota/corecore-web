import type { MessageKey } from './en-GB';
import type { Catalog } from './format-message';

/**
 * Demo lines of the target market catalogues (CW-P6). The translations come in a later job.
 * The demo lines show the inheritance on `/_demo/locale`. Only the demo build loads them (`DEMO_TEXT`).
 */
export const demoGerman: Catalog<MessageKey> = {
  'localeDemo.closes': 'Schließt',
  'localeDemo.language': 'Sprache',
};

/** `fr` has the label; `fr-CA` adds only its own difference. Other keys fall back to `fr`, then `en-GB`. */
export const demoFrench: Catalog<MessageKey> = { 'localeDemo.language': 'Langue' };
export const demoCanadianFrench: Catalog<MessageKey> = { 'localeDemo.due': 'Date d’échéance' };
