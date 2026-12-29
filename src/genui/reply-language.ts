import { createContext, useContext } from 'react';

/** BCP 47 language of the reply the blocks belong to. `undefined` when the server reports none. */
export const ReplyLanguage = createContext<string | undefined>(undefined);

/** `lang` attribute for an element that holds only server text. Empty when the language is unknown. */
export function useReplyLang(): { lang?: string } {
  const lang = useContext(ReplyLanguage);
  return lang ? { lang } : {};
}
