import { messageArguments, type Catalog } from './format-message';

/**
 * Review state of a catalogue (CW-P49).
 * `machine-draft`: an agent wrote the text as a draft. A human has not reviewed it yet.
 */
export type ReviewStatus = 'machine-draft';

export interface CatalogReview {
  readonly status: ReviewStatus;
  /** Note for the reviewer. Written in Turkish, the project's working language. */
  readonly note: string;
}

/** The review mark of every machine-written draft catalogue. */
export const MACHINE_DRAFT: CatalogReview = {
  status: 'machine-draft',
  note: 'makine taslağı, insan incelemesi bekler',
};

/**
 * A regional variant of a root language (CW-P5, CW-P49). Example: `en-US` of `en-GB`.
 * `messages` holds only the rows written differently from the root catalogue.
 * A key missing here comes from the root catalogue. The review mark covers every row,
 * critical messages included.
 */
export interface VariantCatalog<K extends string> {
  readonly root: string;
  readonly review: CatalogReview;
  readonly messages: Catalog<K>;
}

export interface VariantProblem {
  key: string;
  reason: 'same-as-root' | 'not-in-root' | 'placeholders';
}

/**
 * Rows a variant must not hold. An empty result passes.
 * - `same-as-root`: the row is the same as the root row. Remove it from the variant.
 * - `not-in-root`: the key is not in the root catalogue.
 * - `placeholders`: the variables differ from the root row. Example: `{count}` became `{total}`.
 */
export function variantProblems(
  variant: VariantCatalog<string>,
  root: Catalog<string>,
): VariantProblem[] {
  const problems: VariantProblem[] = [];
  for (const key of Object.keys(variant.messages).sort()) {
    const message = variant.messages[key];
    const source = root[key];
    if (typeof source !== 'string') {
      problems.push({ key, reason: 'not-in-root' });
    } else if (message === source) {
      problems.push({ key, reason: 'same-as-root' });
    } else if (
      messageArguments(message ?? '')
        .sort()
        .join() !== messageArguments(source).sort().join()
    ) {
      problems.push({ key, reason: 'placeholders' });
    }
  }
  return problems;
}
