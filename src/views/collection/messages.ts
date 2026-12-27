import {
  translate,
  useMessage,
  type AppLanguage,
  type MessageKey,
  type MessageValues,
} from '@/app/locale';

/**
 * Text of the list view (IC-10, CW-P5). The text lives in the shared catalogue:
 * `src/app/locale/messages/en-GB.ts` is the English source and `tr.ts` is the Turkish translation.
 * The list keys start with `collection.`. A missing translation shows the en-GB text.
 *
 * Counted text uses the shared ICU plural format (IC-11).
 * Example: `{count, plural, one {# record} other {# records}}`.
 */
export type CollectionMessageKey = Extract<MessageKey, `collection.${string}`>;

/** Translator of the list view. Helpers that build screen text take it as a parameter. */
export type CollectionText = (key: CollectionMessageKey, params?: MessageValues) => string;

export function formatCollectionMessage(
  language: AppLanguage,
  key: CollectionMessageKey,
  params?: MessageValues,
): string {
  return translate(language, key, params);
}

/** The component takes its text in the user's language. The language comes from the language context (IC-12). */
export function useCollectionText(): CollectionText {
  return useMessage();
}
