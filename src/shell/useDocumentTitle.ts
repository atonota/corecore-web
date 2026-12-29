import { useEffect } from 'react';

/**
 * Puts the page name before the product name in the browser tab. Example: `Quotation - corecore`.
 * The product name comes from the HTML page. It returns when the page closes.
 */
export function useDocumentTitle(name: string): void {
  useEffect(() => {
    const product = document.title;
    document.title = `${name} - ${product}`;
    return () => {
      document.title = product;
    };
  }, [name]);
}
