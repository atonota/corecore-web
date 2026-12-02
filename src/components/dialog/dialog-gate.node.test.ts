// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * Product code opens dialogs only through the shared components in this folder.
 * The narrow-area layout, result labels and focus return live there once (AJA-1745).
 */
const root = join(process.cwd(), 'src');
const own = join(root, 'components/dialog');

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return ['e2e', 'node_modules'].includes(entry.name) ? [] : sources(path);
    }
    if (!/\.tsx?$/.test(entry.name) || /\.test\.tsx?$/.test(entry.name)) return [];
    return [path];
  });
}

const antdImport = /import\s*\{([^}]*)\}\s*from\s*['"]antd['"]/g;
const direct = /\b(Modal|Drawer|Popconfirm)\b/;
/** `App.useApp()` also returns a `modal` that opens antd dialogs directly. */
const appModal = /\{[^}]*\bmodal\b[^}]*\}\s*=\s*App\.useApp\(\)|App\.useApp\(\)\.modal\b/;

/** Product files that open a dialog without the shared components. */
function offendersIn(files: Record<string, string>): string[] {
  return Object.entries(files)
    .filter(
      ([, text]) =>
        [...text.matchAll(antdImport)].some((match) => direct.test(match[1] ?? '')) ||
        appModal.test(text),
    )
    .map(([path]) => path);
}

/** antd internal class names, for example `.ant-modal-footer` or `'ant-drawer'`. */
const antdInternal = /[.'"`\s]ant-[a-z]/;
/** The only file that may name antd internals. Its header gives the reason for each one. */
const INTERNALS_FILE = 'dialog.css';

describe('dialogs use the shared components', () => {
  it('no product file imports Modal, Drawer or Popconfirm from antd', () => {
    const files = Object.fromEntries(
      sources(root)
        .filter((path) => !path.startsWith(own))
        .map((path) => [relative(process.cwd(), path), readFileSync(path, 'utf8')]),
    );
    expect(offendersIn(files)).toEqual([]);
  });

  it('catches double quoted imports and the modal of App.useApp()', () => {
    expect(
      offendersIn({
        'a.tsx': 'import { Modal } from "antd";',
        'b.tsx': "import { App } from 'antd';\nconst { modal } = App.useApp();",
        'c.tsx': "import { App } from 'antd';\nApp.useApp().modal.confirm({});",
        'd.tsx': "import { App, Button } from 'antd';\nconst { message } = App.useApp();",
      }),
    ).toEqual(['a.tsx', 'b.tsx', 'c.tsx']);
  });
});

describe('antd internal class names stay in one file (AD-2)', () => {
  it(`only ${INTERNALS_FILE} names antd internal classes in the dialog folder`, () => {
    const files = readdirSync(own, { withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.(tsx?|css)$/.test(entry.name))
      .filter((entry) => !/\.test\.tsx?$/.test(entry.name) && entry.name !== INTERNALS_FILE)
      .filter((entry) => antdInternal.test(readFileSync(join(own, entry.name), 'utf8')))
      .map((entry) => entry.name);
    expect(files).toEqual([]);
  });

  it(`${INTERNALS_FILE} gives a reason and a removal condition for each antd internal`, () => {
    const css = readFileSync(join(own, INTERNALS_FILE), 'utf8');
    const used = new Set(
      [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\.(ant-[a-z-]+)/g)].map((m) => m[1]),
    );
    expect(used.size).toBeGreaterThan(0);
    for (const name of used) {
      const entry = new RegExp(
        // The reason and the condition must come before the next numbered entry.
        `\\d+\\. \`\\.${name}\`(?:(?!\\n \\* \\d+\\.)[^])*?Reason:(?:(?!\\n \\* \\d+\\.)[^])*?Remove when:`,
      );
      expect(css, `${name} needs a reason and a removal condition`).toMatch(entry);
    }
  });
});
