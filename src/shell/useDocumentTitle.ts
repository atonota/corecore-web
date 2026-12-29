import { useEffect } from 'react';

/**
 * Puts the page name before the product name in the browser tab. Example: `Quotation - corecore`.
 * The product name comes from the HTML page. It returns when the page closes.
 * `null`: another part of the page names the tab. Example: the list beside an open record.
 */
export function useDocumentTitle(name: string | null): void {
  useEffect(() => {
    if (name === null) return undefined;
    const product = document.title;
    document.title = `${name} - ${product}`;
    return () => {
      document.title = product;
    };
  }, [name]);
}
