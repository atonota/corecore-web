import { afterEach, describe, expect, it } from 'vitest';

import { buildAntdTheme, type BuildThemeOptions } from './antd-theme';
import { blendOver, contrastRatio } from './color';
import {
  DESIGN_STYLE_ID,
  buildDesignCss,
  darkVariables,
  ensureDesignStyles,
  rootVariables,
} from './css-variables';
import { designSource } from './source';

type BrandedThemeOptions = BuildThemeOptions & { primaryColor?: string | null | undefined };
interface BrandedCssOptions {
  primaryColor?: string | null | undefined;
}

const rootVarsWithBrand = rootVariables as (options?: BrandedCssOptions) => Record<string, string>;
const darkVarsWithBrand = darkVariables as (options?: BrandedCssOptions) => Record<string, string>;
const designCssWithBrand = buildDesignCss as (options?: BrandedCssOptions) => string;
const ensureStylesWithBrand = ensureDesignStyles as (
  doc?: Document,
  options?: BrandedCssOptions,
) => HTMLStyleElement;

function compositeOnSurface(color: string, surface: string): string {
  const trimmed = color.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.toLowerCase();
  const rgba = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(trimmed);
  if (!rgba) throw new Error(`Unexpected colour format: ${color}`);
  const hex = `#${[rgba[1], rgba[2], rgba[3]]
    .map((n) => Number(n).toString(16).padStart(2, '0'))
    .join('')}`;
  return blendOver(hex, Number(rgba[4]), surface);
}

function channels(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

const TENANT_COLOR_MATRIX = [
  { name: 'emerald-contract-example', hex: '#0a7d5a' },
  { name: 'bright-yellow-low-contrast-on-light', hex: '#ffeb3b' },
  { name: 'amber-low-contrast-on-light', hex: '#f59e0b' },
  { name: 'bright-green', hex: '#22c55e' },
  { name: 'deep-indigo-low-contrast-on-dark', hex: '#1a237e' },
  { name: 'royal-purple', hex: '#7c3aed' },
  { name: 'luminance-crossover', hex: '#2d8a68' },
  { name: 'pure-white', hex: '#ffffff' },
  { name: 'pure-black', hex: '#000000' },
] as const;

describe('G-67 tenant primary colour in the design token layer', () => {
  afterEach(() => {
    document.getElementById(DESIGN_STYLE_ID)?.remove();
  });

  it.each([undefined, null, '', 'red', '#123', '#12345g', ' #0a7d5a'])(
    'keeps the exact default theme and CSS when primaryColor is %s',
    (invalidOrEmpty) => {
      const opts: BrandedCssOptions = { primaryColor: invalidOrEmpty as string | null | undefined };
      expect(rootVarsWithBrand(opts)).toEqual(rootVariables());
      expect(darkVarsWithBrand(opts)).toEqual(darkVariables());
      expect(designCssWithBrand(opts)).toBe(buildDesignCss());
      expect(
        buildAntdTheme('light', { primaryColor: invalidOrEmpty } as BrandedThemeOptions),
      ).toEqual(buildAntdTheme('light'));
      expect(
        buildAntdTheme('dark', { primaryColor: invalidOrEmpty } as BrandedThemeOptions),
      ).toEqual(buildAntdTheme('dark'));
    },
  );

  it('applies a valid tenant primary colour to button, link, accent and focus tokens', () => {
    const tenantHex = '#0a7d5a';
    const lightTheme = buildAntdTheme('light', { primaryColor: tenantHex } as BrandedThemeOptions);
    const darkTheme = buildAntdTheme('dark', { primaryColor: tenantHex } as BrandedThemeOptions);
    const lightVars = rootVarsWithBrand({ primaryColor: tenantHex });
    const darkVars = darkVarsWithBrand({ primaryColor: tenantHex });

    expect(lightTheme.token?.colorPrimary).toBe(tenantHex);
    expect(darkTheme.token?.colorPrimary).toBe(tenantHex);
    expect(lightVars['--color-primary']).toBe(tenantHex);

    const [, lg, lb] = channels(String(lightTheme.token?.colorLink));
    const [lr] = channels(String(lightTheme.token?.colorLink));
    expect(lg).toBeGreaterThan(lr);
    expect(lg).toBeGreaterThan(lb);

    expect(lightVars['--color-link']).toBe(lightTheme.token?.colorLink);
    expect(lightVars['--color-ink']).toBe(lightTheme.token?.colorLink);
    expect(lightVars['--focus-indicator-color']).toBe(lightTheme.token?.colorLink);
    expect(darkVars['--color-link']).toBe(darkTheme.token?.colorLink);
    expect(darkVars['--color-ink']).toBe(darkTheme.token?.colorLink);
    expect(darkVars['--focus-indicator-color']).toBe(darkTheme.token?.colorLink);
  });

  it.each(TENANT_COLOR_MATRIX)(
    'guarantees >= 4.5:1 contrast for buttons, links and focus on $name ($hex)',
    ({ hex }) => {
      const lightTheme = buildAntdTheme('light', { primaryColor: hex } as BrandedThemeOptions);
      const darkTheme = buildAntdTheme('dark', { primaryColor: hex } as BrandedThemeOptions);
      const lightVars = rootVarsWithBrand({ primaryColor: hex });
      const darkVars = darkVarsWithBrand({ primaryColor: hex });

      // 1. Light primary button: normal, hover and active states must be distinct and >= 4.5:1.
      const lightBg = String(lightVars['--color-primary']);
      const lightBgHover = String(lightVars['--color-primary-hover']);
      const lightBgActive = String(lightVars['--color-primary-active']);
      expect(lightBg).toBe(hex);
      expect(lightBgHover).not.toBe(lightBg);
      expect(lightBgActive).not.toBe(lightBgHover);

      const lightBtnText = String(lightVars['--primary-text']);
      const lightBtnTextHover = String(lightVars['--primary-text-hover']);
      expect((lightTheme.components?.Button as Record<string, unknown>)?.['primaryColor']).toBe(
        lightBtnText,
      );
      for (const bg of [lightBg, lightBgHover, lightBgActive]) {
        expect(
          contrastRatio(compositeOnSurface(lightBtnText, bg), bg),
          `light button rest text on ${bg}`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          contrastRatio(compositeOnSurface(lightBtnTextHover, bg), bg),
          `light button hover text on ${bg}`,
        ).toBeGreaterThanOrEqual(4.5);
      }

      // 2. Dark primary button: solid opaque backgrounds on layout, panel and elevated >= 4.5:1.
      const darkBg = String(darkVars['--primary-bg']);
      const darkBgHover = String(darkVars['--primary-bg-hover']);
      const darkBgActive = String(darkVars['--primary-bg-active']);
      expect(darkBg).toMatch(/^#[0-9a-f]{6}$/);
      expect(darkBgHover).toMatch(/^#[0-9a-f]{6}$/);
      expect(darkBgActive).toMatch(/^#[0-9a-f]{6}$/);
      expect(darkBgHover).not.toBe(darkBg);
      expect(darkBgActive).not.toBe(darkBgHover);

      const darkBtnText = String(darkVars['--primary-text']);
      const darkBtnTextHover = String(darkVars['--primary-text-hover']);
      expect((darkTheme.components?.Button as Record<string, unknown>)?.['primaryColor']).toBe(
        darkBtnText,
      );
      expect(
        contrastRatio(compositeOnSurface(darkBtnText, darkBg), darkBg),
        'dark button rest',
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(compositeOnSurface(darkBtnTextHover, darkBgHover), darkBgHover),
        'dark button hover',
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(compositeOnSurface(darkBtnTextHover, darkBgActive), darkBgActive),
        'dark button active',
      ).toBeGreaterThanOrEqual(4.5);

      // 3. Links, accent text and focus indicators across all light and dark surfaces + tint.
      const lightBaseSurfaces = [
        designSource.lightPalette.layout,
        designSource.lightPalette.panel,
        designSource.lightPalette.panelAlt,
        designSource.lightPalette.elevated,
      ];
      const lightSurfaces = [
        ...lightBaseSurfaces,
        ...lightBaseSurfaces.map((s) => compositeOnSurface(String(lightVars['--color-tint']), s)),
      ];
      for (const tokenValue of [
        String(lightTheme.token?.colorLink),
        String(lightTheme.token?.colorLinkHover),
        String(lightTheme.token?.colorLinkActive),
        String(lightVars['--color-ink']),
        String(lightVars['--focus-indicator-color']),
      ]) {
        for (const surface of lightSurfaces) {
          expect(
            contrastRatio(tokenValue, surface),
            `light link/focus ${tokenValue} on ${surface}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      }

      const darkBaseSurfaces = [
        designSource.darkPalette.layout,
        designSource.darkPalette.panel,
        designSource.darkPalette.elevated,
      ];
      const darkSurfaces = [
        ...darkBaseSurfaces,
        ...darkBaseSurfaces.map((s) => compositeOnSurface(String(darkVars['--color-tint']), s)),
      ];
      for (const tokenValue of [
        String(darkTheme.token?.colorLink),
        String(darkTheme.token?.colorLinkHover),
        String(darkTheme.token?.colorLinkActive),
        String(darkVars['--color-ink']),
        String(darkVars['--focus-indicator-color']),
      ]) {
        for (const surface of darkSurfaces) {
          expect(
            contrastRatio(tokenValue, surface),
            `dark link/focus ${tokenValue} on ${surface}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
    },
  );

  it('picks readable button text when the tenant colour lacks contrast with the default text', () => {
    // Default light primary button uses dark text; #0a7d5a only gives 4.09:1 with black, so white is chosen.
    const emeraldVars = rootVarsWithBrand({ primaryColor: '#0a7d5a' });
    expect(compositeOnSurface(String(emeraldVars['--primary-text']), '#0a7d5a')).toBe('#ffffff');

    // #ffeb3b only gives 1.22:1 with white, so dark text is chosen on the button and darkened ink on links.
    const yellowVars = rootVarsWithBrand({ primaryColor: '#ffeb3b' });
    expect(
      contrastRatio(compositeOnSurface(String(yellowVars['--primary-text']), '#ffeb3b'), '#ffeb3b'),
    ).toBeGreaterThanOrEqual(10);
    expect(yellowVars['--color-link']).not.toBe('#ffeb3b');
    expect(contrastRatio(String(yellowVars['--color-link']), '#ffffff')).toBeGreaterThanOrEqual(
      4.5,
    );
  });

  it('updates the single design style element in place and restores defaults when cleared', () => {
    const el = ensureStylesWithBrand(document, { primaryColor: '#0a7d5a' });
    expect(document.querySelectorAll(`#${DESIGN_STYLE_ID}`)).toHaveLength(1);
    expect(el.textContent).toContain('--color-primary: #0a7d5a;');

    const restored = ensureDesignStyles(document);
    expect(restored).toBe(el);
    expect(restored.textContent).toContain(`--color-primary: ${designSource.primary.color};`);
  });
});
