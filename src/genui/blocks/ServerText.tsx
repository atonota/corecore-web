import type { ReactNode } from 'react';

import { useReplyLang } from '../reply-language';

/**
 * Text the server wrote in the reply's language (WCAG 3.1.2).
 * UI texts around it keep the UI language. Without a reported language the text stays as is.
 * Not for names, codes, source titles or typed words: the server does not report their language.
 */
export function ServerText({ children }: { children: ReactNode }) {
  const mark = useReplyLang();
  return mark.lang ? <span {...mark}>{children}</span> : <>{children}</>;
}
