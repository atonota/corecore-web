import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { AggregationColor } from 'antd/es/color-picker/color';
import { PanelPresetsContext } from 'antd/es/color-picker/context';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import NoColorPresets from './replacements/no-color-presets';
import {
  dropLegacyFonts,
  FILLED_ICONS,
  keepUsedWeights,
  replacementFor,
  UNUSED_PARTS,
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

  /** Library icon name behind each local name in a file: `Table as TableIcon` is `Table`. */
  const importedIcons = (code: string) => {
    const icons = new Map<string, string>();
    for (const [, list] of code.matchAll(/import \{([^}]+)\} from '@phosphor-icons\/react'/g))
      for (const part of list!.split(',')) {
        const [icon, local] = part.trim().split(' as ');
        if (icon) icons.set((local ?? icon).trim(), icon.trim().replace(/Icon$/, ''));
      }
    return icons;
  };

  /**
   * `icons`: the library icons a file fills. `asked`: how often the file writes the word `'fill'`.
   * The two counts differ when the filled drawing is asked for through a variable or a prop object.
   */
  const filledIcons = (code: string) => {
    const imported = importedIcons(code);
    const icons = [...code.matchAll(/<([\w.]+)\s(?:(?!<)[^])*?\bweight=(\{[^}]*\}|"\w+")/g)]
      .filter(([, , weight]) => /["'`]fill["'`]/.test(weight!))
      .map(([, name]) => imported.get(name!) ?? `${name} (not an icon import)`);
    return { icons, asked: [...code.matchAll(/["'`]fill["'`]/g)].length };
  };

  /** `weight` values that are neither a plain string nor a choice between plain strings. */
  const hiddenWeights = (code: string) =>
    [...code.matchAll(/\bweight=(\{[^}]*\})/g)]
      .map(([, value]) => value!)
      .filter((value) => !/^\{(?:[^?]+\?\s*'\w+'\s*:\s*)?'\w+'\}$/.test(value));

  it('keeps the filled drawing of every icon the panel fills, and of no other icon', () => {
    const filled = new Set<string>();
    for (const file of globSync('src/**/*.{ts,tsx}')) {
      if (/\.(?:test|spec)\.tsx?$/.test(file)) continue;
      const { icons, asked } = filledIcons(read(file));
      expect(icons, `${file}: every filled icon is written as a tag`).toHaveLength(asked);
      expect(hiddenWeights(read(file)), `${file}: every weight is written in place`).toEqual([]);
      for (const icon of icons) filled.add(icon);
    }
    expect([...filled].sort()).toEqual([...FILLED_ICONS].sort());
    for (const icon of FILLED_ICONS)
      expect(globSync(`node_modules/@phosphor-icons/react/dist/defs/${icon}.es.js`)).toHaveLength(
        1,
      );
  });

  it('sees a filled icon in every form it can be written', () => {
    const from = (names: string) => `import { ${names} } from '@phosphor-icons/react';\n`;
    expect(
      filledIcons(`${from('Star')}<Star aria-hidden weight={on ? 'fill' : 'regular'} />`),
    ).toEqual({ icons: ['Star'], asked: 1 });
    // The tag says `Star`, the drawing is the bell.
    expect(filledIcons(`${from('Bell as Star')}<Star weight="fill" />`).icons).toEqual(['Bell']);
    for (const hidden of [
      `createElement(Bell, { weight: 'fill' })`,
      `const shape = on ? 'fill' : 'regular'; <Bell weight={shape} />`,
    ]) {
      const { icons, asked } = filledIcons(from('Bell') + hidden);
      expect(icons, hidden).not.toHaveLength(asked);
    }
    expect(hiddenWeights(`<Bell weight={shape} />`)).toHaveLength(1);
    expect(hiddenWeights(`<Bell weight={on ? 'fill' : 'regular'} />`)).toEqual([]);
  });

  it('fails when the icon library changes its file format', () => {
    expect(() => keepUsedWeights('export default new Map([["bold", 1]]);', 'Star')).toThrow(
      /file format/,
    );
  });

  const antdFile = (file: string) => resolve('node_modules/antd/es', file);

  it('replaces the observer polyfill and the listed antd parts, and nothing else', () => {
    expect(replacementFor('resize-observer-polyfill', undefined)).toMatch(/native-resize-observer/);
    for (const [file, part, standIn] of UNUSED_PARTS)
      expect(replacementFor(part, antdFile(file)), `${file} ${part}`).toMatch(
        new RegExp(`/vite/replacements/${standIn}\\.ts$`),
      );
    // The same import from another file keeps the real part. antd's transfer list is one.
    expect(replacementFor('./hooks/useSelection', antdFile('transfer/index.js'))).toBeNull();
    expect(replacementFor('../pagination', antdFile('list/index.js'))).toBeNull();
    expect(replacementFor('./hooks/useSorter', antdFile('table/InternalTable.js'))).toBeNull();
    expect(replacementFor('antd/es/pagination', undefined)).toBeNull();
  });

  it('replaces the virtual table at both imports and keeps the regular table', async () => {
    const table = antdFile('table/InternalTable.js');
    const entry = resolve('node_modules/rc-table/es/index.js');
    expect(read(entry)).toContain('from "./VirtualTable";');
    expect(replacementFor('./VirtualTable', entry)).toMatch(/no-virtual-table/);
    expect(replacementFor('./RcTable/VirtualTable', table)).toMatch(/no-virtual-table/);
    expect(replacementFor('./VirtualTable', table)).toBeNull();
    expect(replacementFor('./Table', entry)).toBeNull();
    expect(replacementFor('./RcTable', table)).toBeNull();
    const { genVirtualTable } = await import('./replacements/no-virtual-table');
    expect(genVirtualTable).toThrow(/is not in the bundle/);
  });

  it('omits only unused App overlays and keeps the message API', () => {
    const app = antdFile('app/App.js');
    for (const source of ['../modal/useModal', '../notification/useNotification']) {
      expect(replacementFor(source, app)).toMatch(/no-app-overlay/);
      expect(replacementFor(source, antdFile('modal/index.js'))).toBeNull();
    }
    expect(replacementFor('../message/useMessage', app)).toBeNull();
  });

  it('the libraries still import what the plugin replaces', () => {
    for (const [file, part] of UNUSED_PARTS)
      expect(read(antdFile(file)), `${file} ${part}`).toContain(` from '${part}';`);
    expect(read('node_modules/rc-resize-observer/es/utils/observerUtil.js')).toContain(
      `from 'resize-observer-polyfill'`,
    );
    expect(read(antdFile('form/context.js'))).toContain(
      "import { FormProvider as RcFormProvider } from 'rc-field-form';",
    );
    expect(read('node_modules/rc-field-form/es/index.js')).toContain(
      'import { FormProvider } from "./FormContext";',
    );
    // Both upload boxes of the chat hide the file list.
    for (const name of ['SilentUploader', 'PlaceholderUploader'])
      expect(read(`node_modules/@ant-design/x/es/attachments/${name}.js`)).toContain(
        'showUploadList: false',
      );
  });

  /** Props that ask the antd table for a missing part. No other code of the panel uses these words. */
  const TABLE_WORDS =
    /\b(?:rowSelection|filterDropdown\w*|filterMode|filterSearch|filteredValue|defaultFilteredValue|onFilter|SELECTION_[A-Z]+)\b/g;
  /** The prop that each component must write in its own tag. The color picker must not write `presets`. */
  const FIXED_PROP = {
    Table: 'pagination={false}',
    Upload: 'showUploadList={false}',
    ColorPicker: '',
  };

  /** Opening tags of a component. Text inside `{}` may hold `>` and other tags, so it is skipped. */
  const openingTags = (code: string, name: string) =>
    [...code.matchAll(new RegExp(`<${name}(?:\\.\\w+)?(?=[\\s/><])`, 'g'))].map(({ index }) => {
      let depth = 0;
      let types = 0;
      let own = '';
      for (let at = index + 1; at < code.length; at += 1) {
        const char = code[at]!;
        if (char === '{') depth += 1;
        if (depth === 0 && char === '<') types += 1;
        if (depth === 0 && char === '>' && types-- === 0) break;
        // Keep a value such as `{false}` or `{...props}`, but not what is nested deeper.
        if (depth < 2) own += char;
        if (char === '}') depth -= 1;
      }
      return own;
    });

  /** Uses of an antd part that is not in the bundle. */
  const missingParts = (code: string) => {
    const found = [...code.matchAll(TABLE_WORDS)].map(([word]) => word);
    // Typography without its edit box and copy button: no tag may ask for them.
    found.push(
      ...[...code.matchAll(/\s(copyable|editable)(?==|\s*\/?>)/g)].map(([, word]) => word!),
    );
    if (/\b(?:genVirtualTable|VirtualTable)\b/.test(code) && /['"]rc-table(?:\/|['"])/.test(code))
      found.push('virtual');
    // Only message remains on antd's App context. Reject indirect access as well.
    const otherAppAccess = code
      .replace(/\{\s*message(?:\s*:\s*\w+)?\s*\}\s*=\s*\w+\.useApp\(\)/g, '')
      .replace(/\w+\.useApp\(\)\.message\b/g, '');
    if (/\buseApp\b/.test(otherAppAccess)) found.push('App overlay');
    // These forms hide which component is used, so the checks below would not see it.
    if (/from ['"]antd\/(?:es|lib)\/(?:table|upload|color-picker)\b/.test(code))
      found.push('deep import');
    if (/import \* as \w+ from ['"]antd['"]/.test(code)) found.push('namespace import');
    const lists = [...code.matchAll(/(import|export)(?: type)? \{([^}]+)\} from ['"]antd['"]/g)];
    const names = lists.flatMap(([, , list]) => list!.split(',').map((name) => name.trim()));
    if (lists.some(([, kind]) => kind === 'export')) found.push('re-export');
    // `filters` opens the menu too. The link search of the row table uses the word for another job.
    if (
      names.some((name) => /^(?:type )?(?:Table|Column)/.test(name)) &&
      /\bfilters\s*:(?!\s*(?:DocField\b|props\.filters\b))/.test(code)
    )
      found.push('filters');
    for (const [name, fixed] of Object.entries(FIXED_PROP)) {
      if (names.some((entry) => entry.startsWith(`${name} as `))) found.push(`${name} alias`);
      if (!names.includes(name)) continue;
      const tags = openingTags(code, name);
      if (tags.length === 0) found.push(`${name} without a tag`);
      for (const tag of tags) {
        if (!tag.includes(fixed)) found.push(`${name} without ${fixed}`);
        // A table spread can hide the virtual prop, even in a conditional object.
        if (name === 'Table' && /\bvirtual\b/.test(tag)) found.push('virtual');
        const spread = name === 'Table' ? /\{\s*\.\.\./ : /\{\s*\.\.\.(?!\()/;
        if (spread.test(tag)) found.push(`${name} spread`);
        if (/\bpresets\b/.test(tag)) found.push('presets');
      }
    }
    return found;
  };

  it('no screen uses an antd part that is not in the bundle', () => {
    const missing = globSync('src/**/*.{ts,tsx}')
      .filter((file) => !/\.(?:test|spec)\.tsx?$/.test(file))
      .flatMap((file) => missingParts(read(file)).map((part) => `${file}: ${part}`));
    expect(missing).toEqual([]);
  });

  it.each([
    ['<Table columns={c} />', 'Table without pagination={false}'],
    ['<Table<Row>\n  columns={c}\n  render={() => <b />}\n/>', 'Table without pagination={false}'],
    [
      '<Table expandable={{ render: () => <Table pagination={false} /> }} />',
      'Table without pagination={false}',
    ],
    ['<Table pagination={false} virtual />', 'virtual'],
    ['<Table<Row> pagination={false} virtual={enabled} />', 'virtual'],
    ['<Table pagination={false} {...(ok ? { virtual: true } : {})} />', 'Table spread'],
    ['<Table pagination={false} rowSelection={s} />', 'rowSelection'],
    ['<Table pagination={false} columns={[{ filters: list }]} />', 'filters'],
    ['<Table pagination={false} {...props} />', 'Table spread'],
    ['createElement(Table, {})', 'Table without a tag'],
  ])('sees a missing table part in %s', (code, part) => {
    expect(missingParts(`import { Table } from 'antd';\n${code}`)).toEqual([part]);
  });

  it('rejects direct virtual table imports and leaves other controls alone', () => {
    expect(missingParts("import { VirtualTable as Rows } from 'rc-table';")).toEqual(['virtual']);
    expect(missingParts("import { Select } from 'antd'; <Select virtual />")).toEqual([]);
  });

  it('permits message but rejects App overlays or indirect access', () => {
    expect(missingParts('const { message: toast } = App.useApp();')).toEqual([]);
    expect(missingParts('const toast = AntApp.useApp().message;')).toEqual([]);
    for (const code of [
      'const { modal } = App.useApp();',
      'const { message, notification } = AntApp.useApp();',
      'App.useApp().notification.open({});',
      'const api = App.useApp();',
      'const { useApp } = App;',
    ]) {
      expect(missingParts(code), code).toEqual(['App overlay']);
    }
  });

  it('sees a missing antd part in the other forms it can be written', () => {
    const from = (names: string, rest = '') =>
      missingParts(`import ${names} from 'antd';\n${rest}`);
    expect(from('{ Table }', '<Table<Row> pagination={false} columns={c} />')).toEqual([]);
    expect(from('type { TableColumnsType }', 'const c = [{ filters: list }];')).toEqual([
      'filters',
    ]);
    expect(from('{ Button, Upload }', '<Upload />')).toEqual([
      'Upload without showUploadList={false}',
    ]);
    expect(from('{ Upload }', '<Upload showUploadList={false} {...rest} />')).toEqual([
      'Upload spread',
    ]);
    expect(from('{ ColorPicker }', '<ColorPicker presets={p} />')).toEqual(['presets']);
    expect(from('{ Table as Grid }', '<Grid />')).toEqual(['Table alias']);
    expect(from('* as antd', '<antd.Table />')).toEqual(['namespace import']);
    expect(missingParts(`export { Table } from 'antd';`)).toContain('re-export');
    expect(missingParts(`import Table from 'antd/es/table';`)).toEqual(['deep import']);
    expect(missingParts('const column = { onFilter: match };')).toEqual(['onFilter']);
    expect(missingParts('<Typography.Text copyable>{code}</Typography.Text>')).toEqual([
      'copyable',
    ]);
    expect(missingParts('<Title editable={{ onChange }} />')).toEqual(['editable']);
    expect(
      missingParts('// Only these two properties are editable: label and visibility.'),
    ).toEqual([]);
  });

  it('the native observer and the polyfill are the same object in a browser that has it', async () => {
    const Native = vi.fn();
    vi.stubGlobal('ResizeObserver', Native);
    vi.resetModules();
    const replaced = await import('./replacements/native-resize-observer');
    expect(replaced.default).toBe(Native);
    vi.unstubAllGlobals();
  });

  it('a missing antd part fails loudly instead of drawing an empty space', async () => {
    const calls = {
      'no-virtual-table': [{}],
      'no-table-pagination': [{}],
      'no-table-selection': [{}, {}],
      'no-table-filter-menu': [{}],
      'no-upload-list': [{}],
      'no-typography-edit': [{}],
      'no-typography-copy': [{}],
    };
    for (const [name, props] of Object.entries(calls)) {
      const part = (await import(`./replacements/${name}.ts`)) as {
        default: (...args: unknown[]) => unknown;
      };
      expect(() => part.default(...props), name).toThrow(/is not in the bundle/);
    }
  });

  it('creates no App overlay and fails loudly if a new screen asks for one', async () => {
    const { default: useNoAppOverlay } = await import('./replacements/no-app-overlay');
    const [api, holder] = useNoAppOverlay();
    expect(holder).toBeNull();
    expect(() => Reflect.get(api, 'confirm')).toThrow(/is not in the bundle/);
    expect(() => Reflect.get(api, 'open')).toThrow(/is not in the bundle/);
  });

  it('the color picker opens without a preset list and fails loudly with one', () => {
    const draw = (presets?: []) =>
      renderToStaticMarkup(
        createElement(
          PanelPresetsContext.Provider,
          { value: { prefixCls: 'x', value: new AggregationColor('#fff'), presets } },
          createElement(NoColorPresets),
        ),
      );
    expect(draw()).toBe('');
    expect(() => draw([])).toThrow(/is not in the bundle/);
  });

  it('typography gets an idle copy state and fails loudly when copy is clicked', async () => {
    const { default: useCopyClick } = await import('./replacements/no-typography-copy-click');
    const state = useCopyClick();
    expect(state).toMatchObject({ copied: false, copyLoading: false });
    expect(() => state.onClick()).toThrow(/is not in the bundle/);
  });

  it('the table without row selection gets its columns back and no selected row', async () => {
    const { default: useSelection, SELECTION_COLUMN } =
      await import('./replacements/no-table-selection');
    const [columns, selected] = useSelection({}, undefined);
    const name = { dataIndex: 'name' };
    expect(columns([name, SELECTION_COLUMN])).toEqual([name]);
    expect(selected.size).toBe(0);
    // antd keeps these two in a memo. A new value on each render would draw the table again.
    expect(useSelection({}, undefined)[0]).toBe(columns);
    expect(useSelection({}, undefined)[1]).toBe(selected);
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
