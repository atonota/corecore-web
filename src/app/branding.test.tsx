// The visible names come from the brand folder (AJA-4625, decision 0024 section 3.2).
// The test reads the brand; it does not expect the owner's current values.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { brandDocument, readBrand } from '../../scripts/brand.mjs';
import { getBrand, setBrand, type Brand } from '@/brand';
import { LoginScreen } from '../auth/LoginScreen';
import loginMessages from '../auth/messages.json';
import productMessages from '../auth/product/messages.json';
import { WorkspaceIdentity } from '../shell/header/WorkspaceIdentity';

const ROOT = join(import.meta.dirname, '..', '..');
const example = brandDocument(readBrand(join(ROOT, 'examples', 'brand')));

function withBrand(brand: Brand, run: () => void) {
  const before = getBrand();
  setBrand(brand);
  try {
    run();
  } finally {
    setBrand(before);
  }
}

describe('Kullanıcının gördüğü ürün adı', () => {
  it.each([
    'index.html',
    'src/shell/harness/index.html',
    'src/views/collection/preview/index.html',
    'src/views/record/harness/index.html',
  ])('%s sayfasında marka adı yazılı değildir', (path) => {
    const source = readFileSync(join(ROOT, path), 'utf8').toLowerCase();
    const own = getBrand();
    expect(source).not.toContain(own.appName.toLowerCase());
    expect(source).not.toContain(own.productName.toLowerCase());
  });

  it('index.html sayfasının başlığı boştur; başlığı marka belirler', () => {
    const source = readFileSync(join(ROOT, 'index.html'), 'utf8');
    expect(source.match(/<title>([^<]*)<\/title>/)?.[1]).toBe('');
  });

  it('üst çubuk uygulama adını markadan alır', () => {
    withBrand(example, () => {
      render(<WorkspaceIdentity environment="example" mode="ask" />);
      expect(screen.getByText(example.appName, { exact: true })).toBeVisible();
      // The example brand has a logo file. It is shown as an image, never inlined.
      const logo = document.querySelector('.shell-logo img');
      expect(logo?.getAttribute('src')).toBe(`${import.meta.env.BASE_URL}brand/logo.svg`);
    });
  });

  it('logo dosyası yoksa uygulama adının ilk harfi görünür', () => {
    withBrand({ ...example, files: {} }, () => {
      render(<WorkspaceIdentity environment="example" mode="ask" />);
      expect(document.querySelector('.shell-logo')?.textContent).toBe('O');
      expect(document.querySelector('.shell-logo img')).toBeNull();
    });
  });

  it('giriş düğmesi ve bağlantı kimlik ürününün adını markadan alır', () => {
    withBrand(example, () => {
      render(<LoginScreen onSignIn={() => undefined} />);
      expect(
        screen.getByRole('button', { name: `${example.productName} ile oturum aç` }),
      ).toBeVisible();
      expect(screen.getByRole('link', { name: `${example.productName} nedir?` })).toBeVisible();
    });
  });

  it('çevirilerde marka adı yazılı değildir; {brand} boşluğu kullanılır', () => {
    const own = getBrand();
    for (const language of ['en', 'tr'] as const) {
      const text = JSON.stringify([
        loginMessages[language],
        productMessages[language],
      ]).toLowerCase();
      expect(text).not.toContain(own.productName.toLowerCase());
      expect(text).not.toContain(own.appName.toLowerCase());
      expect(loginMessages[language].login_button).toContain('{brand}');
      expect(productMessages[language].title).toBe('{brand}');
    }
  });
});
