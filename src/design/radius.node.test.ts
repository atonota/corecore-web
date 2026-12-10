// Stylesheets are read with Node. With Vitest `css: false`, `?raw` returns empty.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { cssRadiusViolations } from './radius.ts';
import { inlineRadiusViolations, isScannedSource as isSource } from './radius-scan.ts';

const root = join(process.cwd(), 'src');

function files(dir: string, keep: (name: string) => boolean): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return files(p, keep);
    return keep(e.name) ? [p] : [];
  });
}


const rel = (file: string) => file.slice(root.length + 1);
const noComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

/** Returns the rules in a stylesheet as selector and body. */
function rules(file: string): [string, string][] {
  const css = noComments(readFileSync(join(root, file), 'utf8'));
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [
    (m[1] ?? '').trim().replace(/\s+/g, ' '),
    m[2] ?? '',
  ]);
}

function radiusOf(file: string, selector: string): string | undefined {
  const body = rules(file).find(([s]) => s === selector)?.[1];
  return /(?:^|[;\s])border-radius\s*:\s*([^;]+)/.exec(body ?? '')?.[1]?.trim();
}

describe('stil dosyalarında köşe (Karar 45, radius.md)', () => {
  it('bütün köşe bildirimleri ve köşe değişkenleri basamaktan, tokendan ya da kapsülden gelir', () => {
    const css = files(root, (name) => name.endsWith('.css'));
    expect(css.length).toBeGreaterThan(0);
    const hits = css.flatMap((file) =>
      cssRadiusViolations(readFileSync(file, 'utf8')).map((v) => `${rel(file)}: ${v}`),
    );
    expect(hits).toEqual([]);
  });

  it('bütün TS ve JS uzantıları taranır, test ve tür dosyaları taranmaz', () => {
    const scanned = ['a.ts', 'a.tsx', 'a.js', 'a.jsx', 'a.mts', 'a.cts', 'a.mjs', 'a.cjs'];
    expect(scanned.filter(isSource)).toEqual(scanned);
    const skipped = ['a.test.ts', 'a.spec.tsx', 'a.test.mjs', 'a.d.ts', 'a.d.mts', 'a.d.cts', 'a.css', 'a.json'];
    expect(skipped.filter(isSource)).toEqual([]);
  });

  it('TS ve JS dosyalarında satır içi köşe değeri basamaktan gelir', () => {
    const sources = files(root, isSource);
    expect(sources.length).toBeGreaterThan(0);
    const hits = sources.flatMap((file) =>
      inlineRadiusViolations(readFileSync(file, 'utf8'), file).map((v) => `${rel(file)}: ${v}`),
    );
    expect(hits).toEqual([]);
  });

  // The card corner has two names: `--card-radius` and `--rv-card-radius` in the record view.
  const cardRadiusUse = /var\(\s*--(?:rv-)?card-radius\b/;

  it('kart köşesi tokenını stil dosyalarında yalnız kartlar kullanır', () => {
    const users = files(root, (name) => name.endsWith('.css')).flatMap((file) =>
      rules(rel(file))
        .filter(([, body]) => cardRadiusUse.test(body))
        .map(([selector]) => `${rel(file)}: ${selector}`),
    );
    expect(users.sort()).toEqual([
      'components/controls/controls.css: .atonota-card.ant-card',
      'modules/site-plan/plan-detail.css: .plan-card',
      'views/record/RecordView.css: .rv-section-card',
      'views/record/RecordView.css: .rv-state-card',
    ]);
  });

  it('kart köşesi tokenını TS ve TSX dosyaları kullanmaz', () => {
    expect(cardRadiusUse.test("style={{ borderRadius: 'var(--card-radius)' }}")).toBe(true);
    expect(cardRadiusUse.test("style={{ borderRadius: 'var(--rv-card-radius, 21px)' }}")).toBe(true);
    // Defining the variable is not a use.
    expect(cardRadiusUse.test("'--card-radius': px(radius.card),")).toBe(false);
    const users = files(root, isSource)
      .filter((file) => cardRadiusUse.test(readFileSync(file, 'utf8')))
      .map(rel);
    expect(users).toEqual([]);
  });

  // Each element's step comes from the decision order in radius.md section 4.
  it.each([
    // Container with 12 px padding and a control in its corner: 5 + 12 = 17.
    ['genui/genui.css', '.genui-card', 'var(--r-surface-lg)'],
    // Element with no rounded child (leaf), height at least 24 px: 5.
    ['genui/genui.css', '.genui-kpi', 'var(--radius)'],
    ['genui/genui.css', '.genui-warn', 'var(--radius)'],
    ['genui/genui.css', '.genui-scope dl', 'var(--radius)'],
    ['genui/genui.css', '.genui-source', 'var(--radius)'],
    ['modules/administration/users.css', '.users-row', 'var(--radius)'],
    // A read-only field looks like an input box: 5.
    ['modules/hr/new-leave.css', '.leave-readonly', 'var(--radius)'],
    // Container with 16 px padding and a button in its corner: 5 + 16 = 21.
    ['modules/administration/admin.css', '.admin-bar', 'var(--r-panel)'],
    ['modules/modules.css', '.module-review', 'var(--r-panel)'],
    ['modules/hr/new-leave.css', '.leave-section', 'var(--r-panel)'],
    // The tour panel is a container with 16 px padding. It has buttons in its bottom corner: 21.
    ['shell/tour/tour.css', '.tour-panel', 'var(--r-panel)'],
  ])('%s içinde %s köşesi %s olur', (file, selector, expected) => {
    expect(radiusOf(file, selector)).toBe(expected);
  });
});
