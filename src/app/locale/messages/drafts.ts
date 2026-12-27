import { deDE } from './de-DE';
import { esES } from './es-ES';
import { frFR } from './fr-FR';
import { itIT } from './it-IT';
import type { DraftCatalog } from './review';

/**
 * Draft catalogues (CW-P50). The key is the locale tag. The tag is also the catalogue name.
 * This file is the only place that names a draft catalogue's tag. The hard-coded locale gate allows it.
 * A person has not reviewed these catalogues yet. Each one carries the `machine-draft` mark.
 */
export const DRAFT_CATALOGS: Readonly<Record<string, DraftCatalog>> = {
  'de-DE': deDE,
  'fr-FR': frFR,
  'it-IT': itIT,
  'es-ES': esES,
};

/** True when the locale tag has its own draft catalogue. Example: `de-DE`. */
export function hasDraftCatalog(locale: string): boolean {
  return Object.hasOwn(DRAFT_CATALOGS, locale);
}
