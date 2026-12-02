// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const ADAPTIVE_DIR = resolve(process.cwd(), 'src', 'adaptive');

function engineSources(): { file: string; code: string }[] {
  return readdirSync(ADAPTIVE_DIR)
    .filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name))
    .map((name) => ({ file: name, code: readFileSync(join(ADAPTIVE_DIR, name), 'utf8') }));
}

describe('adaptive engine source rules', () => {
  it('the engine files exist', () => {
    const names = engineSources().map((s) => s.file);
    expect(names).toEqual(
      expect.arrayContaining(['capabilities.ts', 'types.ts', 'useCapabilityProfile.ts']),
    );
  });

  it('never reads the user-agent, platform or a device name', () => {
    for (const { file, code } of engineSources()) {
      expect(code, file).not.toMatch(/userAgent|userAgentData|navigator\.platform/);
      expect(code, file).not.toMatch(/\b(iPhone|iPad|Android|isMobile)\b/);
    }
  });

  it('takes COMPACT_QUERY from useMedia and writes no breakpoint of its own', () => {
    const code = readFileSync(join(ADAPTIVE_DIR, 'capabilities.ts'), 'utf8');
    expect(code).toMatch(
      /import\s*\{[^}]*\bCOMPACT_QUERY\b[^}]*\}\s*from\s*'@\/shell\/layout\/useMedia'/,
    );
    expect(code).not.toMatch(/max-width|max-height|min-width|min-height/);
    expect(code).not.toMatch(/\b(767|768|499|500)\b/);
  });

  it('does not bring back the dropped parts of the old branch', () => {
    for (const { file, code } of engineSources()) {
      expect(code, file).not.toMatch(
        /AdaptiveWorkspaceState|adaptive-core\.css|PhoneShell|WideShell/,
      );
      // The engine must stay small: no antd or design-config import in the first chunk.
      expect(code, file).not.toMatch(/from 'antd'|@design-source/);
    }
  });
});
