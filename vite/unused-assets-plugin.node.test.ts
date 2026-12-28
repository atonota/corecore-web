import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import {
  dropLegacyFonts,
  FILLED_ICONS,
  keepUsedWeights,
  replacementFor,
  usedWeights,
} from './unused-assets-plugin';

/** Names `IconContext` only to skip it in an import list. */
const ICON_DIRECTION_GATE = 'src/design/icon-direction.ts';
const read = (path: string) => readFileSync(path, 'utf8');

describe('unused assets', () => {
  it('keeps the used drawings of every icon the panel imports', () => {
    const names = new Set<string>();
    for (const file of globSync('src/**/*.{ts,tsx}')) {
      for (const [, list] of read(file).matchAll(
        /import \{([^}]+)\} from '@phosphor-icons\/react'/g,
      )) {
        for (const part of list!.split(',')) {
          const name = part
            .trim()
            .replace(/^type .*/, '')
            .split(' as ')[0]!;
          if (name) names.add(name.replace(/Icon$/, ''));
        }
      }
    }
    let checked = 0;
    for (const name of names) {
      const path = `node_modules/@phosphor-icons/react/dist/defs/${name}.es.js`;
      if (globSync(path).length === 0) continue; // A type such as `IconProps`.
      const code = read(path);
      const kept = keepUsedWeights(code, name);
      for (const weight of usedWeights(name)) {
        const drawing = new RegExp(`^ {2}\\[\\n {4}"${weight}",\\n[\\s\\S]*?\\n {2}\\]`, 'm');
        expect(drawing.exec(kept)?.[0], `${name} ${weight}`).toBe(drawing.exec(code)?.[0]);
      }
      expect(kept).not.toMatch(/"(bold|duotone|light|thin)"/);
      expect(kept.includes('"fill"'), `${name} fill`).toBe(FILLED_ICONS.includes(name));
      checked += 1;
    }
    expect(checked).toBeGreaterThan(50);
  });

  // The build cannot see a dropped weight: the icon would be drawn empty, without an error.
  const askedWeights = (code: string) =>
    [
      ...code.matchAll(/["'`](?:bold|duotone|thin)["'`]/g),
      ...code.matchAll(/\bweight\b[^;\n]{0,80}?["'`]light["'`]/g),
      ...code.matchAll(/\bIconContext\b/g),
    ].map(([found]) => found);

  it('finds no source that asks for a dropped icon weight', () => {
    const asked = globSync('src/**/*.{ts,tsx}')
      .filter((file) => !/\.(?:test|spec)\.tsx?$/.test(file) && file !== ICON_DIRECTION_GATE)
      .flatMap((file) => askedWeights(read(file)).map((found) => `${file}: ${found}`));
    expect(asked).toEqual([]);
  });

  it('sees a dropped weight in every form it can be written', () => {
    expect(askedWeights(`<Bell weight="thin" />`)).toHaveLength(1);
    expect(askedWeights(`const w = on ? 'bold' : 'regular';`)).toHaveLength(1);
    expect(askedWeights(`createElement(Bell, { weight: 'light' })`)).toHaveLength(1);
    expect(askedWeights(`<IconContext.Provider value={v}>`)).toHaveLength(1);
    expect(askedWeights(`const theme = 'light'; <Bell weight="fill" />`)).toEqual([]);
  });

  /** Library icon name behind each local name in a file: `Table as TableIcon` is `Table`. */
  const importedIcons = (code: string) => {
    const icons = new Map<string, string>();
    for (const [, list] of code.matchAll(/import \{([^}]+)\} from '@phosphor-icons\/react'/g))
      for (const part of list!.split(',')) {
        const [icon, local] = part.trim().split(' as ');
        if (icon) icons.set((local ?? icon).trim(), icon.trim().replace(/Icon$/, ''));
      }
    return icons;
  };

  /**
   * `icons`: the library icons a file fills. `asked`: how often the file writes the word `'fill'`.
   * The two counts differ when the filled drawing is asked for through a variable or a prop object.
   */
  const filledIcons = (code: string) => {
    const imported = importedIcons(code);
    const icons = [...code.matchAll(/<([\w.]+)\s(?:(?!<)[^])*?\bweight=(\{[^}]*\}|"\w+")/g)]
      .filter(([, , weight]) => /["'`]fill["'`]/.test(weight!))
      .map(([, name]) => imported.get(name!) ?? `${name} (not an icon import)`);
    return { icons, asked: [...code.matchAll(/["'`]fill["'`]/g)].length };
  };

  /** `weight` values that are neither a plain string nor a choice between plain strings. */
  const hiddenWeights = (code: string) =>
    [...code.matchAll(/\bweight=(\{[^}]*\})/g)]
      .map(([, value]) => value!)
      .filter((value) => !/^\{(?:[^?]+\?\s*'\w+'\s*:\s*)?'\w+'\}$/.test(value));

  it('keeps the filled drawing of every icon the panel fills, and of no other icon', () => {
    const filled = new Set<string>();
    for (const file of globSync('src/**/*.{ts,tsx}')) {
      if (/\.(?:test|spec)\.tsx?$/.test(file)) continue;
      const { icons, asked } = filledIcons(read(file));
      expect(icons, `${file}: every filled icon is written as a tag`).toHaveLength(asked);
      expect(hiddenWeights(read(file)), `${file}: every weight is written in place`).toEqual([]);
      for (const icon of icons) filled.add(icon);
    }
    expect([...filled].sort()).toEqual([...FILLED_ICONS].sort());
    for (const icon of FILLED_ICONS)
      expect(globSync(`node_modules/@phosphor-icons/react/dist/defs/${icon}.es.js`)).toHaveLength(
        1,
      );
  });

  it('sees a filled icon in every form it can be written', () => {
    const from = (names: string) => `import { ${names} } from '@phosphor-icons/react';\n`;
    expect(
      filledIcons(`${from('Star')}<Star aria-hidden weight={on ? 'fill' : 'regular'} />`),
    ).toEqual({ icons: ['Star'], asked: 1 });
    // The tag says `Star`, the drawing is the bell.
    expect(filledIcons(`${from('Bell as Star')}<Star weight="fill" />`).icons).toEqual(['Bell']);
    for (const hidden of [
      `createElement(Bell, { weight: 'fill' })`,
      `const shape = on ? 'fill' : 'regular'; <Bell weight={shape} />`,
    ]) {
      const { icons, asked } = filledIcons(from('Bell') + hidden);
      expect(icons, hidden).not.toHaveLength(asked);
    }
    expect(hiddenWeights(`<Bell weight={shape} />`)).toHaveLength(1);
    expect(hiddenWeights(`<Bell weight={on ? 'fill' : 'regular'} />`)).toEqual([]);
  });

  it('fails when the icon library changes its file format', () => {
    expect(() => keepUsedWeights('export default new Map([["bold", 1]]);', 'Star')).toThrow(
      /file format/,
    );
  });

  const FILTER_MENU = resolve('node_modules/antd/es/table/hooks/useFilter/FilterDropdown.js');

  it('replaces the observer polyfill and the filter tree, and nothing else', () => {
    expect(replacementFor('resize-observer-polyfill', undefined)).toMatch(/native-resize-observer/);
    expect(replacementFor('../../../tree', FILTER_MENU)).toMatch(/no-filter-tree/);
    expect(replacementFor('../../../tree', resolve('node_modules/antd/es/x/y/z/a.js'))).toBeNull();
    expect(replacementFor('../../../menu', FILTER_MENU)).toBeNull();
    expect(replacementFor('antd/es/tree', undefined)).toBeNull();
  });

  it('the libraries still import what the plugin replaces', () => {
    expect(read(FILTER_MENU)).toContain(`import Tree from '../../../tree';`);
    expect(read(FILTER_MENU)).toContain(`filterMode === 'tree'`);
    expect(read('node_modules/rc-resize-observer/es/utils/observerUtil.js')).toContain(
      `from 'resize-observer-polyfill'`,
    );
  });

  it('no screen asks for the tree style of the table filter menu', () => {
    const asking = globSync('src/**/*.{ts,tsx}').filter((file) =>
      /\bfilterMode\b/.test(read(file)),
    );
    expect(asking).toEqual([]);
  });

  it('the native observer and the polyfill are the same object in a browser that has it', async () => {
    const Native = vi.fn();
    vi.stubGlobal('ResizeObserver', Native);
    vi.resetModules();
    const replaced = await import('./replacements/native-resize-observer');
    expect(replaced.default).toBe(Native);
    vi.unstubAllGlobals();
  });

  it('the filter tree fails loudly instead of drawing an empty menu', async () => {
    const { default: NoFilterTree } = await import('./replacements/no-filter-tree');
    expect(() => NoFilterTree()).toThrow(/filterMode/);
  });

  it('drops only the legacy copy of a font', () => {
    const css = read('node_modules/@fontsource/jetbrains-mono/400.css');
    const kept = dropLegacyFonts(css);
    expect(kept).not.toMatch(/\.woff\)/);
    expect(kept.match(/\.woff2\) format\('woff2'\)/g)).toHaveLength(
      css.match(/@font-face/g)!.length,
    );
  });
});
