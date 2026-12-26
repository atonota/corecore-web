import '@testing-library/jest-dom/vitest';

import { cleanup } from '@testing-library/react';
import { afterEach, beforeAll } from 'vitest';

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

beforeAll(async () => {
  if (typeof window !== 'undefined') {
    const [{ default: dayjs }, { default: localeData }, { default: weekday }] = await Promise.all([
      import('dayjs'),
      import('dayjs/plugin/localeData'),
      import('dayjs/plugin/weekday'),
    ]);
    dayjs.extend(localeData);
    dayjs.extend(weekday);
    const { preloadAllLocaleBundles } = await import('@/app/locale/locale-map');
    await preloadAllLocaleBundles();
  }
}, 60_000);

afterEach(() => {
  cleanup();
});
