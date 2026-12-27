import { formatMessage, type Catalog, type MessageValues } from './format-message';
import {
  applyPseudoDocument,
  PSEUDO_LOCALES,
  pseudoCatalog,
  readPseudoChoice,
  type PseudoLocale,
} from './pseudo';

export interface ActivePseudo<K extends string> {
  readonly locale: PseudoLocale;
  translate(key: K, values?: MessageValues): string;
}

/** Matches a raw language value against the pseudo locales. Used only in test and e2e builds. */
export function matchPseudoLocale(raw: string | null | undefined): PseudoLocale | null {
  const code = (raw ?? '').trim().toLowerCase();
  if (!code) return null;
  return Object.values(PSEUDO_LOCALES).find((locale) => locale.tag.toLowerCase() === code) ?? null;
}

/**
 * Starts the pseudo locale in the browser (IC-15, AJA-4042). Returns `null` when it is not asked for.
 * `messages/index.ts` calls this only in the test build. The call sits behind a build-time constant,
 * so the production bundle has neither this file nor `pseudo.ts`. Test: `pseudo-build.node.test.ts`.
 *
 * The source catalogue is loaded via `loadSource` only when a pseudo locale is actually active, so
 * `en-GB` stays in its own lazy chunk on normal screens.
 */
export function startPseudoLocale<K extends string>(options: {
  mode: string | undefined;
  source?: Readonly<Record<K, string>> | undefined;
  loadSource?: (() => Promise<Catalog<K>>) | undefined;
  onReady?: (() => void) | undefined;
  sourceLocale: string;
}): ActivePseudo<K> | null {
  if (typeof window === 'undefined') return null;
  const locale = readPseudoChoice({
    mode: options.mode,
    search: window.location.search,
    storage: window.sessionStorage,
  });
  if (!locale) return null;
  applyPseudoDocument(document, locale);
  let catalog: Record<string, string> | null = options.source
    ? pseudoCatalog(options.source, locale.kind)
    : null;
  if (!catalog && options.loadSource) {
    void options.loadSource().then((loaded) => {
      const full: Record<string, string> = {};
      for (const [k, v] of Object.entries(loaded)) {
        if (typeof v === 'string') full[k] = v;
      }
      catalog = pseudoCatalog(full as Record<K, string>, locale.kind);
      options.onReady?.();
    });
  }
  return {
    locale,
    translate: (key, values) =>
      catalog ? formatMessage(options.sourceLocale, catalog[key] ?? key, values) : key,
  };
}
