import designSource from '@design-source/control-size-config.json';
import designSystem from '@design-source/design-system.json';
import { theme as antdThemeApi, type ThemeConfig } from 'antd';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import { describe, expect, it } from 'vitest';

import { buildRecordAntdTheme, buildRecordCssVariables } from '../views/record/tokens';
import { buildAntdTheme } from './antd-theme';
import { buildDesignCss, darkVariables, rootVariables } from './css-variables';
import {
  cssRadiusViolations,
  popupRadiusSelectors,
  radiusLadder,
  segmentedLargeInnerSelectors,
  segmentedSmallBoxSelector,
  radiusViolations,
} from './radius';
import { inlineRadiusViolations } from './radius-scan';

/** Karar 45: the step list in the `radius.md` guideline. */
const YONERGE = [0, 3, 5, 7, 9, 13, 17, 21, 25, 29];

/** Returns every number field in JSON whose name contains "radius", with its path. */
function radiusNumbers(node: unknown, path = ''): [string, number][] {
  if (Array.isArray(node)) return node.flatMap((v, i) => radiusNumbers(v, `${path}[${i}]`));
  if (node && typeof node === 'object') {
    return Object.entries(node).flatMap(([k, v]) => {
      const p = `${path}.${k}`;
      if (typeof v === 'number' && /radius/i.test(k)) return [[p, v] as [string, number]];
      return radiusNumbers(v, p);
    });
  }
  return [];
}

/** CSS corner values and "N px radius" phrases found in JSON strings. */
function radiusInStrings(node: unknown): string[] {
  if (typeof node === 'string') {
    const css = [...node.matchAll(/radius\s*:\s*([^;\n}]+)/gi)].flatMap((m) =>
      radiusViolations(m[1] ?? ''),
    );
    const prose = [...node.matchAll(/(\d+)\s*px radius/gi)]
      .map((m) => Number(m[1]))
      .filter((n) => !YONERGE.includes(n))
      .map((n) => `${n} px radius`);
    return [...css, ...prose];
  }
  if (Array.isArray(node)) return node.flatMap(radiusInStrings);
  if (node && typeof node === 'object') return Object.values(node).flatMap(radiusInStrings);
  return [];
}

/** All corner tokens antd resolves: global and component level. */
function themeRadii(config: ThemeConfig): [string, unknown][] {
  const global = Object.entries(antdThemeApi.getDesignToken(config)).filter(([k]) =>
    /^borderRadius/.test(k),
  );
  const components = Object.entries(config.components ?? {}).flatMap(([name, tokens]) =>
    Object.entries(tokens as Record<string, unknown>)
      .filter(([k]) => /radius/i.test(k))
      .map(([k, v]) => [`${name}.${k}`, v] as [string, unknown]),
  );
  return [...global, ...components];
}

const offLadder = (pairs: [string, unknown][]) =>
  pairs.filter(([, v]) => typeof v !== 'number' || !YONERGE.includes(v));

describe('köşe basamakları (Karar 45, radius.md)', () => {
  it('kaynaktaki basamak listesi yönergeyle aynıdır', () => {
    expect([...radiusLadder]).toEqual(YONERGE);
  });

  it('denetim izinsiz değeri reddeder, kapsülü ve tokenı ayırır', () => {
    expect(radiusViolations('10px')).toEqual(['10px']);
    expect(radiusViolations('4px 21px')).toEqual(['4px']);
    expect(radiusViolations('21px')).toEqual([]);
    expect(radiusViolations('0')).toEqual([]);
    expect(radiusViolations('var(--card-radius) var(--radius) 0 0')).toEqual([]);
    expect(radiusViolations('50%')).toEqual([]);
    expect(radiusViolations('calc(var(--tag-h) / 2)')).toEqual([]);
    expect(radiusViolations('calc(var(--radius) + 5px)')).toEqual(['calc(var(--radius) + 5px)']);
  });

  it('kapsül yalnız yükseklik tokenının yarısıdır', () => {
    expect(radiusViolations('calc(var(--btn-h-sm) / 2)')).toEqual([]);
    expect(radiusViolations('calc(var(--row-height) / 2)')).toEqual([]);
    expect(radiusViolations('calc(20px / 2)')).toEqual(['calc(20px / 2)']);
    expect(radiusViolations('calc(var(--radius) / 2)')).toEqual(['calc(var(--radius) / 2)']);
    expect(radiusViolations('calc(var(--card-padding) / 2)')).toEqual(['calc(var(--card-padding) / 2)']);
  });

  it('basamak değişkenleri yönergedeki adları ve değerleri taşır (radius.md 7.1)', () => {
    expect(rootVariables()).toMatchObject({
      '--r-none': '0px',
      '--r-micro': '3px',
      '--r-control': '5px',
      '--r-ring': '7px',
      '--r-menu': '9px',
      '--r-surface': '13px',
      '--r-surface-lg': '17px',
      '--r-panel': '21px',
      '--r-shell-sm': '25px',
      '--r-shell': '29px',
    });
    expect(radiusViolations('var(--r-surface-lg) var(--r-menu)')).toEqual([]);
    expect(radiusViolations('var(--r-huge)')).toEqual(['var(--r-huge)']);
  });

  it('CSS içinde tanımlanan köşe değişkeni de denetlenir', () => {
    expect(cssRadiusViolations('.a { --foo-radius: 10px; }')).toEqual(['--foo-radius: 10px']);
    expect(cssRadiusViolations('.a { --r-odd: 4px; }')).toEqual(['--r-odd: 4px']);
    expect(cssRadiusViolations('.a { border-radius: 10px; }')).toEqual(['border-radius: 10px']);
    expect(cssRadiusViolations('.a { border-start-end-radius: 6px }')).toEqual([
      'border-start-end-radius: 6px',
    ]);
    expect(
      cssRadiusViolations('/* --x-radius: 10px */ .a { --foo-radius: 9px; border-radius: var(--foo-radius); }'),
    ).toEqual([]);
  });

  it('CSS metnindeki yorum işareti yorum açmaz, metin bildirim sayılmaz', () => {
    expect(
      cssRadiusViolations('.a::before { content: "/*"; } .b { border-radius: 10px; } .c::after { content: "*/"; }'),
    ).toEqual(['border-radius: 10px']);
    expect(
      cssRadiusViolations(".a::before { content: '/*'; } .b { border-radius: 10px; } .c::after { content: '*/'; }"),
    ).toEqual(['border-radius: 10px']);
    expect(cssRadiusViolations('.a::before { content: "border-radius: 10px"; }')).toEqual([]);
    expect(cssRadiusViolations('.a::before { content: "a\\"b"; } .b { border-radius: 10px; }')).toEqual([
      'border-radius: 10px',
    ]);
  });

  it('TSX içindeki satır içi köşe değeri de denetlenir', () => {
    expect(inlineRadiusViolations('<div style={{ borderRadius: 10 }} />')).toEqual(['borderRadius: 10']);
    expect(inlineRadiusViolations("const s = { borderRadius: '10px' };")).toEqual([
      "borderRadius: '10px'",
    ]);
    expect(inlineRadiusViolations('const t = { borderRadiusLG: 6 };')).toEqual(['borderRadiusLG: 6']);
    expect(inlineRadiusViolations("const v = { '--foo-radius': '10px' };")).toEqual([
      "'--foo-radius': '10px'",
    ]);
    expect(
      inlineRadiusViolations(
        "const ok = { borderRadius: 9, borderRadiusSM: 0, borderTopLeftRadius: '50%', '--x-radius': 'var(--radius)' };",
      ),
    ).toEqual([]);
    // If the value comes from a name, the line passes. Theme and variable tests check that name's value.
    expect(inlineRadiusViolations('const t = { borderRadius: radiusStep.control };')).toEqual([]);
    expect(inlineRadiusViolations('interface P { borderRadius: number }')).toEqual([]);
    expect(inlineRadiusViolations('/** Örnek: borderRadius: 10 */\n// borderRadius: 10\n')).toEqual([]);
  });

  it('tırnak içindeki `/*` yorum açmaz, sonraki kod denetlenir', () => {
    const tail = '\nconst s = { borderRadius: 10 };\n/* son */\n';
    expect(inlineRadiusViolations(`const a = { accept: 'image/*' };${tail}`)).toEqual(['borderRadius: 10']);
    expect(inlineRadiusViolations(`const a = { accept: "image/*" };${tail}`)).toEqual(['borderRadius: 10']);
    expect(inlineRadiusViolations(`const a = \`image/*\`;${tail}`)).toEqual(['borderRadius: 10']);
    // A `/*` inside a line comment does not open a comment either.
    expect(inlineRadiusViolations(`// örnek: image/*${tail}`)).toEqual(['borderRadius: 10']);
    // A quote inside a comment does not open a string. The comment is still removed.
    expect(inlineRadiusViolations("/* don't: borderRadius: 10 */\nconst s = { borderRadius: 4 };")).toEqual([
      'borderRadius: 4',
    ]);
    // A `/*` and `*/` pair inside a string is not a comment either.
    expect(inlineRadiusViolations("const u = 'a/*b*/c'; const s = { borderRadius: 10 };")).toEqual([
      'borderRadius: 10',
    ]);
  });

  it('tırnaklı özellik adı da denetlenir', () => {
    expect(inlineRadiusViolations("<div style={{ 'borderRadius': 10 }} />")).toEqual(["'borderRadius': 10"]);
    expect(inlineRadiusViolations('const s = { "borderTopLeftRadius": \'6px\' };')).toEqual([
      '"borderTopLeftRadius": \'6px\'',
    ]);
    expect(inlineRadiusViolations("const s = { 'borderRadius': 9 };")).toEqual([]);
  });

  it('satıra bölünen geçerli CSS değeri kabul edilir', () => {
    expect(radiusViolations('5px\n9px')).toEqual([]);
    expect(radiusViolations('5px\t9px')).toEqual([]);
    expect(radiusViolations('5px\n10px')).toEqual(['10px']);
    expect(cssRadiusViolations('.a {\n  border-radius: 5px\n    9px;\n}')).toEqual([]);
  });

  it('metnin içindeki köşe yazısı nesne özelliği sayılmaz', () => {
    expect(inlineRadiusViolations('const hint = "borderRadius: 10";')).toEqual([]);
    expect(inlineRadiusViolations("const hint = 'borderRadius: 10';")).toEqual([]);
    expect(inlineRadiusViolations('const hint = `borderRadius: 10`;')).toEqual([]);
    expect(inlineRadiusViolations("const hint = \"'--foo-radius': '10px'\";")).toEqual([]);
    // An object property after a string is still checked.
    expect(inlineRadiusViolations('const hint = "borderRadius: 10"; const s = { borderRadius: 10 };')).toEqual([
      'borderRadius: 10',
    ]);
    // A quoted property name is not a string. This name is still checked.
    expect(inlineRadiusViolations("const s = { 'borderRadius': 10 };")).toEqual(["'borderRadius': 10"]);
  });

  it('CSS özellik adı büyük ve küçük harfe duyarsız denetlenir', () => {
    expect(cssRadiusViolations('.box { BORDER-RADIUS: 10px; }')).toEqual(['BORDER-RADIUS: 10px']);
    expect(cssRadiusViolations('.box { Border-Top-Left-Radius: 6px; }')).toEqual(['Border-Top-Left-Radius: 6px']);
    expect(cssRadiusViolations('.box { BORDER-RADIUS: 5px !IMPORTANT; }')).toEqual([]);
  });

  it('koddan sonra gelen satır yorumu taranmaz', () => {
    expect(inlineRadiusViolations('const x = { padding: 5 }; // borderRadius: 10')).toEqual([]);
    expect(inlineRadiusViolations("const x = { padding: 5 }; // '--foo-radius': '10px'\n")).toEqual([]);
    // The line after a comment is still checked.
    expect(inlineRadiusViolations('const x = 1; // not\nconst s = { borderRadius: 10 };')).toEqual([
      'borderRadius: 10',
    ]);
    // A `//` inside quotes does not open a comment.
    expect(inlineRadiusViolations("const u = 'https://x'; const s = { borderRadius: 10 };")).toEqual([
      'borderRadius: 10',
    ]);
    expect(inlineRadiusViolations('const u = `a//b`; const s = { borderRadius: 10 };')).toEqual([
      'borderRadius: 10',
    ]);
  });

  it('JSX metnindeki kesme işareti sonraki kodu gizlemez (P2)', () => {
    const jsx = "<p>Form'un köşesi</p><div style={{ borderRadius: 10 }} />";
    expect(inlineRadiusViolations(jsx)).toEqual(['borderRadius: 10']);
    expect(inlineRadiusViolations("<p>Don't</p>\n<p>It's</p>\n<i style={{ borderRadius: 10 }} />")).toEqual([
      'borderRadius: 10',
    ]);
    // `//` and `/*` in JSX text do not open a comment.
    expect(inlineRadiusViolations('<a>https://x</a><i style={{ borderRadius: 10 }} />')).toEqual(['borderRadius: 10']);
    expect(inlineRadiusViolations('<a>image/*</a><i style={{ borderRadius: 10 }} />')).toEqual(['borderRadius: 10']);
    // Corner text in JSX text is not a property.
    expect(inlineRadiusViolations('<p>borderRadius: 10</p>')).toEqual([]);
  });

  it('üslü, onaltılı ve ayraçlı sayı değeri tam okunur (P3)', () => {
    expect(inlineRadiusViolations('const s = { borderRadius: 5e1 };')).toEqual(['borderRadius: 5e1']);
    expect(inlineRadiusViolations('const s = { borderRadius: 0x0A };')).toEqual(['borderRadius: 0x0A']);
    expect(inlineRadiusViolations('const s = { borderRadius: 1_0 };')).toEqual(['borderRadius: 1_0']);
    expect(inlineRadiusViolations('const s = { borderRadius: .6e1 };')).toEqual(['borderRadius: .6e1']);
    expect(inlineRadiusViolations('const s = { borderRadius: 9e0 };')).toEqual([]);
    expect(inlineRadiusViolations('const s = { borderRadius: 0x09 };')).toEqual([]);
    expect(inlineRadiusViolations('const s = { borderRadius: 0.5e1 };')).toEqual([]);
  });

  it.each(['a.ts', 'a.mts', 'a.cts'])('%s dosyasında `<T>` JSX etiketi sayılmaz', (name) => {
    const tail = '\nconst style = { borderRadius: 10 };';
    expect(inlineRadiusViolations(`const identity = <T>(x: T) => x;${tail}`, name)).toEqual(['borderRadius: 10']);
    // The old type assertion syntax is not a JSX tag either.
    expect(inlineRadiusViolations(`const n = <number>value;${tail}`, name)).toEqual(['borderRadius: 10']);
  });

  it.each(['a.tsx', 'a.js', 'a.jsx', 'a.mjs', 'a.cjs'])('%s dosyasında JSX metninden sonraki kod denetlenir', (name) => {
    const jsx = "const a = <p>Form'un</p>;\nconst style = { borderRadius: 10 };";
    expect(inlineRadiusViolations(jsx, name)).toEqual(['borderRadius: 10']);
  });

  // A wrapper only changes the type or groups the value. The value is still the literal value.
  const wrappers = [
    '<number>10',
    '<const>10',
    '10 as number',
    '10 satisfies number',
    '10!',
    '(10)',
    '(<number>(10 as number))',
    '((10 satisfies number)!)',
    "<string>'10px'",
    "'10px'!",
    '-<number>10',
    '-(10)',
    '<number>-10',
    '+10',
    '+(<number>10)',
  ];

  it.each(wrappers)('`.ts` dosyasında `%s` yazımı denetimden kaçmaz', (value) => {
    expect(inlineRadiusViolations(`const s = { borderRadius: ${value} };`, 'a.ts')).toEqual([`borderRadius: ${value}`]);
  });

  // Both branches of a conditional value are checked. No disallowed corner even when the condition is false.
  it.each([
    ['compact ? 5 : 10', 'a.tsx'],
    ['compact ? 10 : 5', 'a.tsx'],
    ['compact ? (<number>10) : 5', 'a.ts'],
    ['a ? (b ? 5 : 10) : 9', 'a.tsx'],
    ['a ? 9 : (b ? 5 : 10)', 'a.tsx'],
    ["compact ? '5px' : '10px'", 'a.tsx'],
    ['(compact ? 5 : 10) as number', 'a.ts'],
  ])('koşullu `%s` yazımı denetimden kaçmaz (%s)', (value, name) => {
    expect(inlineRadiusViolations(`const s = { borderRadius: ${value} };`, name)).toEqual([`borderRadius: ${value}`]);
  });

  it('iki dalı da izinli ya da ad olan koşullu değer geçer', () => {
    for (const value of ['compact ? 5 : 9', 'a ? (b ? 5 : 9) : 0', 'compact ? size : 9', 'compact ? size : other']) {
      expect(inlineRadiusViolations(`const s = { borderRadius: ${value} };`, 'a.tsx')).toEqual([]);
    }
  });

  // Every number and string leaf in the value is checked.
  // Fallback values, commas and unknown expressions are scanned too.
  it.each([
    'radius ?? 10',
    'radius || 10',
    'on && 10',
    '(a, 10)',
    "radius ?? '10px'",
    'a ?? (b || (on && 10))',
    'compact ? 5 : (radius ?? 10)',
    '(radius ?? <number>10) as number',
    '[10][0]',
    '5 + 5',
    '2 * 5',
    '(radius ?? 10) * 1',
    "size + '10px'",
    '`${size}px 10px`',
    '`10px`',
    '-(radius ?? 10)',
    '(() => 10)()',
    "10 + 'px'",
    '`${10}px`',
    "'1' + '0px'",
    "(5 + 5) + 'px'",
    "'5' * 2",
    '20 / 2',
    "'20' / '2'",
    '30 % 20',
    '10 ** 1',
    "-'-10'",
    "+'10'",
    '5 << 1',
    '8 | 2',
    "'10' - 0",
    '~~10',
    '(<number>10) * (1 as number)',
    '(compact ? 3 : 5) * 2',
    '(compact ? 4 : 5) * 2',
    "(a ? 5 : 10) + 'px'",
    '(a ? 1 : 2) * (b ? 3 : 5)',
    '-(a ? 10 : 4)',
    '(a ?? 5) * 2',
    '(a || 5) * 2',
    '(a && 5) * 2',
    '(a ? (b ? 3 : 5) : 4) * 2',
    '(a ? 3 : size) * 2',
    '(compact ? 0 : 2) && 10',
    '(a ? 0 : 4) || 5',
    '(a ? 0 : 4) ?? 5',
    '(a ? 0 : 2) ?? 5',
    'radius ?? 10',
    'on && 10',
    '(count ?? 10) || 5',
    '(count || 10) || 5',
    // Fully constant values in template strings and concatenation follow the plain string rule.
    // All units are included.
    '`${size}px 10%`',
    "size + 'px 10%'",
    '`${size}px 1em`',
    '`${size}px 1rem`',
    '`${size}px / 10px`',
    '`10% ${size}px`',
    "'10% ' + size + 'px'",
    "size + 'px' + ' 10%'",
    '`${size}px ${a ? 5 : 10}%`',
    '`${size}px inherit`',
    '`calc(${size}px + 1em)`',
    '`${size}0px`',
    "(a + b) + 'px 2vw'",
    // A unit next to the placeholder may only be `px`.
    // An unknown number in another unit cannot be checked against the steps.
    "size + 'rem'",
    '`${size}rem`',
    "size + 'em'",
    '`${size}%`',
    "size + '%'",
    "size + 'vw'",
    '`${size}vh`',
    '`${size}ch`',
    '`${size}pt`',
    '`${size}rem 5px`',
    '`5px ${size}rem`',
    "size + 'REM'",
    "size + 'Rem'",
    '`${a}${b}rem`',
    "(a ? size : other) + 'rem'",
    '`calc(${size}rem + 5px)`',
    '`calc(5px + ${size}em)`',
    '`-${size}rem`',
    "size + 'pxx'",
    "size + ('r' + 'em')",
    '`${size}${a ? "px" : "rem"}`',
  ])('`%s` yazımındaki izinsiz yaprak denetimden kaçmaz', (value) => {
    expect(inlineRadiusViolations(`const s = { borderRadius: ${value} };`, 'a.ts')).toEqual([`borderRadius: ${value}`]);
  });

  it('bütün yaprakları izinli ya da ad olan değer geçer', () => {
    for (const value of [
      '18 / 2',
      '3 ** 2',
      '4 | 1',
      "'3' * 3",
      'radius ?? 5',
      'radius || 9',
      'on && 5',
      '(a, 9)',
      "radius ?? '5px'",
      'a ?? (b || (on && 9))',
      'radius ?? size',
      'size > 10 ? 5 : 9',
      'a === 10 ? 5 : 9',
      '4 + 5',
      'choice.tag.height / 2',
      "source.radius.default + 'px'",
      '`${size}px`',
      '`${size}px ${other}px`',
      'theme.radius(10)',
      'steps[10]',
      "9 + 'px'",
      '`${9}px`',
      "'0' + '9px'",
      "(4 + 5) + 'px'",
      '(compact ? 3 : 0) * 3',
      "(a ? 5 : 9) + 'px'",
      '(a ? 3 : 0) * (b ? 1 : 3)',
      'compact ? 0 : height / 2',
      '(a ? size : 3) * 3',
      '(compact ? 0 : 2) && 5',
      '(a ? 0 : 3) || 5',
      '(a ? 0 : 3) ?? 5',
      '5 ?? 10',
      '(count ?? 10) && theme.radius',
      '(count || 10) && theme.radius',
      '(a ? 10 : b) && 5',
      '((count ?? 10) && size) * 3',
      '`${size}px 5px`',
      '`${size}px / 9px`',
      '`${size}px 50%`',
      "size + 'px'",
      "size + 'px 5px'",
      '`${size}px ${a ? 5 : 9}px`',
      '`calc(${height}px / 2)`',
      '`${size}px var(--r-menu)`',
      "size + 'Px'",
      '`${size}PX`',
      'height / 2',
      '`var(--${name}-radius)`',
      '`${size}${a ? "px" : "PX"}`',
    ]) {
      expect(inlineRadiusViolations(`const s = { borderRadius: ${value} };`, 'a.ts')).toEqual([]);
    }
  });

  it('olası sonuç sayısı sınırı aşınca da metnin sabit değerleri denetlenir', () => {
    // Seven conditions give 128 possible results. The limit is 64, so the leaf scan rule runs.
    const many = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((name) => `(${name} ? x${name} : '')`).join(' + ');
    const scan = (value: string) => inlineRadiusViolations(`const s = { borderRadius: ${value} };`, 'a.ts').length;
    expect(scan(`\`\${${many}}px 10%\``)).toBe(1);
    expect(scan(`(${many}) + 'px 10%'`)).toBe(1);
    expect(scan(`'10% ' + (${many})`)).toBe(1);
    expect(scan(`\`\${${many}}px 5px\``)).toBe(0);
    expect(scan(`(${many}) + 'px'`)).toBe(0);
    expect(scan(`(${many}) + 'rem'`)).toBe(1);
    expect(scan(`\`\${${many}}rem 5px\``)).toBe(1);
    expect(scan(`\`\${${many}}%\``)).toBe(1);
  });

  it('kapanmayan parantez ve yer tutucu işareti sabit değeri gizlemez', () => {
    const scan = (value: string) => inlineRadiusViolations(`const s = { borderRadius: ${value} };`, 'a.ts').length;
    expect(scan('`${open}) 10%`')).toBe(1);
    expect(scan("`${size}px 10%\uE000`")).toBe(1);
    expect(scan('`${size}px ${radius ?? 10}px`')).toBe(1);
    expect(scan('`${size}px ${radius ?? 9}px`')).toBe(0);
  });

  it('sarmalanmış izinli değer geçer, sarmalanmış ad taranmaz', () => {
    const allowed = ['<number>9', '9 satisfies number', '9!', '(<number>(9 as number))', '+9', '-(<number>0)'];
    for (const value of [...allowed, '<number>size', 'size!', '-size', '+size']) {
      expect(inlineRadiusViolations(`const s = { borderRadius: ${value} };`, 'a.ts')).toEqual([]);
    }
  });

  it.each([
    ['control-size-config.json', designSource],
    ['design-system.json', designSystem],
  ])('%s içindeki bütün köşe sayıları basamak listesindedir',(_name, json) => {
    expect(offLadder(radiusNumbers(json))).toEqual([]);
  });

  it.each([
    ['control-size-config.json', designSource],
    ['design-system.json', designSystem],
  ])('%s içindeki CSS ve açıklama metinlerinde izinsiz köşe yoktur', (_name, json) => {
    expect(radiusInStrings(json)).toEqual([]);
  });

  it('24 px iç boşluklu kart 21 px köşe alır', () => {
    expect(designSource.cards.padding).toBe(24);
    expect(designSource.cards.radius).toBe(21);
    expect(rootVariables()['--card-radius']).toBe('21px');
    expect(buildRecordCssVariables('light')).toMatchObject({ '--rv-card-radius': '21px' });
  });

  it('köşe CSS değişkenleri basamaktadır', () => {
    const all = {
      ...rootVariables(),
      ...darkVariables(),
      ...buildRecordCssVariables('light'),
      ...buildRecordCssVariables('dark'),
    };
    const vars = Object.entries(all).filter(([k]) => /radius/.test(k));
    expect(vars.length).toBeGreaterThan(0);
    expect(vars.flatMap(([, v]) => radiusViolations(String(v)))).toEqual([]);
  });

  it.each(['light', 'dark'] as const)('%s antd temasının bütün köşe tokenları basamaktadır', (mode) => {
    const built = buildAntdTheme(mode);
    expect(offLadder(themeRadii(built))).toEqual([]);
    expect(built.components?.Card?.borderRadiusLG).toBe(21);
  });

  it.each(['light', 'dark'] as const)('%s kayıt temasının bütün köşe tokenları basamaktadır', (mode) => {
    expect(offLadder(themeRadii(buildRecordAntdTheme(mode)))).toEqual([]);
  });

  it('kontrol köşesi her boyutta 5 px kalır (Kural 1)', () => {
    const { components } = buildAntdTheme('light');
    for (const name of [
      'Button',
      'Input',
      'InputNumber',
      'Select',
      'DatePicker',
      'Cascader',
      'Mentions',
      'Radio',
      'Pagination',
      'ColorPicker',
      'Space',
    ] as const) {
      const c = components?.[name] as Record<string, unknown> | undefined;
      for (const key of ['borderRadius', 'borderRadiusSM', 'borderRadiusLG']) {
        expect(c?.[key], `${name}.${key}`).toBe(5);
      }
    }
  });

  it('açılır kutu 9 px köşe alır, kontrol 5 px kalır (radius.md 5.3)', () => {
    const rules = buildDesignCss()
      .split('\n')
      .filter((line) => line.includes('border-radius: var(--r-menu)'));
    expect(rules).toHaveLength(1);
    const selectors = (rules[0] ?? '').split('{')[0] ?? '';
    for (const [name, selector] of Object.entries(popupRadiusSelectors)) {
      expect(selectors, name).toContain(selector);
    }
    expect(Object.keys(popupRadiusSelectors)).toEqual(['Select', 'Cascader', 'Mentions', 'DatePicker']);
    expect(rootVariables()['--r-menu']).toBe('9px');
    // The project's own attached popup is outside this rule. It gets 5 px by the source decision.
    expect(popupRadiusSelectors.Select).toContain(':not(.atonota-control-popup)');
  });

  it('büyük Segmented kontrolünde kap 7 px, iç öğe 5 px olur', () => {
    // antd 6.7.2 (as 5.29.3): the container reads `borderRadius`, the large container `borderRadiusLG`,
    // and the large item and indicator `borderRadius`.
    // One token cannot hold two values, so the large item's corner is set by a separate rule.
    expect(buildAntdTheme('light').components?.Segmented).toMatchObject({
      borderRadius: 7,
      borderRadiusSM: 5,
      borderRadiusLG: 7,
    });
    const rules = buildDesignCss()
      .split('\n')
      .filter((line) => line.includes('.ant-segmented-lg') && line.includes('border-radius'));
    expect(rules).toEqual([`${segmentedLargeInnerSelectors.join(', ')} { border-radius: var(--r-control); }`]);
    expect(rootVariables()['--r-control']).toBe('5px');
    expect(segmentedLargeInnerSelectors).toHaveLength(2);
    for (const selector of segmentedLargeInnerSelectors) {
      // The antd rule has three classes. This rule beats it with four. The round form stays a capsule.
      expect(selector).toMatch(
        /^\.ant-segmented\.ant-segmented-lg:not\(\.ant-segmented-shape-round\) \.ant-segmented-(item|thumb)$/,
      );
    }
  });

  describe('Segmented bütün boyutlarda kap 7 px, iç öğe 5 px olur', () => {
    type Token = 'borderRadiusXS' | 'borderRadiusSM' | 'borderRadius' | 'borderRadiusLG';
    /** antd 6.7.2 (as 5.29.3) `segmented/style/index.js`: the token the container and item read at each size. */
    const ANTD: Record<'middle' | 'large' | 'small', { box: Token; inner: Token }> = {
      middle: { box: 'borderRadius', inner: 'borderRadiusSM' },
      large: { box: 'borderRadiusLG', inner: 'borderRadius' },
      small: { box: 'borderRadiusSM', inner: 'borderRadiusXS' },
    };
    const SUFFIX = { middle: '', large: '-lg', small: '-sm' } as const;

    /** Returns the px value if the design CSS sets a corner for this selector. */
    function cssOverride(selector: string): number | undefined {
      const vars = rootVariables();
      for (const line of buildDesignCss().split('\n')) {
        const [head, body] = line.split('{');
        if (!head || !body || !head.includes('.ant-segmented')) continue;
        if (!head.split(',').some((part) => part.trim() === selector)) continue;
        const name = /border-radius:\s*var\((--r-[\w-]+)\)/.exec(body)?.[1];
        if (name) return Number.parseInt(vars[name] ?? '', 10);
      }
      return undefined;
    }

    it('testteki token tablosu antd kaynağıyla aynıdır', () => {
      const require = createRequire(import.meta.url);
      const pkg = require('antd/package.json') as { version: string };
      // If the antd version changes, re-read the table from the source.
      expect(pkg.version).toBe('6.7.2');
      const src = readFileSync(require.resolve('antd/es/segmented/style/index.js'), 'utf8').replace(/\s+/g, ' ');
      const cls = '\\$\\{componentCls\\}';
      const inner = `\\[\`${cls}-item, ${cls}-thumb\`\\]: \\{ borderRadius: token\\.(\\w+) \\}`;
      const sized = (size: string) =>
        new RegExp(`\\[\`&${cls}-${size}\`\\]: \\{ borderRadius: token\\.(\\w+),.*?${inner}`).exec(src);
      expect(/background: token\.trackBg, borderRadius: token\.(\w+),/.exec(src)?.[1]).toBe(ANTD.middle.box);
      expect(new RegExp(`\\[\`${cls}-item\`\\]: \\{.*?borderRadius: token\\.(\\w+),`).exec(src)?.[1]).toBe(
        ANTD.middle.inner,
      );
      expect(sized('lg')?.slice(1, 3)).toEqual([ANTD.large.box, ANTD.large.inner]);
      expect(sized('sm')?.slice(1, 3)).toEqual([ANTD.small.box, ANTD.small.inner]);
    });

    for (const size of ['middle', 'large', 'small'] as const) {
      it(`${size} boyut`, () => {
        const tokens = antdThemeApi.getDesignToken(buildAntdTheme('light')) as unknown as Record<Token, number>;
        const own = (buildAntdTheme('light').components?.Segmented ?? {}) as Partial<Record<Token, number>>;
        const token = (name: Token) => own[name] ?? tokens[name];
        const root = `.ant-segmented.ant-segmented${SUFFIX[size]}:not(.ant-segmented-shape-round)`;
        const box = size === 'middle' ? undefined : cssOverride(root);
        expect(box ?? token(ANTD[size].box), 'kap').toBe(7);
        for (const part of ['item', 'thumb']) {
          const override = size === 'middle' ? undefined : cssOverride(`${root} .ant-segmented-${part}`);
          expect(override ?? token(ANTD[size].inner), part).toBe(5);
        }
      });
    }

    it('küçük kabın kuralı antd kuralını geçer, yuvarlak biçim kapsül kalır', () => {
      // The antd rule has two classes. This rule has three.
      expect(segmentedSmallBoxSelector).toBe('.ant-segmented.ant-segmented-sm:not(.ant-segmented-shape-round)');
    });
  });

  it('köşeli parantezle yazılan sabit anahtar da denetlenir', () => {
    const bad = (src: string) => inlineRadiusViolations(src, 'x.tsx').length;
    expect(bad("const s = { ['borderRadius']: 10 };")).toBe(1);
    expect(bad('const s = { [`borderRadius`]: 10 };')).toBe(1);
    expect(bad("const s = { ['border' + 'Radius']: 10 };")).toBe(1);
    expect(bad("const s = { ['borderTopLeftRadius']: 10 };")).toBe(1);
    expect(bad("const s = { ['border-radius']: 10 };")).toBe(1);
    expect(bad("const s = { 'border-radius': 10 };")).toBe(1);
    expect(bad("const s = { ['--foo-radius']: '10px' };")).toBe(1);
    expect(bad('<div style={{ [`border${"Radius"}`]: 10 }} />')).toBe(1);
    expect(bad("const s = { ['borderRadius']: 5, ['border' + 'Radius']: 9 };")).toBe(0);
    // A key that cannot be computed is not a corner.
    expect(bad('const s = { [key]: 10 };')).toBe(0);
    expect(bad("const s = { ['color']: 10 };")).toBe(0);
  });

  it('koşula bağlı anahtar adının olası sonuçlarından biri köşe adıysa değer denetlenir', () => {
    const bad = (src: string) => inlineRadiusViolations(src, 'x.tsx').length;
    expect(bad("const s = { [compact ? 'borderRadius' : 'padding']: 10 };")).toBe(1);
    expect(bad("const s = { [compact ? 'borderRadius' : 'padding']: 5 };")).toBe(0);
    expect(bad("const s = { [a ?? 'borderRadius']: 10 };")).toBe(1);
    expect(bad("const s = { [a || 'borderRadius']: 10 };")).toBe(1);
    expect(bad("const s = { [a && 'borderRadius']: 10 };")).toBe(1);
    expect(bad("const s = { [(a ? 'x' : 'y') + 'Radius']: 10 };")).toBe(0);
    expect(bad("const s = { [(a ? 'border' : 'x') + 'Radius']: 10 };")).toBe(1);
    expect(bad("const s = { [compact ? 'padding' : 'margin']: 10 };")).toBe(0);
  });

  it('CSS yorumu iki köşe değerini birleştirmez', () => {
    expect(cssRadiusViolations('.a { border-radius: 5px/**/9px }')).toEqual([]);
    expect(cssRadiusViolations('.a { border-radius: 5px/**/10px }')).toEqual(['border-radius: 5px 10px']);
    expect(cssRadiusViolations('.a { /* ; { } */ border-radius: 10px }')).toEqual(['border-radius: 10px']);
  });

  it('CSS koşul parantezindeki köşe bildirimi ihlal sayılmaz, içerideki sayılır', () => {
    expect(cssRadiusViolations('@supports (border-radius: 5px) { .card { border-radius: 21px; } }')).toEqual([]);
    expect(cssRadiusViolations('@supports (border-radius: 10px) { .card { border-radius: 10px; } }')).toEqual([
      'border-radius: 10px',
    ]);
    expect(cssRadiusViolations('@media (min-width: 40px) { .a { border-radius: 10px } }')).toEqual([
      'border-radius: 10px',
    ]);
    expect(cssRadiusViolations('@container card (min-width: 20px) { .a { --foo-radius: 5px } }')).toEqual([]);
    expect(
      cssRadiusViolations('@supports not (border-radius: 6px) { .a { border-radius: 6px } }'),
    ).toEqual(['border-radius: 6px']);
  });

  it('TypeScript içinde üretilen tasarım CSS\'i köşe denetiminden geçer', () => {
    const css = buildDesignCss();
    // The check also passes on empty text, so corner declarations are counted separately.
    expect((css.match(/border-radius\s*:/g) ?? []).length).toBeGreaterThanOrEqual(1);
    expect((css.match(/--r-[\w-]+\s*:/g) ?? []).length).toBe(10);
    expect(cssRadiusViolations(css)).toEqual([]);
    expect(cssRadiusViolations(`${css}\n.x { border-radius: 10px; }`)).toEqual(['border-radius: 10px']);
  });
});
