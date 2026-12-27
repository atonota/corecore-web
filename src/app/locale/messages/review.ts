import type { MessageKey } from './en-GB';

/**
 * Review status of a catalogue (CW-P50).
 * `machine-draft`: the agent wrote the text as a draft. A person has not reviewed it yet.
 */
export type ReviewStatus = 'machine-draft';

export interface CatalogReview {
  readonly status: ReviewStatus;
  /** A short note for the reviewer. */
  readonly note: string;
}

/** The mark of a draft catalogue. Every row of the catalogue carries it, critical rows too. */
export const MACHINE_DRAFT: CatalogReview = Object.freeze({
  status: 'machine-draft',
  note: 'makine taslağı, insan incelemesi bekler',
});

/**
 * A draft catalogue. It holds every key of the source catalogue.
 * The type makes a missing key a compile error.
 */
export interface DraftCatalog {
  readonly review: CatalogReview;
  readonly messages: Readonly<Record<MessageKey, string>>;
}

/** The text file of a draft language. The loader in `drafts.ts` adds the review mark. */
export type DraftText = Omit<DraftCatalog, 'review'>;
