export interface MessageMetadata {
  /** Where the text appears on screen and any grammar or placeholder guidance for the translator. */
  readonly context: string;
  /** Maximum number of perceived characters (grapheme clusters) allowed in the UI slot. */
  readonly maxLength: number;
}

/**
 * Translator metadata (CW-P21). Context notes and character budgets come from the server
 * translation records (CC-P298, CC-P304) with the session. The client keeps only the default.
 */

/** Context note used when the server does not describe a key. */
export const DEFAULT_CONTEXT_NOTE =
  'Interface text. Keep the meaning, the tone and every placeholder in braces.';

/**
 * Default budget for a key without a written limit: the source length plus half, at least 12.
 * The server metadata (CC-P298, CC-P304) replaces it when it gives a limit.
 */
export function defaultMetadata(sourceText: string): MessageMetadata {
  const length = Array.from(sourceText).length;
  return { context: DEFAULT_CONTEXT_NOTE, maxLength: Math.max(12, Math.ceil(length * 1.5)) };
}
