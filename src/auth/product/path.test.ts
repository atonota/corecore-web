import { afterEach, describe, expect, it, vi } from 'vitest';

const RETIRED = 'de ru fr es it pt nl pl uk ar ja ko zh hi'.split(' ');

/** `APP_BASE` is read when the module loads, so each base needs a fresh module. */
async function pathModule(base: string) {
  vi.resetModules();
  vi.stubEnv('BASE_URL', base);
  return import('./path');
}

afterEach(() => vi.unstubAllEnvs());

describe.each(['/', '/panel/'])('retired product addresses under %s', (base) => {
  it.each(RETIRED)('%s goes to the English product page', async (prefix) => {
    const { retiredProductRedirect } = await pathModule(base);
    for (const tail of ['', '/', '/atonota-login', '/atonota-login/']) {
      const pathname = `${base}${prefix}${tail}`;
      expect(retiredProductRedirect({ pathname, search: '', hash: '' }), pathname).toBe(
        `${base}en-gb/`,
      );
    }
  });

  it('keeps the query and the fragment', async () => {
    const { retiredProductRedirect } = await pathModule(base);
    expect(
      retiredProductRedirect({
        pathname: `${base}de/`,
        search: '?utm_source=a&q=%C3%BC',
        hash: '#product-pricing',
      }),
    ).toBe(`${base}en-gb/?utm_source=a&q=%C3%BC#product-pricing`);
  });

  it.each([
    '',
    'tr/',
    'en-gb/',
    'en-gb/atonota-login',
    'atonota-login',
    'account',
    'settings',
    'settings/branding',
    'panel/ai',
    'it/Asset',
    'de/atonota-login/x',
    'de-de/',
    'design',
    'sv/',
  ])('leaves "%s" alone', async (path) => {
    const { retiredProductRedirect } = await pathModule(base);
    expect(retiredProductRedirect({ pathname: base + path, search: '', hash: '' })).toBeUndefined();
  });

  it('is no longer a product page of its own', async () => {
    const { productTag } = await pathModule(base);
    expect(RETIRED.map((prefix) => productTag(`/${prefix}/`)).filter(Boolean)).toEqual([]);
    expect(productTag('/tr/')).toBe('tr-TR');
    expect(productTag('/en-gb/atonota-login')).toBe('en-GB');
  });
});
