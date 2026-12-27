// @vitest-environment node
// Brand test (AJA-4625, decision 0024 section 5). The test runs in this repository too.
// It reads the brand values from the brand folder; no brand name is written in this file.
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  CHECKS,
  compareBaseline,
  nameForms,
  parseExclusions,
  scanRepository,
  scanText,
  searchTerms,
} from '../../scripts/brand-scan.mjs';
import { BRAND_KEYS, readBrand } from '../../scripts/brand.mjs';

const ROOT = join(import.meta.dirname, '..', '..');
const example = readBrand(join(ROOT, 'examples', 'brand'));

describe('brand scan', () => {
  it('every brand key has a check path', () => {
    for (const key of BRAND_KEYS) expect(CHECKS[key], key).toBeDefined();
  });

  it('finds spaced, hyphenated and joined spellings in any case', () => {
    const forms = nameForms('Ornek Giris');
    expect(forms).toEqual(
      expect.arrayContaining(['ornek giris', 'ornek-giris', 'ornekgiris', 'ornek_giris']),
    );
    const terms = searchTerms(example);
    for (const text of ['ORNEK GIRIS', 'ornek-giris', 'OrnekGiris', 'ornek_uygulama']) {
      expect(scanText(text, terms).length, text).toBe(1);
    }
  });

  it('finds the first label of a domain, so technical names are caught too', () => {
    const terms = searchTerms(example);
    expect(scanText('const appBrandHost = "app-brand";', terms).length).toBeGreaterThan(0);
    expect(scanText('see id-brand.example.test', terms).length).toBeGreaterThan(0);
  });

  it('finds brand colours and retired names', () => {
    const terms = searchTerms(example);
    expect(scanText(`color: ${example.tokens.color.primary.toUpperCase()};`, terms)).toHaveLength(
      1,
    );
    expect(scanText('Eski Ornek panel', terms)).toHaveLength(1);
  });

  it('an exclusion needs a reason', () => {
    expect(() => parseExclusions('docs/  \n')).toThrow(/reason/);
    expect(parseExclusions('# note\ndocs/  # history\n')).toEqual([
      { path: 'docs/', reason: 'history' },
    ]);
  });

  it('the baseline only shrinks', () => {
    expect(compareBaseline({ 'a.ts': 2 }, { 'a.ts': 2 })).toEqual({ added: [], removed: [] });
    expect(compareBaseline({ 'a.ts': 2 }, { 'a.ts': 3, 'b.ts': 1 }).added).toEqual([
      'a.ts: 2 → 3',
      'b.ts: 0 → 1',
    ]);
    expect(compareBaseline({ 'a.ts': 2 }, { 'a.ts': 1 }).removed).toEqual(['a.ts: 2 → 1']);
  });

  it('logo files exist only in the brand folders', () => {
    const result = scanRepository(ROOT);
    expect(result.logoFiles).toEqual([]);
  });

  it('the repository has no new brand value outside the brand folder', () => {
    const result = scanRepository(ROOT);
    expect(result.staleExclusions).toEqual([]);
    expect(result.diff.added, 'new brand values; use the brand folder or a {brand} gap').toEqual(
      [],
    );
    expect(
      result.diff.removed,
      'fewer findings; run npm run check:brand-values -- --shrink',
    ).toEqual([]);
  });

  it('the six files of decision 0024 carry no brand value', () => {
    const result = scanRepository(ROOT);
    for (const file of [
      'index.html',
      'src/auth/messages.json',
      'src/auth/product/messages.json',
      'src/shell/header/WorkspaceIdentity.tsx',
      'src/ai/studio/AiStudio.tsx',
      'src/api/ai-agent.ts',
    ]) {
      expect(result.counts[file] ?? 0, file).toBe(0);
    }
  });
});
