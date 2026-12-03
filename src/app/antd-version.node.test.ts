// @vitest-environment node
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * G-66 (AJA-6893): the UI must run on antd 6 and Ant Design X 2.
 * X 1 needs antd 5, so both upgrades land together.
 * In X 2 the chat runtime (useXAgent, useXChat, XStream) moved to @ant-design/x-sdk.
 */
const require = createRequire(import.meta.url);
const root = join(import.meta.dirname, '..', '..');

function installedMajor(name: string): number {
  const pkg = JSON.parse(
    readFileSync(join(root, 'node_modules', name, 'package.json'), 'utf8'),
  ) as {
    version: string;
  };
  return Number(pkg.version.split('.')[0]);
}

function declared(name: string): string | undefined {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
    dependencies: Record<string, string>;
  };
  return pkg.dependencies[name];
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe('G-66: antd 6 and Ant Design X 2', () => {
  it('installs antd 6', () => {
    expect(installedMajor('antd')).toBe(6);
    expect(declared('antd')).toMatch(/^6\./);
  });

  it('installs @ant-design/x 2 and @ant-design/x-sdk 2', () => {
    expect(installedMajor('@ant-design/x')).toBe(2);
    expect(declared('@ant-design/x')).toMatch(/^2\./);
    expect(installedMajor('@ant-design/x-sdk')).toBe(2);
    expect(declared('@ant-design/x-sdk')).toMatch(/^2\./);
    expect(() => require.resolve('@ant-design/x-sdk')).not.toThrow();
  });

  it('imports the chat runtime only from @ant-design/x-sdk', () => {
    const offenders = sourceFiles(join(root, 'src')).filter((file) => {
      const text = readFileSync(file, 'utf8');
      return /import[^;]*\b(useXAgent|useXChat|XStream|XRequest)\b[^;]*from '@ant-design\/x'/.test(
        text,
      );
    });
    expect(offenders.map((file) => relative(root, file))).toEqual([]);
  });
});
