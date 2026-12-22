import '@testing-library/jest-dom/vitest';

import { cleanup } from '@testing-library/react';
import { join } from 'node:path';
import { afterEach } from 'vitest';

import { brandDocument, readBrand } from '../../scripts/brand.mjs';
import { setBrand } from '../../src/brand';

// The panel reads the brand at start-up (src/brand). Tests use the repository brand folder.
setBrand(brandDocument(readBrand(join(import.meta.dirname, '..', '..', 'brand'))));

// antd components need matchMedia in jsdom.
if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
  window.matchMedia = (query: string): MediaQueryList => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  });
}

afterEach(() => {
  cleanup();
});
