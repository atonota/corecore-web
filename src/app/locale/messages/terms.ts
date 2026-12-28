import type { Catalog } from './format-message';

/**
 * Do-not-translate names (CW-P23). Example: the product name "corecore".
 * The list comes from the backend glossary (CC-P297). `npm run contracts:sync` copies it to
 * `contracts/glossary.json`. Expected shape:
 * `{ "terms": [{ "term": "corecore", "do_not_translate": true }] }`.
 *
 * Rule: when the source message has a name, every catalogue writes the name exactly the same.
 * A transliterated name (for example Cyrillic) fails `npm test` (`cw_p23.node.test.ts`).
 */
export function readGlossaryTerms(glossary: unknown): string[] {
  const terms = (glossary as { terms?: unknown } | null)?.terms;
  if (!Array.isArray(terms)) throw new Error('Glossary has no "terms" list.');
  return terms.flatMap((entry: unknown, index) => {
    const { term, do_not_translate: keep } = (entry ?? {}) as Record<string, unknown>;
    if (typeof term !== 'string' || term.trim() === '')
      throw new Error(`Glossary term ${index} has no "term" text.`);
    return keep === true ? [term] : [];
  });
}

export interface TermViolation {
  catalog: string;
  key: string;
  term: string;
  message: string;
}

/** Every translation that drops or changes a do-not-translate name found in the source. */
export function doNotTranslateViolations(
  catalogs: Readonly<Record<string, Catalog<string>>>,
  source: Catalog<string>,
  terms: readonly string[],
): TermViolation[] {
  const hits: TermViolation[] = [];
  for (const [catalog, messages] of Object.entries(catalogs)) {
    if (messages === source) continue;
    for (const [key, message] of Object.entries(messages)) {
      const original = source[key];
      if (message === undefined || original === undefined) continue;
      for (const term of terms)
        if (original.includes(term) && !message.includes(term))
          hits.push({ catalog, key, term, message });
    }
  }
  return hits;
}
