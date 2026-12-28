import { globSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { dropLegacyFonts, ICON_WEIGHTS, keepUsedWeights } from './unused-assets-plugin';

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
      const kept = keepUsedWeights(code);
      for (const weight of ICON_WEIGHTS) {
        const drawing = new RegExp(`^ {2}\\[\\n {4}"${weight}",\\n[\\s\\S]*?\\n {2}\\]`, 'm');
        expect(drawing.exec(kept)?.[0], `${name} ${weight}`).toBe(drawing.exec(code)?.[0]);
      }
      expect(kept).not.toMatch(/"(bold|duotone|light|thin)"/);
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

  it('fails when the icon library changes its file format', () => {
    expect(() => keepUsedWeights('export default new Map([["bold", 1]]);')).toThrow(/file format/);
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
