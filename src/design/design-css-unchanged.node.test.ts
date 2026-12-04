// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { buildDesignCss } from './css-variables';

/**
 * The panel look does not change when the shared token file is added (AJA-4518).
 * The fixture is the `buildDesignCss()` output before that work. Even one changed character fails the test.
 * Update the fixture only on purpose, with the panel change that explains it.
 * The fixture is read from disk: the test config turns `.css` imports off (`css: false`).
 */
const before = readFileSync(resolve(__dirname, '__fixtures__/design-css.before.css'), 'utf8');

describe('panel tasarım CSS çıktısı', () => {
  it('ortak token dosyası eklenmeden önceki çıktıyla birebir aynıdır', () => {
    expect(`${buildDesignCss()}\n`).toBe(before);
  });
});

describe('panel tasarım CSS yorumları', () => {
  it('yorumlar İngiliz İngilizcesidir, Türkçe harf taşımaz (AJA-7047)', () => {
    const comments = before.match(/\/\*[\s\S]*?\*\//g) ?? [];
    expect(comments.length).toBeGreaterThan(0);
    expect(comments.filter((comment) => /[çğıöşüÇĞİÖŞÜ]/.test(comment))).toEqual([]);
  });
});
