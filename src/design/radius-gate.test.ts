import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { findRadiusViolations } from '../../scripts/radius-gate.mjs';

describe('authored radius gate', () => {
  it.each(['10px', '12px', '5px 10px', '5px / 12px', 'var(--r-panel, 10px)'])(
    'rejects forbidden CSS radius %s',
    (value) => {
      expect(
        findRadiusViolations(`.card { border-radius: ${value}; }`, 'src/card.css'),
      ).not.toEqual([]);
    },
  );
  it('checks logical corners, custom radius tokens and theme literals', () => {
    for (const css of [
      'border-start-start-radius: 10px',
      '--card-radius: 12px',
      '--r-panel: 10px',
    ]) {
      expect(findRadiusViolations(`.card { ${css}; }`, 'src/card.css')).not.toEqual([]);
    }
    for (const code of [
      'const theme = { borderRadiusLG: 10 };',
      'const theme = { "borderRadiusSM": 12 };',
    ]) {
      expect(findRadiusViolations(code, 'src/design/antd-theme.ts')).not.toEqual([]);
    }
  });
  it.each(['0', '3px', '21px', 'var(--r-panel)', '50%', 'calc(var(--height) / 2)', 'inherit'])(
    'accepts step, token, capsule or inherited value %s',
    (value) => {
      expect(findRadiusViolations(`.card { border-radius: ${value}; }`, 'src/card.css')).toEqual(
        [],
      );
    },
  );
  it('checks the central radius token object and ignores unrelated geometry', () => {
    expect(
      findRadiusViolations(
        'export const radius = { control: 10, card: 12 };',
        'src/design/tokens.ts',
      ),
    ).toHaveLength(2);
    expect(findRadiusViolations('const eye = { radius: 2.2 };', 'src/mascot/Owl.tsx')).toEqual([]);
  });

  it('checks CSS stored in theme string literals', () => {
    expect(
      findRadiusViolations(
        'const rules = [".card { border-radius: 10px; }"];',
        'src/design/css-variables.ts',
      ),
    ).toHaveLength(1);
  });

  it('does not confuse spacing, comments or computed radii with authored corners', () => {
    expect(
      findRadiusViolations(
        '/* border-radius: 10px; */ .card { padding: 12px; border-radius: 21px; }',
        'src/card.css',
      ),
    ).toEqual([]);
    expect(
      findRadiusViolations('const style = { borderRadius: h / 2 };', 'src/design/theme.ts'),
    ).toEqual([]);
  });
  it('rejects JSON corner values and embedded CSS but permits unrelated dimensions', () => {
    for (const value of [
      { cards: { radius: 10 } },
      { radius: { default: 12 } },
      { derived: { css: ':root { --card-radius: 10px; }' } },
    ]) {
      expect(
        findRadiusViolations(JSON.stringify(value), 'design/source/control-size-config.json'),
      ).not.toEqual([]);
    }
    expect(
      findRadiusViolations(
        JSON.stringify({ cards: { radius: 21, padding: 24 }, fontSize: 12 }),
        'design/source/control-size-config.json',
      ),
    ).toEqual([]);
  });
  // ProPR bulgusu 2: birim büyük-küçük harf ayırmadan okunur. `px` ve `%` dışındaki birim hatadır.
  it.each(['10pt', '10PX', '0.5rem', '1em', '5PT', '21pt', '2vmin', '1.5ch'])(
    'rejects unknown or off-ladder unit %s',
    (value) => {
      expect(
        findRadiusViolations(`.card { border-radius: ${value}; }`, 'src/card.css'),
      ).toHaveLength(1);
    },
  );
  it('accepts a ladder step written with an upper-case px unit', () => {
    expect(findRadiusViolations('.card { border-radius: 21PX; }', 'src/card.css')).toEqual([]);
  });

  // ProPR bulgusu 3: TS ve TSX içindeki öteki yazımlar da denetlenir.
  it.each([
    'const style = { borderRadius: `10px` };',
    'const style = { borderRadius: on ? 10 : 5 };',
    'const style = { borderRadius: on ? 5 : "10px" };',
    'const style = { borderRadius: "10px" as string };',
    'const style = { borderRadius: (10) };',
    'const style = { borderRadius: value ?? 10 };',
    'const style = { borderRadius: value || "10px" };',
    'const style = { borderRadius: 10 satisfies number };',
    'const style = { borderRadius: `10px ${other}` };',
    'const style = { "border-radius": "10px" };',
    'el.style.borderRadius = "10px";',
    'el.style.borderTopLeftRadius = on ? "10px" : "5px";',
    'el.style["borderRadius"] = "10px";',
    'el.style.setProperty("border-radius", "10px");',
    'el.style.setProperty("--r-panel", "10px");',
    'const node = <div style={{ borderRadius: on ? 10 : 5 }} />;',
  ])('rejects the TS and TSX spelling %s', (code) => {
    expect(findRadiusViolations(code, 'src/shell/Card.tsx')).toHaveLength(1);
  });
  it.each([
    'const style = { borderRadius: `21px` };',
    'const style = { borderRadius: on ? 21 : 5 };',
    'const style = { borderRadius: "21px" as string };',
    'const style = { borderRadius: `${size}px` };',
    'const style = { borderRadius: on ? h / 2 : 5 };',
    'const style = { borderRadius: innerRadius(21, 12) };',
    'el.style.borderRadius = "5px";',
    'el.style.borderRadius = `${size}px`;',
    'el.style.setProperty("border-radius", "var(--r-panel)");',
    'el.style.setProperty("padding", "10px");',
    'el.style.padding = "10px";',
  ])('accepts the TS and TSX spelling %s', (code) => {
    expect(findRadiusViolations(code, 'src/shell/Card.tsx')).toEqual([]);
  });

  // ProPR bulgusu 4: adında "radius" geçen her nesne köşe token haritası değildir.
  it('does not report spacing inside an object whose name only contains "radius"', () => {
    for (const code of [
      'const radiusBox = { padding: 12 };',
      'const radiusDemo = { gap: 10, layout: { padding: 12 } };',
      'const config = { radiusPreview: { width: 110 } };',
    ]) {
      expect(findRadiusViolations(code, 'src/shell/Card.tsx')).toEqual([]);
    }
  });
  it('still checks token maps named radius, radii or ending with Radius', () => {
    for (const code of [
      'const radii = { card: 10 };',
      'const cardRadius = { sm: 10 };',
      'const theme = { radius: { card: 10 } };',
      'const radiusTokens = { card: 10 };',
      'const radiusBox = { borderRadius: 10 };',
    ]) {
      expect(findRadiusViolations(code, 'src/shell/Card.tsx')).toHaveLength(1);
    }
  });

  // ProPR bulgusu 1 (ikinci inceleme): çağrı hesaplanan değerdir. Kapı çağrının içine girmez.
  it.each([
    'const panelRadius = outerRadius([{ r: 5, dx: 24, dy: 24 }], { w: 320, h: 48 });',
    'const cardRadius = outerRadius([{ r: 4, dx: 10, dy: 10 }]);',
    'const style = { borderRadius: outerRadius([{ r: 4, dx: 10, dy: 10 }], { w: 30, h: 30 }) };',
    'const radii = { card: outerRadius([{ r: 4, dx: 10, dy: 10 }]), control: 5 };',
    'const cardRadius = innerRadius(21, 4);',
    'const cardRadius = () => outerRadius([{ r: 4, dx: 10, dy: 10 }]);',
  ])('accepts the computed radius %s', (code) => {
    expect(findRadiusViolations(code, 'src/shell/Card.tsx')).toEqual([]);
  });
  it.each([
    'const style = { borderRadius: 10 };',
    'const radii = { card: outerRadius([{ r: 4, dx: 10, dy: 10 }]), control: 10 };',
    'const cardRadius = Object.freeze({ sm: 10 });',
    'const panelRadius = pick({ borderRadius: 10 });',
    'const panelRadius = () => ({ borderRadius: 10 });',
  ])('still rejects the authored corner %s', (code) => {
    expect(findRadiusViolations(code, 'src/shell/Card.tsx')).toHaveLength(1);
  });

  // ProPR bulgusu 5: satır, bildirimin kendi satırıdır.
  it('reports the line of the declaration itself', () => {
    expect(
      findRadiusViolations('.card {\n  color: red;\n  border-radius: 10px;\n}\n', 'src/card.css'),
    ).toEqual([{ file: 'src/card.css', line: 3, reason: 'border-radius: 10px' }]);
    expect(
      findRadiusViolations(
        '.a { border-radius: 5px; }\n\n.b {\n  padding: 0;\n\n  border-radius:\n    10px;\n}\n',
        'src/card.css',
      ),
    ).toEqual([{ file: 'src/card.css', line: 6, reason: 'border-radius: 10px' }]);
    expect(
      findRadiusViolations(
        'const a = 1;\nconst css = `\n.card {\n  color: red;\n  border-radius: 10px;\n}`;\n',
        'src/design/css-variables.ts',
      ),
    ).toEqual([{ file: 'src/design/css-variables.ts', line: 5, reason: 'border-radius: 10px' }]);
    expect(
      findRadiusViolations(
        'const style = {\n  borderRadius: on\n    ? 5\n    : 10,\n};\n',
        'src/shell/Card.tsx',
      ),
    ).toEqual([{ file: 'src/shell/Card.tsx', line: 4, reason: 'borderRadius: 10' }]);
  });

  // ProPR bulgusu 8: hesaplanan değer denetlenmez (AGENTS.md "Köşe kuralları").
  it('does not report numbers inside calc, min, max or clamp', () => {
    for (const value of [
      'calc(var(--r-panel) - 1px)',
      'calc(var(--r-panel) - var(--pad, 12px))',
      'max(calc(var(--r-panel) - 12px), 2px)',
      'min(1rem, 4vw)',
      'CLAMP(2px, 1vw, 10px)',
    ]) {
      expect(findRadiusViolations(`.card { border-radius: ${value}; }`, 'src/card.css')).toEqual(
        [],
      );
    }
  });
  it('still reports an authored literal next to a computed value', () => {
    expect(
      findRadiusViolations(
        '.card { border-radius: calc(var(--r-panel) - 1px) 10px; }',
        'src/card.css',
      ),
    ).toEqual([{ file: 'src/card.css', line: 1, reason: 'border-radius: 10px' }]);
  });

  it('fails the executable gate for a new invalid CSS file', () => {
    const root = mkdtempSync(join(tmpdir(), 'radius-gate-'));
    try {
      mkdirSync(join(root, 'src'), { recursive: true });
      writeFileSync(join(root, 'src/new-card.css'), '.card { border-radius: 10px; }');
      const result = spawnSync(process.execPath, ['scripts/radius-gate.mjs', root], {
        encoding: 'utf8',
      });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('src/new-card.css');
      expect(result.stderr).toContain('10px');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
  it('enforces the gate on current CSS, theme and source config in npm test', () => {
    expect(() =>
      execFileSync(process.execPath, ['scripts/radius-gate.mjs'], { encoding: 'utf8' }),
    ).not.toThrow();
  });
  it('reports JSON property paths without inventing source line numbers', () => {
    const root = mkdtempSync(join(tmpdir(), 'radius-gate-'));
    try {
      mkdirSync(join(root, 'design/source'), { recursive: true });
      writeFileSync(join(root, 'design/source/control-size-config.json'), JSON.stringify({ cards: { radius: 10 } }, null, 2));
      const result = spawnSync(process.execPath, ['scripts/radius-gate.mjs', root], { encoding: 'utf8' });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('control-size-config.json: cards.radius: 10');
      expect(result.stderr).not.toContain('.json:1:');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
