import { createElement, type HTMLAttributes, type ReactNode } from 'react';

import { useContentLang } from './language-context';

/**
 * Wraps record text written in the content language (CW-P9).
 * If the content language differs from the UI language, the element gets `lang`.
 * Screen readers then read the text with the right voice. Example: UI `en-GB`, content `de` gives `lang="de"`.
 */
export function ContentText({
  as = 'span',
  children,
  ...rest
}: { as?: 'span' | 'p' | 'div'; children: ReactNode } & HTMLAttributes<HTMLElement>) {
  const lang = useContentLang();
  return createElement(as, lang ? { ...rest, lang } : rest, children);
}
