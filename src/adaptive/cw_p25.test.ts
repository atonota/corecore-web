// CW-P25: heavy fonts load in parts, and the reduced-data mode is applied.
// The app calls `applyFontPolicy` from `src/main.tsx` before the first render.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AttachField } from '@/views/record/fields/SpecializedFields';
import type { FieldControlA11yProps } from '@/views/record/fields/FieldShell';

import type { CapabilityEnvironment } from './types';
import {
  applyFontPolicy,
  CJK_FONT_STACKS,
  FONT_POLICY_STYLE_ID,
  fontScriptFor,
  isReducedDataActive,
} from './reduced-data';

const ROOT = resolve(import.meta.dirname, '..', '..');
const require = createRequire(import.meta.url);

const saveDataOn: CapabilityEnvironment = { getSaveDataHint: () => true };
const saveDataOff: CapabilityEnvironment = { getSaveDataHint: () => false };

afterEach(() => {
  document.documentElement.removeAttribute('data-reduced-data');
  document.documentElement.removeAttribute('data-font-script');
  document.getElementById(FONT_POLICY_STYLE_ID)?.remove();
});

describe('reduced-data mode: fonts other than Outfit', () => {
  it('does not load the code font when Save-Data is on', () => {
    const loadCodeFont = vi.fn(() => Promise.resolve());
    const result = applyFontPolicy({ env: saveDataOn, languages: ['ru-RU'], loadCodeFont });
    expect(result.reducedData).toBe(true);
    expect(loadCodeFont).not.toHaveBeenCalled();
    expect(document.documentElement.hasAttribute('data-reduced-data')).toBe(true);
    expect(isReducedDataActive(document)).toBe(true);
  });

  it('does not load the code font when prefers-reduced-data is reduce', () => {
    const loadCodeFont = vi.fn(() => Promise.resolve());
    const env: CapabilityEnvironment = {
      matchMedia: (q: string) =>
        ({ matches: q === '(prefers-reduced-data: reduce)' }) as MediaQueryList,
    };
    expect(applyFontPolicy({ env, languages: ['tr-TR'], loadCodeFont }).reducedData).toBe(true);
    expect(loadCodeFont).not.toHaveBeenCalled();
  });

  it('loads the code font once in normal mode', () => {
    const loadCodeFont = vi.fn(() => Promise.resolve());
    const result = applyFontPolicy({ env: saveDataOff, languages: ['tr-TR'], loadCodeFont });
    expect(result.reducedData).toBe(false);
    expect(loadCodeFont).toHaveBeenCalledTimes(1);
    expect(isReducedDataActive(document)).toBe(false);
  });

  it('in reduced-data mode the code text uses the system monospace font', () => {
    applyFontPolicy({
      env: saveDataOn,
      languages: ['tr-TR'],
      loadCodeFont: () => Promise.resolve(),
    });
    const css = document.getElementById(FONT_POLICY_STYLE_ID)?.textContent ?? '';
    const rule = css.match(/\[data-reduced-data\][^{]*\{([^}]*)\}/)?.[1] ?? '';
    expect(rule).toContain('--font-code');
    expect(rule).not.toContain('JetBrains');
    expect(rule).toContain('ui-monospace');
  });

  it('a failed code font download does not break the start', async () => {
    const loadCodeFont = vi.fn(() => Promise.reject(new Error('ağ yok')));
    expect(() =>
      applyFontPolicy({ env: saveDataOff, languages: ['tr-TR'], loadCodeFont }),
    ).not.toThrow();
    await Promise.resolve();
  });
});

describe('CJK languages use the system font first', () => {
  it('finds the CJK script from the browser languages', () => {
    expect(fontScriptFor(['ja-JP'])).toBe('ja');
    expect(fontScriptFor(['ko-KR'])).toBe('ko');
    expect(fontScriptFor(['zh-CN'])).toBe('zh-hans');
    expect(fontScriptFor(['zh-TW'])).toBe('zh-hant');
    expect(fontScriptFor(['zh-Hant-HK'])).toBe('zh-hant');
    expect(fontScriptFor(['ru-RU', 'ja-JP'])).toBeNull();
    expect(fontScriptFor([])).toBeNull();
  });

  it('for ja-JP the text font has Japanese system fonts and no CJK web font', () => {
    applyFontPolicy({
      env: saveDataOff,
      languages: ['ja-JP'],
      loadCodeFont: () => Promise.resolve(),
    });
    expect(document.documentElement.getAttribute('data-font-script')).toBe('ja');
    const css = document.getElementById(FONT_POLICY_STYLE_ID)?.textContent ?? '';
    const rule = css.match(/\[data-font-script="ja"\][^{]*\{([^}]*)\}/)?.[1] ?? '';
    expect(rule).toContain('--font-ui');
    expect(rule).toContain('Hiragino Sans');
    expect(rule).toContain('Noto Sans CJK JP');
    // Outfit stays first; it only covers Latin, so CJK characters fall to the system font.
    expect(rule.indexOf('Outfit')).toBeLessThan(rule.indexOf('Hiragino Sans'));
    expect(css).not.toContain('@font-face');
  });

  it('has no CJK attribute for a Cyrillic language', () => {
    applyFontPolicy({
      env: saveDataOff,
      languages: ['ru-RU'],
      loadCodeFont: () => Promise.resolve(),
    });
    expect(document.documentElement.hasAttribute('data-font-script')).toBe(false);
  });

  it('every CJK stack uses only local system fonts and ends with a generic family', () => {
    for (const stack of Object.values(CJK_FONT_STACKS)) {
      expect(stack).not.toMatch(/url\(/);
      expect(stack.trim().endsWith('sans-serif')).toBe(true);
    }
  });
});

describe('font rules use font-display: swap', () => {
  it('every @font-face the app loads swaps, so the page never waits for a font', () => {
    const files = [
      require.resolve('@fontsource-variable/outfit/index.css'),
      require.resolve('@fontsource/jetbrains-mono/400.css'),
    ];
    for (const file of files) {
      const faces = readFileSync(file, 'utf8').match(/@font-face\s*\{[^}]*\}/g) ?? [];
      expect(faces.length).toBeGreaterThan(0);
      for (const face of faces) {
        expect(face).toContain('font-display: swap');
        expect(face).toContain('unicode-range');
      }
    }
  });
});

describe('call site: src/main.tsx', () => {
  const main = readFileSync(resolve(ROOT, 'src/main.tsx'), 'utf8');

  it('does not import the code font statically', () => {
    expect(main).not.toMatch(/^import\s+['"]@fontsource\/jetbrains-mono/m);
  });

  it('applies the font policy and loads the code font only through it', () => {
    expect(main).toContain('applyFontPolicy(');
    expect(main).toMatch(/import\(\s*['"]@fontsource\/jetbrains-mono\/400\.css['"]\s*\)/);
  });
});

describe('optional chunks are not downloaded early in reduced-data mode', () => {
  it('the help panel hover preload checks the reduced-data mode', () => {
    const shell = readFileSync(resolve(ROOT, 'src/shell/layout/AppShell.tsx'), 'utf8');
    const preload = shell.match(/const preloadHelpPanel = \(\) => \{([\s\S]*?)\n\};/)?.[1] ?? '';
    expect(preload).toContain('isReducedDataActive(');
  });
});

describe('large images are not downloaded in reduced-data mode', () => {
  const props = {
    value: '/files/makbuz.png',
    isImage: true,
    readOnly: true,
    locale: 'tr' as const,
    a11y: {
      controlId: 'cw-p25-attach',
      labelId: 'cw-p25-attach-label',
      ariaDescribedBy: undefined,
      ariaInvalid: false,
    } satisfies FieldControlA11yProps,
    onChange: () => undefined,
  };

  it('shows a button instead of the image preview, and loads the image only on click', async () => {
    document.documentElement.setAttribute('data-reduced-data', '');
    const { container } = render(createElement(AttachField, props));
    expect(container.querySelector('img')).toBeNull();
    const label = document.createElement('span');
    label.id = 'cw-p25-attach-label';
    label.textContent = 'Makbuz';
    document.body.append(label);
    const button = screen.getByRole('button', { name: 'Görseli göster Makbuz' });
    await userEvent.setup().click(button);
    const image = container.querySelector('img');
    expect(image?.getAttribute('src')).toBe('/files/makbuz.png');
    // Focus stays on the field: it moves to the image, not to the page body.
    expect(document.activeElement).toBe(image);
    label.remove();
  });

  it('shows the image preview at once in normal mode', () => {
    const { container } = render(createElement(AttachField, props));
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/files/makbuz.png');
    expect(screen.queryByRole('button', { name: /Görseli göster/ })).toBeNull();
  });
});
