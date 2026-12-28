// CW-P26: density profile as a user setting, with the server's regional suggestion.
// The profile changes only the spacing tokens. Touch area and text size stay the same.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { act, render, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { DENSITY_STORAGE_KEY } from '@/app/density';
import { readBootLocale } from '@/app/locale/market';
import { Root } from '@/app/Root';
import { createPlatformSession } from '@/auth';
import { SAMPLE_CSRF_TOKEN, sampleBootstrap, sampleLocaleFormats } from '@/mocks/fixtures';
import { resetMockState } from '@/mocks/handlers';
import { mockServer } from '@/mocks/node';

import { buildDesignCss, rootVariables } from './css-variables';
import {
  DENSITY_ATTR,
  densityComponentSize,
  densityCss,
  densityVariables,
  resolveDensity,
} from './density';
import { space } from './tokens';

const SITE = 'https://kiraci.example.test';

function session() {
  return createPlatformSession({
    env: { VITE_SITE_URL: SITE },
    origin: SITE,
    document,
    navigate: vi.fn(),
    currentPath: () => '/',
    csrfToken: SAMPLE_CSRF_TOKEN,
  });
}

const px = (value: string | undefined) => Number.parseFloat(value ?? 'NaN');

beforeAll(() => mockServer.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  mockServer.resetHandlers();
  resetMockState();
  localStorage.clear();
  document.documentElement.removeAttribute(DENSITY_ATTR);
});
afterAll(() => mockServer.close());

describe('CW-P26 yoğunluk profilleri', () => {
  it('CW-P26-A: sıkı profil boşluk tokenlarını azaltır, dokunma alanı ve metin değişmez', () => {
    const comfortable = densityVariables('comfortable');
    const compact = densityVariables('compact');
    // Comfortable is today's scale. It is the same as the root variables.
    for (const [name, value] of Object.entries(comfortable)) {
      expect(rootVariables()[name]).toBe(value);
    }
    expect(Object.keys(compact).sort()).toEqual(Object.keys(comfortable).sort());
    let smaller = 0;
    for (const name of Object.keys(comfortable)) {
      expect(px(compact[name])).toBeLessThanOrEqual(px(comfortable[name]));
      expect(px(compact[name])).toBeGreaterThan(0);
      if (px(compact[name]) < px(comfortable[name])) smaller += 1;
    }
    expect(smaller).toBeGreaterThanOrEqual(Object.keys(space).length - 1);
    // The profile carries only spacing. Touch area, control height and text size are not in it.
    for (const name of Object.keys(compact)) expect(name).toMatch(/^--space-/);
    const css = densityCss();
    expect(css).toContain(`html[${DENSITY_ATTR}="compact"]`);
    expect(css).not.toMatch(/--hit-|--font-|--control-h-|--btn-h-|--input-h-/);
    // The design CSS loads the profile rules with the rest.
    expect(buildDesignCss()).toContain(css);
  });

  it('bileşen boyutu profilden gelir', () => {
    expect(densityComponentSize.compact).toBe('small');
    expect(densityComponentSize.comfortable).toBeUndefined();
  });

  it('kullanıcının seçimi önce gelir, seçim yoksa sunucu önerisi, o da yoksa rahat profil', () => {
    expect(resolveDensity('comfortable', 'compact')).toBe('comfortable');
    expect(resolveDensity('compact', 'comfortable')).toBe('compact');
    expect(resolveDensity(null, 'compact')).toBe('compact');
    expect(resolveDensity(null, undefined)).toBe('comfortable');
  });

  it('açılış verisindeki density_hint alanı okunur, bilinmeyen değer atılır', () => {
    expect(readBootLocale({ density_hint: 'compact' }).density_hint).toBe('compact');
    expect(readBootLocale({ density_hint: 'comfortable' }).density_hint).toBe('comfortable');
    expect(readBootLocale({ density_hint: 'tiny' })).not.toHaveProperty('density_hint');
  });
});

describe('CW-P26 ürünün açılış yolu', { timeout: 30_000 }, () => {
  const withHint = (hint: 'comfortable' | 'compact') => ({
    ...sampleBootstrap,
    locale: {
      language: 'tr',
      language_tag: 'tr-TR',
      time_zone: sampleBootstrap.formatting.time_zone,
      transaction_currency: sampleBootstrap.formatting.currency,
      display_currency: sampleBootstrap.formatting.currency,
      settlement_currency: sampleBootstrap.formatting.currency,
      reporting_currency: sampleBootstrap.formatting.currency,
      region: 'JP',
      billing_country: null,
      measurement_system: 'metric' as const,
      text_direction: 'ltr' as const,
      trend_colors: { increase: 'red' as const, decrease: 'green' as const },
      selected_market: null,
      open_markets: [],
      content_language: 'tr',
      fallback_chain: ['tr-TR', 'tr', 'en-GB'],
      formats: {
        ...sampleLocaleFormats,
        locale: 'tr-TR',
        date_format: 'dd.mm.yyyy' as const,
        number_format: '#.###,##' as const,
        currency: 'TRY',
      },
      formatting_preferences: {},
      jurisdiction: null,
      density_hint: hint,
    },
  });

  it('CW-P26-B: sunucu compact önerir ve kullanıcı seçmemişse sıkı profil açılır', async () => {
    const platform = session();
    vi.spyOn(platform.api, 'getBootstrap').mockResolvedValue(withHint('compact'));
    render(
      createElement(Root, { session: platform, engines: false }, createElement('span', null, 'içerik')),
    );
    // The boot data arrives after the first render. A busy machine needs more than the 1 s default.
    await waitFor(
      () => expect(document.documentElement.getAttribute(DENSITY_ATTR)).toBe('compact'),
      { timeout: 15_000 },
    );
  });

  it('kullanıcı rahat profili seçtiyse sunucunun compact önerisi seçimi değiştirmez', async () => {
    localStorage.setItem(DENSITY_STORAGE_KEY, 'comfortable');
    const platform = session();
    const boot = vi.spyOn(platform.api, 'getBootstrap').mockResolvedValue(withHint('compact'));
    render(
      createElement(Root, { session: platform, engines: false }, createElement('span', null, 'içerik')),
    );
    await waitFor(() => expect(boot).toHaveBeenCalled(), { timeout: 15_000 });
    await act(async () => {
      await Promise.resolve();
    });
    expect(document.documentElement.getAttribute(DENSITY_ATTR)).toBe('comfortable');
  });
});

describe('CW-P26 bileşenler boyutu kendisi seçmez', () => {
  it('kaynak kodda size="small" ya da size="middle" yazan bileşen yoktur', () => {
    const root = resolve(__dirname, '..');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.tsx?$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name)) files.push(path);
      }
    };
    walk(root);
    // The foundation demo page shows the three sizes side by side. It is a size sample, not a screen.
    const samples = new Set(['app/FoundationPage.tsx', 'components/controls/demo/ControlsDemoPage.tsx']);
    const offenders = files
      .map((file) => relative(root, file))
      .filter((file) => !samples.has(file))
      .filter((file) => {
        const text = readFileSync(join(root, file), 'utf8');
        // A fixed `small` or `middle` beats the profile's `componentSize`. Example: `size="middle"`.
        return /\bsize=\{?\s*["'`](small|middle)["'`]|\bsize:\s*["'`](small|middle)["'`]/.test(text);
      });
    expect(offenders).toEqual([]);
  });
});
