import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

import { findWrapViolations, readWrapAllowList, scanWrapProject } from '../../scripts/wrap-gate.mjs';

describe('wrap gate: overflow-wrap: anywhere', () => {
  it('fails a heading rule that uses overflow-wrap: anywhere', () => {
    const css = ['.title {', '  color: red;', '}', '', 'h2 {', '  overflow-wrap: anywhere;', '}'].join(
      '\n',
    );
    const violations = findWrapViolations(css, 'src/shell/a.css');
    expect(violations).toHaveLength(1);
    expect(violations[0]).toMatchObject({ file: 'src/shell/a.css', line: 6 });
    expect(violations[0]?.reason).toContain('heading');
  });

  it('fails a table cell rule that uses overflow-wrap: anywhere', () => {
    const css = '.grid td,\n.grid th { word-break: normal; overflow-wrap: anywhere; }';
    const violations = findWrapViolations(css, 'src/views/b.css');
    expect(violations).toHaveLength(1);
    expect(violations[0]).toMatchObject({ file: 'src/views/b.css', line: 2 });
    expect(violations[0]?.reason).toContain('table cell');
  });

  it('also catches the word-wrap alias and Ant Design table cells', () => {
    expect(findWrapViolations('.ant-table-cell { word-wrap: anywhere; }', 'src/a.css')).toHaveLength(1);
    expect(findWrapViolations('[role="columnheader"] { overflow-wrap:anywhere }', 'src/a.css')).toHaveLength(1);
    expect(findWrapViolations('.ant-typography h1 { overflow-wrap: anywhere }', 'src/a.css')).toHaveLength(1);
  });

  it('reads the outer rule when it holds a nested rule', () => {
    const media = 'td { overflow-wrap: anywhere; @media (min-width: 600px) { color: inherit; } }';
    expect(findWrapViolations(media, 'src/a.css')).toHaveLength(1);
    const hover = ['h2 {', '  overflow-wrap: anywhere;', '  &:hover {', '    color: red;', '  }', '}'].join(
      '\n',
    );
    const violations = findWrapViolations(hover, 'src/a.css');
    expect(violations).toHaveLength(1);
    expect(violations[0]).toMatchObject({ line: 2, selector: 'h2' });
  });

  it('joins a nested selector with its parent selector', () => {
    const cell = findWrapViolations('table { & td { overflow-wrap: anywhere } }', 'src/a.css');
    expect(cell).toHaveLength(1);
    expect(cell[0]?.reason).toContain('table cell');
    expect(findWrapViolations('.grid { th { overflow-wrap: anywhere } }', 'src/a.css')).toHaveLength(1);
    expect(findWrapViolations('.note { & a { overflow-wrap: anywhere } }', 'src/a.css')).toEqual([]);
  });

  it('still catches a table cell rule inside @media and @container', () => {
    expect(
      findWrapViolations('@media (min-width: 1px) { td { overflow-wrap: anywhere } }', 'src/a.css'),
    ).toHaveLength(1);
    expect(
      findWrapViolations('@container card (min-width: 1px) { td { overflow-wrap: anywhere } }', 'src/a.css'),
    ).toHaveLength(1);
  });

  it('allows overflow-wrap: anywhere on a link', () => {
    expect(findWrapViolations('.note a { overflow-wrap: anywhere; }', 'src/a.css')).toEqual([]);
    expect(findWrapViolations('a.long-url { overflow-wrap: anywhere; }', 'src/a.css')).toEqual([]);
  });

  it('flags anywhere on other elements unless the rule is in the allow list', () => {
    const css = '.list { overflow-wrap: anywhere; }';
    expect(findWrapViolations(css, 'src/a.css')).toHaveLength(1);
    const allow = [{ dosya: 'src/a.css', secici: '.list', sahip: 'AJA-1', neden: 'a reason that is long' }];
    expect(findWrapViolations(css, 'src/a.css', allow)).toEqual([]);
  });

  it('allows break-word and normal everywhere', () => {
    expect(findWrapViolations('h1, td { overflow-wrap: break-word; }', 'src/a.css')).toEqual([]);
    expect(findWrapViolations('th { overflow-wrap: normal; }', 'src/a.css')).toEqual([]);
  });

  it('a "/*" inside a quoted string does not hide the next rules (AJA-3630)', () => {
    const css = 'td { content: "/*"; }\nh1 { overflow-wrap: anywhere }\n/* x */';
    const violations = findWrapViolations(css, 'src/a.css');
    expect(violations).toHaveLength(1);
    expect(violations[0]).toMatchObject({ line: 2, selector: 'h1' });
    expect(findWrapViolations("td::after { content: '*/'; overflow-wrap: anywhere }", 'src/a.css')).toHaveLength(1);
  });

  it('a real comment still hides a rule and keeps line numbers (AJA-3630)', () => {
    expect(findWrapViolations('/* h1 { overflow-wrap: anywhere } */', 'src/a.css')).toEqual([]);
    const css = '/* one\n two */\nth { overflow-wrap: anywhere }';
    expect(findWrapViolations(css, 'src/a.css')[0]?.line).toBe(3);
  });

  it.each(['scss', 'less'])('reads the declaration after a line comment in %s', (ext) => {
    const css = 'td {\n  // } overflow-wrap: anywhere;\n  overflow-wrap: anywhere;\n}';
    const violations = findWrapViolations(css, `src/a.${ext}`);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toMatchObject({ line: 3, selector: 'td' });
  });

  it.each(['a/**/:hover', 'a/**/.x', 'a/*\n*/:hover'])(
    'keeps the commented selector %s on the link itself',
    (selector) => {
      expect(findWrapViolations(`${selector} { overflow-wrap: anywhere; }`, 'src/a.css')).toEqual([]);
    },
  );

  it.each([String.raw`\61|h1`, 'a|h1', 'a|td'])(
    'checks the element after the namespace in %s',
    (selector) => {
      const css = `@namespace a url(http://www.w3.org/1999/xhtml);\n${selector} { overflow-wrap: anywhere; }`;
      expect(findWrapViolations(css, 'src/a.css')).toMatchObject([{ line: 2, selector }]);
    },
  );

  it.each(['*|a', '|a', 'svg|a', String.raw`svg|\61:hover`])(
    'keeps the link exception for %s',
    (selector) => {
      expect(findWrapViolations(`${selector} { overflow-wrap: anywhere; }`, 'src/a.css')).toEqual([]);
    },
  );

  it('keeps real selector whitespace around a comment', () => {
    const css = 'a /**/ :hover { overflow-wrap: anywhere; }';
    expect(findWrapViolations(css, 'src/a.css')).toMatchObject([{ selector: 'a :hover' }]);
  });

  it('reads comments between declaration tokens and keeps their source lines', () => {
    const css = 'td { /*\n*/ overflow-wrap/**/:/**/anywhere/**/!/**/important; }';
    expect(findWrapViolations(css, 'src/a.css')).toMatchObject([{ line: 2, selector: 'td' }]);
  });

  it('keeps separate CSS name tokens on either side of a comment', () => {
    const css = 'td { overflow-/**/wrap: anywhere; overflow-wrap: any/**/where; }';
    expect(findWrapViolations(css, 'src/a.css')).toEqual([]);
  });

  it.each(['scss', 'less'])('keeps // in strings and URLs in %s', (ext) => {
    const css = [
      'td {',
      '  content: "// }"; overflow-wrap: anywhere;',
      '  background: url(http://example.test/a/*b.svg); word-wrap: anywhere;',
      '}',
    ].join('\n');
    expect(findWrapViolations(css, `src/a.${ext}`).map(({ line }) => line)).toEqual([2, 3]);
  });

  it('a comma inside :is() or :where() does not split the selector (AJA-3630)', () => {
    expect(findWrapViolations(':is(td, th) a { overflow-wrap: anywhere }', 'src/a.css')).toEqual([]);
    expect(findWrapViolations('.grid :where(td, th) a { overflow-wrap: anywhere }', 'src/a.css')).toEqual([]);
    expect(findWrapViolations('.x { :is(td, th) a { overflow-wrap: anywhere } }', 'src/a.css')).toEqual([]);
    const cell = findWrapViolations(':is(td, th) { overflow-wrap: anywhere }', 'src/a.css');
    expect(cell).toHaveLength(1);
    expect(cell[0]?.reason).toContain('table cell');
    expect(findWrapViolations(':is(td, th) a, h2 { overflow-wrap: anywhere }', 'src/a.css')).toHaveLength(1);
  });

  it.each([String.raw`a.foo\( + td`, String.raw`a.foo\[ > th`])(
    'flags a table cell after an escaped opening delimiter in %s',
    (selector) => {
      const violations = findWrapViolations(`${selector} { overflow-wrap: anywhere }`, 'src/a.css');
      expect(violations).toHaveLength(1);
      expect(violations[0]?.reason).toContain('table cell');
    },
  );

  it('reports the heading after an unquoted URL containing a comment opener', () => {
    const css = '.icon { background: url(/icons/*/mark.svg) }\nh1 { overflow-wrap: anywhere }';
    const violations = findWrapViolations(css, 'src/a.css');
    expect(violations).toHaveLength(1);
    expect(violations[0]?.line).toBe(2);
  });

  it('reports the heading after a non-breaking space in an unquoted URL', () => {
    const css = '.icon { background: url(/a\u00a0b/*icon.svg); }\nh2 { overflow-wrap: anywhere; }';
    const violations = findWrapViolations(css, 'src/a.css');
    expect(violations).toHaveLength(1);
    expect(violations[0]?.line).toBe(2);
  });

  it.each([String.raw`\61 `, '\\000061\t', '\\61\r\n'])(
    'reports the heading after a hex escape with whitespace in an unquoted URL (%j)',
    (escape) => {
      const css = `.icon { background: url(/${escape}b/*icon.svg); }\nh2 { overflow-wrap: anywhere; }`;
      const violations = findWrapViolations(css, 'src/a.css');
      expect(violations).toHaveLength(1);
      expect(violations[0]?.line).toBe(css.split('\n').length);
    },
  );

  it.each([String.raw`u\72l`, String.raw`\url`, '\\000055\t\\52\r\nL'])(
    'reports the heading after an escaped URL function name (%j)',
    (name) => {
      const css = `.icon { background: ${name}(foo/*bar); }\nh1 { overflow-wrap: anywhere; }`;
      expect(findWrapViolations(css, 'src/a.css')).toMatchObject([
        { line: css.split('\n').length, selector: 'h1' },
      ]);
    },
  );

  it.each([String.raw`.x\61 a`, '.x\\000061\r\na', String.raw`a\ a`, String.raw`a\ `])(
    'reports one violation because %j is not a link selector',
    (selector) => {
      const violations = findWrapViolations(`${selector} { overflow-wrap: anywhere; }`, 'src/a.css');
      expect(violations).toHaveLength(1);
      expect(violations[0]?.reason).toContain('only allowed on a long link');
    },
  );

  it('distinguishes escaped link names, punctuation and real combinator whitespace', () => {
    expect(findWrapViolations(String.raw`\61 .url { overflow-wrap: anywhere; }`, 'src/a.css')).toEqual([]);
    expect(findWrapViolations(String.raw`.x\61  a { overflow-wrap: anywhere; }`, 'src/a.css')).toEqual([]);
    expect(findWrapViolations(String.raw`a\,other { overflow-wrap: anywhere; }`, 'src/a.css')).toHaveLength(1);
    expect(findWrapViolations(String.raw`a\;other { overflow-wrap: anywhere; }`, 'src/a.css')).toHaveLength(1);
  });

  it('requires the complete escaped role value to be link', () => {
    expect(findWrapViolations(String.raw`[role="l\69 nk"] { word-wrap: anywhere; }`, 'src/a.css')).toEqual([]);
    expect(findWrapViolations(String.raw`[role="l\69 nked"] { word-wrap: anywhere; }`, 'src/a.css')).toHaveLength(1);
  });

  it('classifies escaped heading and table cell names', () => {
    for (const [selector, kind] of [[String.raw`\68 1`, 'heading'], [String.raw`t\64`, 'table cell']]) {
      const violations = findWrapViolations(`${selector} { overflow-wrap: anywhere; }`, 'src/a.css');
      expect(violations).toHaveLength(1);
      expect(violations[0]?.reason).toContain(kind);
    }
  });

  it.each([
    '.note::before { content: "/* overflow-wrap: anywhere */"; }',
    ".note::before { content: '/* word-wrap: anywhere */'; }",
    String.raw`.note::before { content: "a\"; overflow-wrap: anywhere; }"; }`,
    String.raw`.note::before { content: 'a\27 ; word-wrap: anywhere; }'; }`,
    '.note::before { content: "one\\\r\n; overflow-wrap: anywhere"; }',
    '.note::before { content: "one\\\f; overflow-wrap: anywhere"; }',
    '.note { --copy: overflow-wrap: anywhere; overflow-wrap: "anywhere"; }',
    '.note { éoverflow-wrap: anywhere; overflow-wrap: anywhereé; }',
  ])('ignores text that is not an anywhere declaration (%j)', (css) => {
    expect(findWrapViolations(css, 'src/a.css')).toEqual([]);
  });

  it.each([String.raw`\61 é-widget`, 'aé-widget', 'a\u00a0x', 'a\u00a0', 'a𐐀-widget'])(
    'uses the complete CSS element name (%j)',
    (selector) => {
      expect(findWrapViolations(`${selector} { overflow-wrap: anywhere; }`, 'src/a.css')).toHaveLength(1);
    },
  );

  it.each(['\n', '\r', '\f', '\r\n'])('recovers at an unescaped CSS newline (%j)', (newline) => {
    const css = `.note { content: "bad${newline}; overflow-wrap: anywhere; }`;
    expect(findWrapViolations(css, 'src/a.css')).toMatchObject([{ line: 2, selector: '.note' }]);
  });

  it('reads escaped declaration names and values and keeps their source line', () => {
    const css = '.note {\n  \\6f verflow-wrap/**/: \\61 nywhere !important; }';
    expect(findWrapViolations(css, 'src/a.css')).toMatchObject([{ line: 2, selector: '.note' }]);
  });

  const violationsOf = (selector: string) =>
    findWrapViolations(`${selector} { overflow-wrap: anywhere; }`, 'src/a.css').map(({ reason }) => ({ reason }));

  it.each(['||', '>', '+', '~'])('reads the combinator %j the same with and without spaces', (combinator) => {
    const spaced = violationsOf(`a ${combinator} td`);
    expect(spaced).toHaveLength(1);
    expect(spaced[0]?.reason).toContain('table cell');
    for (const selector of [`a${combinator}td`, `a${combinator} td`, `a ${combinator}td`, `a\n${combinator}\ntd`]) {
      expect(violationsOf(selector)).toEqual(spaced);
    }
    for (const selector of [`td${combinator}a`, `td ${combinator} a`, `h1${combinator}*|a`]) {
      expect(violationsOf(selector)).toEqual([]);
    }
  });

  it('reads a heading after a column combinator', () => {
    expect(violationsOf('a||h2')[0]?.reason).toContain('heading');
    expect(violationsOf('a||svg|h2')[0]?.reason).toContain('heading');
    expect(violationsOf(String.raw`\61||t\64`)[0]?.reason).toContain('table cell');
  });

  it('does not read a pipe inside brackets, quotes or an escape as a combinator', () => {
    expect(violationsOf('a[lang|=tr]')).toEqual([]);
    expect(violationsOf('a[title="x||y"]')).toEqual([]);
    expect(violationsOf("a[title='x || td']")).toEqual([]);
    expect(violationsOf('a[*|href]')).toEqual([]);
    expect(violationsOf('a:not([lang|=tr], [data-x="||"])')).toEqual([]);
    expect(violationsOf('td[lang|=tr]')[0]?.reason).toContain('table cell');
    expect(violationsOf('td[data-x="a||b"]')[0]?.reason).toContain('table cell');
    expect(violationsOf('[data-x="||"] td')[0]?.reason).toContain('table cell');
    expect(violationsOf(String.raw`a\|\|td`)[0]?.reason).toContain('only allowed on a long link');
  });

  it('keeps the namespace separator apart from the column combinator', () => {
    expect(violationsOf('td||svg|a')).toEqual([]);
    expect(violationsOf('td||*|a')).toEqual([]);
    expect(violationsOf('td |a')).toEqual([]);
    expect(violationsOf('a||a|td')[0]?.reason).toContain('table cell');
    expect(violationsOf('a||*|td')[0]?.reason).toContain('table cell');
  });

  it('reads a column combinator in a nested rule', () => {
    const nested = findWrapViolations('a { &||td { overflow-wrap: anywhere; } }', 'src/a.css');
    expect(nested).toHaveLength(1);
    expect(nested[0]?.reason).toContain('table cell');
    expect(findWrapViolations('td { &||a { overflow-wrap: anywhere; } }', 'src/a.css')).toEqual([]);
  });

  it('keeps a comment as the end of a hex escape, so the space after it stays a combinator', () => {
    const descendant = violationsOf('a :hover');
    expect(descendant).toHaveLength(1);
    expect(violationsOf(String.raw`\61/**/ :hover`)).toEqual(descendant);
    expect(violationsOf(String.raw`\000061/**/ :hover`)).toEqual(descendant);
    expect(violationsOf(String.raw`\61/* one *//* two */ :hover`)).toEqual(descendant);
    expect(violationsOf(String.raw`\61/**/ td`)[0]?.reason).toContain('table cell');
    expect(violationsOf(String.raw`.x\61/**/ h2`)[0]?.reason).toContain('heading');
    expect(violationsOf(String.raw`h\31/**/ a`)).toEqual([]);
    expect(violationsOf(String.raw`t\64/**/ > a`)).toEqual([]);
    // The comment ends the escape: `\61` then `b` is the name `ab`, not the code point U+61B.
    expect(violationsOf(String.raw`\61/**/b`)).toHaveLength(1);
    expect(violationsOf(String.raw`t\64/**/a td`)[0]?.reason).toContain('table cell');
  });

  it('still reads a comment next to an escape as nothing when no space follows', () => {
    expect(violationsOf(String.raw`\61/**/:hover`)).toEqual([]);
    expect(violationsOf(String.raw`\61 /**/:hover`)).toEqual([]);
    expect(violationsOf(String.raw`\61/**/.x`)).toEqual([]);
    expect(violationsOf(String.raw`td \61/**/`)).toEqual([]);
    expect(violationsOf(String.raw`t\64/**/:hover`)[0]?.reason).toContain('table cell');
    const nested = findWrapViolations(String.raw`\61/**/ { td { overflow-wrap: anywhere; } }`, 'src/a.css');
    expect(nested[0]?.reason).toContain('table cell');
  });

  it('keeps a parent that ends in a hex escape apart from its nested selector', () => {
    const nestedViolations = (css: string) =>
      findWrapViolations(css, 'src/a.css').map(({ reason }) => ({ reason }));
    const descendant = violationsOf('a :hover');
    expect(nestedViolations(String.raw`\61{ & :hover { overflow-wrap: anywhere; } }`)).toEqual(descendant);
    expect(nestedViolations(String.raw`\61{ :hover { overflow-wrap: anywhere; } }`)).toEqual(descendant);
    expect(nestedViolations(String.raw`\61/**/{ :hover { overflow-wrap: anywhere; } }`)).toEqual(descendant);
    expect(nestedViolations(String.raw`\61{ td { overflow-wrap: anywhere; } }`)[0]?.reason).toContain('table cell');
    expect(nestedViolations(String.raw`.x\61{ & h2 { overflow-wrap: anywhere; } }`)[0]?.reason).toContain('heading');
    expect(nestedViolations(String.raw`h\31{ a { overflow-wrap: anywhere; } }`)).toEqual([]);
    expect(nestedViolations(String.raw`h\31,t\64{ & a { overflow-wrap: anywhere; } }`)).toEqual([]);
    expect(nestedViolations(String.raw`\61{ &:hover { overflow-wrap: anywhere; } }`)).toEqual([]);
    expect(nestedViolations(String.raw`\61{ &.x { overflow-wrap: anywhere; } }`)).toEqual([]);
    expect(nestedViolations(String.raw`\61{ overflow-wrap: anywhere; }`)).toEqual([]);
  });

  it.each([
    '.note[data-kind="x|td"]',
    '.note[data-kind="x|h2"]',
    ".note[title='a td']",
    '.note[title="x, th"]',
    '.note[data-x=">h1"]',
    '.note[data-x="(td"]',
    '.note[svg|td]',
    '.note[*|h1]',
    '.note:lang("x td")',
    '.note:not([data-kind="x|td"])',
    '.note[data-x="[role=heading"]',
    '.note[data-x="]"][data-y=" td"]',
    String.raw`.note[data-x="\" td"]`,
  ])('does not read text inside an attribute selector or a string as an element (%j)', (selector) => {
    const violations = violationsOf(selector);
    expect(violations).toHaveLength(1);
    expect(violations[0]?.reason).toContain('only allowed on a long link');
    const allow = [{ dosya: 'src/a.css', secici: selector, sahip: 'x', neden: 'attribute text only' }];
    expect(findWrapViolations(`${selector} { overflow-wrap: anywhere; }`, 'src/a.css', allow)).toEqual([]);
  });

  it.each([
    ['svg|td', 'table cell'],
    ['td[data-kind="x|y"]', 'table cell'],
    ['[data-x="]"] td', 'table cell'],
    ['[data-x="["] th', 'table cell'],
    ['.note[data-x="y"]>td', 'table cell'],
    ['.note:not([data-x="y"], td)', 'table cell'],
    ['[role="cell"]', 'table cell'],
    ['.note:not([role=gridcell])', 'table cell'],
    ['[class*="ant-table-cell"]', 'table cell'],
    ['[ role = "columnheader" ]', 'table cell'],
    ['[role~="rowheader"]', 'table cell'],
    ['.note[data-x="y"] h2', 'heading'],
    ['[data-x="td"]||h3', 'heading'],
    ["[role='heading']", 'heading'],
    ['[role=heading i]', 'heading'],
    ['[ role = heading ]', 'heading'],
    [String.raw`[role="h\65 ading"]`, 'heading'],
  ])('still reads the element or role of %j as a %s', (selector, kind) => {
    const violations = violationsOf(selector);
    expect(violations).toHaveLength(1);
    expect(violations[0]?.reason).toContain(kind);
    const allow = [{ dosya: 'src/a.css', secici: selector, sahip: 'x', neden: 'must not be allowed' }];
    expect(findWrapViolations(`${selector} { overflow-wrap: anywhere; }`, 'src/a.css', allow)).toHaveLength(1);
  });

  it.each([
    'overflow-wrap: anywhere var(--ek,)',
    'overflow-wrap: var(--ek,) anywhere',
    'overflow-wrap: var(--ek, anywhere)',
    'overflow-wrap: var(--ek, var(--iki, anywhere))',
    'word-wrap: ANYWHERE var(--a,) var(--b,) !important',
    'overflow-wrap: anywhere/**/var(--ek,)',
    'overflow-wrap:var(--ek,)anywhere',
    String.raw`overflow-wrap: var(--ek, \61 nywhere)`,
    'overflow-wrap:\n    var(--ek,)\n    anywhere',
  ])('reads anywhere next to or inside var() in a table cell rule (%j)', (declaration) => {
    const violations = findWrapViolations(`td {\n  color: red;\n  ${declaration};\n}`, 'src/a.css');
    expect(violations).toHaveLength(1);
    expect(violations[0]).toMatchObject({ line: 3, selector: 'td' });
    expect(violations[0]?.reason).toContain('table cell');
    expect(findWrapViolations(`a { ${declaration}; }`, 'src/a.css')).toEqual([]);
  });

  it.each([
    'overflow-wrap: var(--anywhere)',
    'overflow-wrap: break-word var(--ek,)',
    'overflow-wrap: "anywhere" var(--ek,)',
    'overflow-wrap: var(--ek, anywhere-else)',
    'overflow-wrap: var(--ek, "anywhere")',
    'overflow-wrap: var(--ek, xanywhere)',
    'content: anywhere var(--ek,)',
    '--note: anywhere var(--ek,)',
  ])('does not read %j as an anywhere declaration', (declaration) => {
    expect(findWrapViolations(`td { ${declaration}; }`, 'src/a.css')).toEqual([]);
  });

  it.each([
    'overflow-wrap: env(anywhere, normal)',
    'overflow-wrap: env( anywhere )',
    'word-wrap: ENV(/**/anywhere, break-word)',
    'overflow-wrap: attr(anywhere, normal)',
    'overflow-wrap: attr(anywhere type(<custom-ident>), normal)',
    'overflow-wrap: var(--ek, env(anywhere, normal))',
  ])('reads the first argument of env() and attr() as a name, not a keyword (%j)', (declaration) => {
    expect(findWrapViolations(`td { ${declaration}; }`, 'src/a.css')).toEqual([]);
  });

  it.each([
    'overflow-wrap: env(anywhere, anywhere)',
    'overflow-wrap: env(safe-area-inset-top, anywhere)',
    'overflow-wrap: env(anywhere) anywhere',
    'overflow-wrap: attr(data-wrap type(<custom-ident>), anywhere)',
    'overflow-wrap: env(anywhere, var(--ek, anywhere))',
    'overflow-wrap: environment(anywhere)',
  ])('still reads anywhere in the fallback of env() and attr() (%j)', (declaration) => {
    const violations = findWrapViolations(`td { ${declaration}; }`, 'src/a.css');
    expect(violations).toHaveLength(1);
    expect(violations[0]?.reason).toContain('table cell');
  });

  it('keeps a semicolon inside parentheses in the declaration', () => {
    const css = 'td {\n  color: red;\n  overflow-wrap: if(style(--compact: yes): normal; else: anywhere);\n  color: blue;\n}';
    const violations = findWrapViolations(css, 'src/a.css');
    expect(violations).toHaveLength(1);
    expect(violations[0]).toMatchObject({ line: 3, selector: 'td' });
    expect(violations[0]?.reason).toContain('table cell');
    expect(
      findWrapViolations('td { overflow-wrap: if(style(--compact: yes): normal; else: break-word); }', 'src/a.css'),
    ).toEqual([]);
    expect(
      findWrapViolations('a { overflow-wrap: if(style(--compact: yes): normal; else: anywhere); }', 'src/a.css'),
    ).toEqual([]);
    // The declaration after the function is still read on its own.
    const after = findWrapViolations('td { width: if(style(--a: b): 1px; else: 2px); overflow-wrap: anywhere; }', 'src/a.css');
    expect(after).toHaveLength(1);
    // An open parenthesis does not hide the next rule.
    const next = findWrapViolations('.x { color: rgb(1; }\ntd { overflow-wrap: anywhere; }', 'src/a.css');
    expect(next).toMatchObject([{ line: 2, selector: 'td' }]);
  });

  it.each([
    ':is(a.external, a.download)',
    ':where(a.external, a.download)',
    ':is(a)',
    ':IS( a.external , svg|a )',
    ':is(a.external, a.download):hover',
    ':is(td a, .note > a)',
    '.note :is(a.external, :where(a.download, [role="link"]))',
    'td||:is(a.external, a.download)',
  ])('reads %j as a link selector because every option is a link', (selector) => {
    expect(violationsOf(selector)).toEqual([]);
  });

  it.each([
    [':is(a.external, td)', 'table cell'],
    [':is(a.external, h2.title)', 'heading'],
    [':is(a.external, a.download) td', 'table cell'],
    [':is(a td, a.download)', 'table cell'],
    [':is(a||td)', 'table cell'],
    [':is(a.external, .note)', 'only allowed on a long link'],
    [':is(a.external, )', 'only allowed on a long link'],
    [':is()', 'only allowed on a long link'],
    [':not(a.external, a.download)', 'only allowed on a long link'],
    [':is(a.external, a.download', 'only allowed on a long link'],
    ['.note:is(a.external, a.download)', 'only allowed on a long link'],
  ])('does not read %j as a link selector', (selector, reason) => {
    const violations = violationsOf(selector);
    expect(violations).toHaveLength(1);
    expect(violations[0]?.reason).toContain(reason);
  });

  it('catches inline styles in TypeScript', () => {
    const tsx = "const s = { overflowWrap: 'anywhere' };";
    const violations = findWrapViolations(tsx, 'src/shell/A.tsx');
    expect(violations).toHaveLength(1);
    expect(violations[0]?.line).toBe(1);
  });

  it('every allow list entry has an owner and a reason', () => {
    for (const entry of readWrapAllowList()) {
      expect(entry.sahip).toBeTruthy();
      expect(entry.neden.length).toBeGreaterThanOrEqual(10);
    }
  });

  it('the project has no violation today and needs no allow list entry (AJA-3216)', () => {
    expect(scanWrapProject()).toEqual([]);
    expect(readWrapAllowList()).toEqual([]);
  });

  it('no product style in the repository uses anywhere or break-all (AJA-3216)', () => {
    const root = process.cwd();
    const forbidden = /(?:overflow-wrap|word-wrap)\s*:\s*anywhere|word-break\s*:\s*break-all/;
    const found: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        if (['node_modules', 'dist', 'coverage', '.git', 'test-results', 'playwright-report'].includes(name)) continue;
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(css|scss|less|html)$/.test(name)) {
          readFileSync(full, 'utf8')
            .split('\n')
            .forEach((line, i) => {
              if (forbidden.test(line)) found.push(`${relative(root, full)}:${i + 1}`);
            });
        }
      }
    };
    walk(join(root, 'src'));
    walk(join(root, 'design'));
    expect(found).toEqual([]);
  });
});
