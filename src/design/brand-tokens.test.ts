// Colours come from the brand tokens.json (AJA-4625, decision 0024 section 3.2).
// design/source keeps the design rules, not the brand colours. The bundle carries no brand colour.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { brandDocument, readBrand } from '../../scripts/brand.mjs';
import { runtimeDesignSource } from '../../vite/runtime-design-source';
import { getBrand, setBrand, type Brand } from '@/brand';

const ROOT = join(import.meta.dirname, '..', '..');
const own = getBrand();
const example = brandDocument(readBrand(join(ROOT, 'examples', 'brand')));

function colours(brand: Brand): string[] {
  const c = brand.tokens.color;
  return [c.primary, c.primaryHover, c.primaryActive, c.accent.light, c.accent.dark];
}

afterEach(() => {
  setBrand(own);
  vi.resetModules();
});

describe('brand colours', () => {
  it('design/source has no brand colour in the primary section', () => {
    const source = JSON.parse(
      readFileSync(join(ROOT, 'design/source/control-size-config.json'), 'utf8'),
    ) as { primary: Record<string, unknown> };
    const primary = JSON.stringify({ ...source.primary, decision: undefined, ink: undefined });
    for (const colour of colours(own)) expect(primary.toLowerCase()).not.toContain(colour);
    expect(source.primary).not.toHaveProperty('color');
  });

  it('the build-time design data carries no brand colour', () => {
    const text = JSON.stringify(runtimeDesignSource).toLowerCase();
    for (const colour of colours(own)) expect(text).not.toContain(colour);
  });

  it('the design tokens follow the loaded brand', async () => {
    setBrand(example);
    vi.resetModules();
    const design = await import('@/design');
    const c = example.tokens.color;
    expect(design.primary.color).toBe(c.primary);
    expect(design.primary.hover).toBe(c.primaryHover);
    expect(design.primary.active).toBe(c.primaryActive);
    expect(design.rootVariables()['--color-primary']).toBe(c.primary);
    expect(design.fontFamily.ui.startsWith(`'${example.tokens.font.family} Variable'`)).toBe(true);
  });
});
