import { toTrustedHtml } from './sanitize.ts';

/**
 * Plain text of an HTML value (GV-2, AJA-2914).
 *
 * Places such as list cells show only the text of rich content. The HTML is first sanitised with the
 * allow list. The sanitiser removes script and style elements together with their content. Then the parser
 * drops the tags and turns codes such as `&amp;` into characters. The parser does not run scripts.
 * A Trusted Types object goes to the parser. So the browser does not report this write.
 */
export function htmlToPlainText(html: string): string {
  // The type definition accepts only text. The browser also accepts a TrustedHTML object.
  const clean = toTrustedHtml(html) as string;
  const body = new DOMParser().parseFromString(clean, 'text/html').body;
  return (body.textContent ?? '').replace(/\s+/g, ' ').trim();
}
