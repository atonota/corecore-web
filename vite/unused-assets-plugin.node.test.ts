import { globSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { dropLegacyFonts, ICON_WEIGHTS, keepUsedWeights } from './unused-assets-plugin';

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
    expect(names.size).toBeGreaterThan(50);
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
    }
  });

  it('finds no component that asks for a dropped icon weight', () => {
    const asked: string[] = [];
    for (const file of globSync('src/**/*.tsx')) {
      for (const [, value] of read(file).matchAll(/\bweight=("[^"]*"|\{[^}]*\})/g)) {
        for (const [, weight] of value!.matchAll(/["'](\w+)["'](?!\s*[=!]==|\])/g)) {
          if (
            weight === 'bold' ||
            weight === 'duotone' ||
            weight === 'light' ||
            weight === 'thin'
          ) {
            asked.push(`${file}: ${weight}`);
          }
        }
      }
    }
    expect(asked).toEqual([]);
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
