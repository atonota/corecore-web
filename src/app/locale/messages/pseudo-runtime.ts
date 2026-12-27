import { formatMessage, type MessageValues } from './format-message';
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
 * Messages are formatted with the source locale's rules: the plural forms are the source's forms.
 */
export function startPseudoLocale<K extends string>(options: {
  mode: string | undefined;
  source: Readonly<Record<K, string>>;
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
  const catalog = pseudoCatalog(options.source, locale.kind);
  return {
    locale,
    translate: (key, values) => formatMessage(options.sourceLocale, catalog[key] ?? key, values),
  };
}
