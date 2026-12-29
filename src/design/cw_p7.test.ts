import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { buildAntdTheme } from './antd-theme';
import { DESIGN_STYLE_ID, ensureDesignStyles, rootVariables } from './css-variables';
import { fontFamily } from './tokens';

const ROOT = resolve(__dirname, '../..');

/** Parses comma-separated font-family names without surrounding quotes. */
function parseFamilies(stack: string): string[] {
  return stack
    .split(',')
    .map((entry) => entry.trim().replace(/^['"]|['"]$/g, ''))
    .filter(Boolean);
}

/** Parses a CSS unicode-range list into [start, end] code point pairs. */
function parseUnicodeRanges(rangeList: string): [number, number][] {
  return rangeList
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((token) => {
      const match = /^U\+([0-9A-Fa-f]+)(?:-([0-9A-Fa-f]+))?$/.exec(token);
      if (!match) throw new Error(`Invalid unicode-range token: ${token}`);
      const start = Number.parseInt(match[1]!, 16);
      const end = match[2] ? Number.parseInt(match[2], 16) : start;
      return [start, end];
    });
}

describe('CW-P7 multi-script typography tokens and CSS', () => {
  afterEach(() => {
    document.getElementById(DESIGN_STYLE_ID)?.remove();
  });

  it('keeps Outfit first and places the Cyrillic fallback font Onest right after Outfit', () => {
    const families = parseFamilies(fontFamily.ui);
    expect(families[0]).toBe('Outfit Variable');
    expect(families[1]).toBe('Outfit');
    expect(families[2]).toBe('Onest Variable');
    const systemIndex = families.indexOf('system-ui');
    expect(systemIndex).toBeGreaterThan(2);

    expect(rootVariables()['--font-ui']).toBe(fontFamily.ui);
    expect(buildAntdTheme('light').token?.fontFamily).toBe(fontFamily.ui);
    expect(buildAntdTheme('dark').token?.fontFamily).toBe(fontFamily.ui);
  });

  it('hosts the open-licensed Cyrillic fallback font locally with Cyrillic-only unicode-range', () => {
    const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
    };
    const version = pkg.dependencies?.['@fontsource-variable/onest'];
    expect(version).toBeDefined();
    // Exact version pin without range operators (HZ-5).
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);

    const mainSource = readFileSync(resolve(ROOT, 'src/main.tsx'), 'utf8');
    expect(mainSource).toContain("import('@/design/cyrillic-font.css')");

    const fontCssPath = resolve(ROOT, 'src/design/cyrillic-font.css');
    expect(existsSync(fontCssPath)).toBe(true);
    const fontCss = readFileSync(fontCssPath, 'utf8');
    const blocks = [...fontCss.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]!);
    expect(blocks.length).toBeGreaterThanOrEqual(2);

    const allPoints: [number, number][] = [];
    for (const block of blocks) {
      expect(block).toContain("font-family: 'Onest Variable'");
      expect(block).toMatch(/url\(['"]?@fontsource-variable\/onest\/files\/onest-cyrillic/);
      expect(block).not.toMatch(/latin/);
      const rangeMatch = /unicode-range:\s*([^;]+);/.exec(block);
      expect(rangeMatch).not.toBeNull();
      const ranges = parseUnicodeRanges(rangeMatch![1]!);
      expect(ranges.length).toBeGreaterThan(0);
      for (const [start, end] of ranges) {
        expect(start).toBeLessThanOrEqual(end);
        // Must never overlap Basic Latin, Latin-1, Latin Extended, or Combining Diacritical Marks.
        expect(end < 0x0000 || start > 0x036f).toBe(true);
        allPoints.push([start, end]);
      }
    }

    const covers = (cp: number) => allPoints.some(([s, e]) => cp >= s && cp <= e);
    // Core Russian and extended Cyrillic letters are covered.
    expect(covers(0x0410)).toBe(true); // А
    expect(covers(0x042f)).toBe(true); // Я
    expect(covers(0x0430)).toBe(true); // а
    expect(covers(0x044f)).toBe(true); // я
    expect(covers(0x0401)).toBe(true); // Ё
    expect(covers(0x0451)).toBe(true); // ё
    expect(covers(0x0490)).toBe(true); // Ґ
    expect(covers(0x0500)).toBe(true); // Ԁ (Cyrillic Supplement)
    // Latin and Turkish letters are never covered by the Cyrillic fallback face.
    for (const ch of ['A', 'z', 'İ', 'ı', 'ğ', 'ş', '№']) {
      expect(covers(ch.codePointAt(0)!), ch).toBe(false);
    }
  });

  it('defines :lang() system font stacks for Greek, Arabic, Hebrew, Devanagari, Thai, and separate CJK languages', () => {
    const vars = rootVariables();
    const css = readFileSync(resolve(__dirname, 'script-typography.css'), 'utf8');

    const expectedVars = [
      ['--font-ui-greek', ':lang(el)'],
      ['--font-ui-arabic', ':lang(ar)'],
      ['--font-ui-hebrew', ':lang(he)'],
      ['--font-ui-devanagari', ':lang(hi)'],
      ['--font-ui-thai', ':lang(th)'],
      ['--font-ui-ja', ':lang(ja)'],
      ['--font-ui-zh-hans', ':lang(zh-Hans)'],
      ['--font-ui-zh-hant', ':lang(zh-Hant)'],
      ['--font-ui-ko', ':lang(ko)'],
    ] as const;

    for (const [varName, langSelector] of expectedVars) {
      const stack = vars[varName];
      expect(stack, varName).toBeTruthy();
      const families = parseFamilies(stack!);
      expect(families[0], `${varName} first font`).toBe('Outfit Variable');
      expect(families[1], `${varName} second font`).toBe('Outfit');
      expect(families[2], `${varName} third font`).toBe('Onest Variable');
      expect(css, langSelector).toContain(langSelector);
      expect(css, varName).toContain(`var(${varName})`);
    }

    // CJK stacks must be distinct per language (Han unification requires separate language stacks).
    const cjkStacks = [
      vars['--font-ui-ja'],
      vars['--font-ui-zh-hans'],
      vars['--font-ui-zh-hant'],
      vars['--font-ui-ko'],
    ];
    expect(new Set(cjkStacks).size).toBe(4);
    expect(vars['--font-ui-ja']).toMatch(/Hiragino|Yu Gothic|Noto Sans CJK JP/);
    expect(vars['--font-ui-zh-hans']).toMatch(/PingFang SC|Microsoft YaHei|Noto Sans CJK SC/);
    expect(vars['--font-ui-zh-hant']).toMatch(/PingFang TC|Microsoft JhengHei|Noto Sans CJK TC/);
    expect(vars['--font-ui-ko']).toMatch(/Apple SD Gothic Neo|Malgun Gothic|Noto Sans CJK KR/);

    // No CJK webfont @font-face is downloaded.
    expect(css).not.toMatch(/@font-face[\s\S]*?(?:Noto Sans CJK|PingFang|Hiragino|Malgun)/);
  });

  it('locks letter-spacing to 0 for cursive scripts while keeping code elements monospace', () => {
    const vars = rootVariables();
    const css = readFileSync(resolve(__dirname, 'script-typography.css'), 'utf8');

    expect(vars['--letter-spacing-cursive']).toBe('0');
    for (const tag of [':lang(ar)', ':lang(fa)', ':lang(ur)']) {
      expect(css).toContain(tag);
    }
    expect(css).toContain('letter-spacing: var(--letter-spacing-cursive) !important');

    ensureDesignStyles(document);
    expect(document.getElementById(DESIGN_STYLE_ID)?.textContent).toContain(
      '--letter-spacing-cursive: 0;',
    );
  });
});
