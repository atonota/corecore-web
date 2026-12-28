import { expect, it, vi } from 'vitest';

it.each(['tr', 'en-GB'])('loads module text only after sign-in for %s', async (locale) => {
  vi.resetModules();
  const { loadBundledCatalog, isCatalogReady } = await import('./index');
  const initial = await loadBundledCatalog(locale, false);
  expect(initial?.['localeDemo.title']).toBeTruthy();
  expect(initial?.['modules.users.userList']).toBeUndefined();
  expect(isCatalogReady(locale)).toBe(false);
  const full = await loadBundledCatalog(locale);
  expect(full?.['modules.users.userList']).toBe(
    locale === 'tr' ? 'Kullanıcı listesi' : 'User list',
  );
  expect(isCatalogReady(locale)).toBe(true);
});
