// The name ends with `.node.test.ts`. So Node types apply only to this test.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(`${process.cwd()}/${path}`, 'utf8');

/**
 * Initial load budget (G-137 review).
 * The shell does not download the help panel with itself. The panel downloads on first open.
 * The panel does not take `Switch` from the barrel file. The barrel file also pulls `InputNumber`
 * and `Radio` into the bundle.
 */
describe('yardım paneli içe aktarmaları', () => {
  it('kabuk paneli yalnız dinamik içe aktarmayla alır', () => {
    const shell = read('src/shell/layout/AppShell.tsx');
    expect(shell).not.toMatch(/^import[^;]*from '\.\.\/help\/HelpPanel';/m);
    expect(shell).toMatch(/import\('\.\.\/help\/HelpPanel'\)/);
  });

  it('panel Switch bileşenini kendi dosyasından alır', () => {
    const panel = read('src/shell/help/HelpPanel.tsx');
    expect(panel).not.toMatch(/from '@\/components\/controls'/);
    expect(panel).toMatch(/from '@\/components\/controls\/Switch'/);
  });
});
