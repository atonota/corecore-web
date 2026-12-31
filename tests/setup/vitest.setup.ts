import '@testing-library/jest-dom/vitest';

import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

import { preloadLocaleBundles } from '@/app/locale/locale-map';
import { preloadBundledCatalogs, resetRuntimeCatalogOverrides } from '@/app/locale/messages';

// Pre-warm bundled catalogues in Vitest so synchronous unit tests render translated text immediately,
// while browser builds keep each language catalogue in its own dynamic chunk.
await preloadBundledCatalogs();
// The antd and Day.js files of every tag are separate chunks too (CW-P6).
await preloadLocaleBundles();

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
  resetRuntimeCatalogOverrides();
});
