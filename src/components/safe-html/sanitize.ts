import DOMPurify, { type Config } from 'dompurify';

/**
 * The single HTML sanitiser (GV-2, AJA-2283).
 *
 * HTML from outside is sanitised only with this allow list. Elements and attributes not on the list are removed.
 * Script, style, form, embedded frame, SVG and MathML are not on the list. Event attributes (`on...`) are not either.
 * Extending the list is a security decision. For a new element, first add a sample to the harmful content test.
 */
const CONFIG = {
  ALLOWED_TAGS: [
    'a',
    'abbr',
    'b',
    'blockquote',
    'br',
    'caption',
    'code',
    'del',
    'em',
    'h2',
    'h3',
    'h4',
    'hr',
    'i',
    'li',
    'ol',
    'p',
    'pre',
    's',
    'span',
    'strong',
    'sub',
    'sup',
    'table',
    'tbody',
    'td',
    'th',
    'thead',
    'tr',
    'u',
    'ul',
  ],
  ALLOWED_ATTR: ['href', 'title', 'colspan', 'rowspan', 'scope', 'target'],
  // Allowed URL types are only web, email and phone. `javascript:` and `data:` are removed.
  // DOMPurify also checks non-URL attributes with this pattern. So a value without a scheme also passes.
  // For example, `title` text, `/path` and `_blank` pass. The pattern is a narrower form of the DOMPurify default.
  ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
} satisfies Config;

/** A separate instance is created so the shared DOMPurify instance is not changed. */
const purifier = DOMPurify(window);

purifier.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName !== 'A' || !node.hasAttribute('target')) return;
  // A new tab can only be `_blank`. The opened page cannot reach this window.
  if (node.getAttribute('target') === '_blank') {
    node.setAttribute('rel', 'noopener noreferrer');
  } else {
    node.removeAttribute('target');
  }
});

/** Sanitises HTML with the allow list and returns text. */
export function sanitizeHtml(dirty: string): string {
  return purifier.sanitize(dirty, CONFIG);
}

/**
 * Trusted Types policy. If the browser supports it, only the output of this policy goes to HTML sinks.
 * The header is in report mode for now (`vite/security-headers.ts`). If the browser does not support it,
 * clean text is returned.
 */
interface TrustedTypesFactory {
  createPolicy(
    name: string,
    rules: { createHTML: (input: string) => string },
  ): { createHTML: (input: string) => TrustedHTML };
}

const factory = (window as Window & { trustedTypes?: TrustedTypesFactory }).trustedTypes;
const policy = factory?.createPolicy('atonota-safe-html', {
  createHTML: sanitizeHtml,
});

/** Returns sanitised HTML as a Trusted Types object when available. */
export function toTrustedHtml(dirty: string): TrustedHTML | string {
  return policy ? policy.createHTML(dirty) : sanitizeHtml(dirty);
}
