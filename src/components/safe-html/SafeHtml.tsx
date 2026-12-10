import { useMemo } from 'react';

import { toTrustedHtml } from './sanitize.ts';

export interface SafeHtmlProps {
  /** HTML from outside. It is sanitised with the allow list before rendering. */
  html: string;
  className?: string;
}

/**
 * The only component in the front end that renders HTML (GV-2, AJA-2283).
 *
 * `dangerouslySetInnerHTML` appears only in this folder. The ESLint rule rejects any other file.
 * Do not use this component for plain text. React already renders text safely.
 */
export function SafeHtml({ html, className }: SafeHtmlProps) {
  const trusted = useMemo(() => toTrustedHtml(html), [html]);
  return <div className={className} dangerouslySetInnerHTML={{ __html: trusted }} />;
}
