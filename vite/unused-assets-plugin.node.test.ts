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

  // Every place that asks for the filled drawing must name a listed icon directly. A filled icon
  // that arrives through a variable has no name here, so it is reported as well.
  const filledIcons = (code: string) => {
    const tags = [...code.matchAll(/<([\w.]+)\s(?:(?!<)[^])*?\bweight=(?:\{[^}]*\}|"\w+")/g)]
      .filter(([tag]) => /["'`]fill["'`]/.test(tag.slice(tag.lastIndexOf('weight='))))
      .map(([, name]) => name!.replace(/Icon$/, ''));
    const asked = [...code.matchAll(/\bweight\b[^;\n]{0,80}?["'`]fill["'`]/g)].length;
    return { tags, asked };
  };

  it('keeps the filled drawing of every icon the panel fills, and of no other icon', () => {
    const filled = new Set<string>();
    for (const file of globSync('src/**/*.{ts,tsx}')) {
      if (/\.(?:test|spec)\.tsx?$/.test(file)) continue;
      const { tags, asked } = filledIcons(read(file));
      expect(tags, `${file}: every filled icon is written as a tag`).toHaveLength(asked);
      for (const name of tags) filled.add(name);
    }
    expect([...filled].sort()).toEqual([...FILLED_ICONS].sort());
  });

  it('sees a filled icon that is not written as a tag', () => {
    expect(filledIcons(`<Star aria-hidden weight={on ? 'fill' : 'regular'} />`)).toEqual({
      tags: ['Star'],
      asked: 1,
    });
    const hidden = filledIcons(`createElement(Bell, { weight: 'fill' })`);
    expect(hidden.tags).not.toHaveLength(hidden.asked);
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
