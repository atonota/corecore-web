// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import * as panel from '@/components/controls';
import { apiErrors, readExports } from '../../scripts/sdk-api-gate.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const pkgDir = join(root, 'packages/ui');
const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
const peers = /^(?:react|react-dom|antd|dayjs|@ant-design|@phosphor-icons|@fontsource)(?:\/|$)/;
const temps: string[] = [];

/** Installs the built package into an empty consumer app and builds the app with Vite. */
async function buildConsumer(main: string) {
  const dir = mkdtempSync(join(root, 'node_modules/.cw-p81-'));
  temps.push(dir);
  mkdirSync(join(dir, 'node_modules/@atonota'), { recursive: true });
  symlinkSync(pkgDir, join(dir, 'node_modules', pkg.name), 'dir');
  writeFileSync(join(dir, 'main.js'), main);
  await build({
    root: dir,
    configFile: false,
    logLevel: 'silent',
    build: {
      outDir: join(dir, 'out'),
      rolldownOptions: { input: join(dir, 'main.js'), external: (id) => peers.test(id) },
    },
  });
}

beforeAll(async () => {
  await build({ configFile: join(pkgDir, 'vite.config.ts'), logLevel: 'silent' });
}, 300_000);
afterAll(() => temps.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

describe('CW-P81 shared panel package', () => {
  it('lists a small public surface in one file and records it with a version', () => {
    const names = readExports(readFileSync(join(root, 'src/sdk/index.ts'), 'utf8'));
    expect(names.length).toBeLessThanOrEqual(16);
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/);
    const api = JSON.parse(readFileSync(join(pkgDir, 'api.json'), 'utf8'));
    expect(api.exports).toEqual(names);
    expect(Object.keys(pkg.exports)).toEqual(['.', './style.css']);
  });

  it('CW-P81-A draws a form from the package exactly as the panel draws it', async () => {
    const dist = await import(/* @vite-ignore */ join(pkgDir, 'dist/index.js'));
    const form = (c: typeof panel) =>
      renderToStaticMarkup(
        h('form', null, [
          h(c.Input, { key: 'i', placeholder: 'Name' }),
          h(c.Select, { key: 's', options: [{ value: 'a', label: 'A' }], value: 'a' }),
          h(c.Checkbox, { key: 'c' }, 'Agree'),
          h(c.Button, { key: 'b', type: 'primary', htmlType: 'submit' }, 'Save'),
        ]),
      );
    expect(form(dist)).toBe(form(panel));
    expect(dist.AppProviders).toBeTypeOf('function');
    // Theme, focus and motion rules ship with the package.
    const css = readFileSync(join(pkgDir, 'dist/style.css'), 'utf8');
    expect(css).toContain('--focus-indicator-color');
    expect(css).toContain('prefers-reduced-motion');
    expect(css).not.toMatch(/outline:\s*(?!0|none|2px solid canvastext)[^;]*solid/i);
    await expect(
      buildConsumer(
        `import { Button } from '${pkg.name}';\nimport '${pkg.name}/style.css';\nconsole.log(Button);\n`,
      ),
    ).resolves.toBeUndefined();
  }, 120_000);

  it('CW-P81-B fails the consumer build on a private import', async () => {
    await expect(
      buildConsumer(
        `import { Dropdown } from '${pkg.name}/src/components/controls/Dropdown.tsx';\nconsole.log(Dropdown);\n`,
      ),
    ).rejects.toThrow(/not exported|Missing|specifier/i);
    await expect(
      buildConsumer(`import * as x from '${pkg.name}/dist/index.js';\nconsole.log(x);\n`),
    ).rejects.toThrow(/not exported|Missing|specifier/i);
  }, 120_000);

  it('CW-P81-C refuses a removed export unless the major version grows', () => {
    const released = { version: '1.2.0', exports: ['Button', 'Input'] };
    expect(apiErrors(released, '1.3.0', ['Button', 'Input', 'Tag'])).toEqual([]);
    expect(apiErrors(released, '1.3.0', ['Button'])).toEqual([
      'Export "Input" was removed; raise the major version above 1.',
    ]);
    expect(apiErrors(released, '2.0.0', ['Button'])).toEqual([]);
  });
});
