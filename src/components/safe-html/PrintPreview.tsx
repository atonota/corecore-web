import { useLayoutEffect, useRef } from 'react';

import { toTrustedHtml } from './sanitize.ts';

export interface PrintPreviewProps {
  /** Frame name read by screen readers. For example "Invoice preview". */
  title: string;
  /** Document to print. It is sanitised with the allow list before rendering. */
  html: string;
  className?: string;
}

/**
 * Print preview (GV-2, AJA-2283).
 *
 * The document opens in a frame with an empty `sandbox` attribute. This is the most restrictive mode.
 * Scripts, forms, popups and same-origin access are blocked. The document is also sanitised.
 * `srcdoc` is an HTML sink. React 18 converts this attribute to text.
 * So the value is written directly as a Trusted Types object.
 */
export function PrintPreview({ title, html, className }: PrintPreviewProps) {
  const frame = useRef<HTMLIFrameElement>(null);

  useLayoutEffect(() => {
    if (frame.current) {
      // The type definition accepts only text. The browser also accepts a TrustedHTML object.
      frame.current.srcdoc = toTrustedHtml(html) as string;
    }
  }, [html]);

  return <iframe ref={frame} className={className} title={title} sandbox="" />;
}
