import { MACHINE_DRAFT, type DraftCatalog, type DraftText } from './review';

/** Every draft file gets the mark here, so no draft can be loaded without it. */
const marked = (text: DraftText): DraftCatalog => ({ review: MACHINE_DRAFT, ...text });

/**
 * Per-language dynamic chunk loaders for draft catalogues (CW-P50, CW-P19).
 * The key is the locale tag. The tag is also the catalogue name.
 * This file is the only place that names a draft catalogue's tag. The hard-coded locale gate allows it.
 * Each draft catalogue loads in its own chunk so initial open downloads only the selected language.
 */
export const DRAFT_LOADERS: Readonly<Record<string, () => Promise<DraftCatalog>>> = {
  'de-DE': () => import('./de-DE').then((m) => marked(m.deDE)),
  'fr-FR': () => import('./fr-FR').then((m) => marked(m.frFR)),
  'it-IT': () => import('./it-IT').then((m) => marked(m.itIT)),
  'es-ES': () => import('./es-ES').then((m) => marked(m.esES)),
};

const loadedDraftCatalogs: Record<string, DraftCatalog> = {};

/**
 * Draft catalogues loaded in memory (CW-P50).
 * A person has not reviewed these catalogues yet. Each one carries the `machine-draft` mark.
 */
export const DRAFT_CATALOGS: Readonly<Record<string, DraftCatalog>> = loadedDraftCatalogs;

export function recordLoadedDraftCatalog(locale: string, catalog: DraftCatalog): void {
  loadedDraftCatalogs[locale] = catalog;
}

/** True when the locale tag has its own draft catalogue. Example: `de-DE`. */
export function hasDraftCatalog(locale: string): boolean {
  return Object.hasOwn(DRAFT_LOADERS, locale);
}
