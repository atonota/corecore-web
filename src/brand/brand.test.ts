// The panel reads its name, colours and logo at start-up (AJA-4625, decision 0024 section 4).
import { describe, expect, it, vi } from 'vitest';

import { brandAssetUrl, brandText, getBrand, loadBrand, parseBrand, setBrand, type Brand } from '.';

const sample: Brand = {
  schema: 'brand/v1',
  appName: 'Ornek Uygulama',
  productName: 'Ornek Giris',
  tokens: {
    schema: 'brand-tokens/v1',
    color: {
      primary: '#e3a33b',
      primaryHover: '#e8ae4f',
      primaryActive: '#ecb963',
      accent: { light: '#7a4d06', dark: '#e3a33b' },
    },
    font: { family: 'Outfit' },
  },
  files: { logo: 'logo.svg', favicon: 'favicon.svg' },
};

describe('brand', () => {
  it('fills the {brand} gap', () => {
    expect(brandText('Sign in with {brand}', 'Ornek Giris')).toBe('Sign in with Ornek Giris');
    expect(brandText('{brand} and {brand}', 'X')).toBe('X and X');
  });

  it('builds asset paths under the base path', () => {
    expect(brandAssetUrl('/panel/', 'logo.svg')).toBe('/panel/brand/logo.svg');
  });

  it('rejects a document without names or with an invalid colour', () => {
    expect(() => parseBrand({ ...sample, appName: '' })).toThrow(/appName/);
    const bad = structuredClone(sample);
    bad.tokens.color.primary = 'url(x)';
    expect(() => parseBrand(bad)).toThrow(/color/);
    expect(() => parseBrand({ ...sample, files: { logo: '../x.svg' } })).toThrow(/files/);
  });

  it('loads brand.json, sets the title and the tab icon', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(sample), { status: 200 }));
    const doc = document.implementation.createHTMLDocument('');
    const brand = await loadBrand({ fetch: fetchMock, baseUrl: '/panel/', document: doc });
    expect(fetchMock).toHaveBeenCalledWith('/panel/brand/brand.json', {
      credentials: 'same-origin',
    });
    expect(brand.appName).toBe('Ornek Uygulama');
    expect(getBrand()).toBe(brand);
    expect(doc.title).toBe('Ornek Uygulama');
    const icon = doc.head.querySelector('link[rel="icon"]');
    expect(icon?.getAttribute('href')).toBe('/panel/brand/favicon.svg');
    expect(icon?.getAttribute('type')).toBe('image/svg+xml');
  });

  it('fails clearly when the server has no brand', async () => {
    const fetchMock = vi.fn(async () => new Response('Not found', { status: 404 }));
    await expect(
      loadBrand({
        fetch: fetchMock,
        baseUrl: '/',
        document: document.implementation.createHTMLDocument(''),
      }),
    ).rejects.toThrow(/brand.json/);
  });

  it('ready does not fetch again when the brand is already set', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const ready = await import('./ready');
    expect(ready.brand).toBe(getBrand());
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('setBrand replaces the current brand', () => {
    const before = getBrand();
    setBrand(sample);
    expect(getBrand().productName).toBe('Ornek Giris');
    setBrand(before);
  });
});
