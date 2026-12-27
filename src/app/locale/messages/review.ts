import type { Catalog } from './format-message';

/**
 * Review state of a draft catalogue (CW-P51).
 * `machine-draft`: draft translation awaiting human review.
 */
export type ReviewStatus = 'machine-draft';

export interface CatalogReview {
  readonly status: ReviewStatus;
  /** Reviewer note in Turkish, the project's working language. */
  readonly note: string;
}

/** Review mark carried by every machine-written draft catalogue. */
export const MACHINE_DRAFT: CatalogReview = {
  status: 'machine-draft',
  note: 'makine taslağı, insan incelemesi bekler',
};

/**
 * A complete message catalogue paired with its review mark.
 * The review mark applies to every entry, critical messages included.
 */
export interface DraftCatalog<K extends string> {
  readonly review: CatalogReview;
  readonly messages: Readonly<Record<K, string>> & Catalog<K>;
}
