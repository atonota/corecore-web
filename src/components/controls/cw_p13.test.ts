// @vitest-environment node
import { ESLint } from 'eslint';
import { expect, it } from 'vitest';

it('harf kısayolunu fiziksel tuşa bağlamayı reddeder', async () => {
  const eslint = new ESLint();
  for (const [property, key, blocked] of [
    ['code', 'KeyK', true],
    ['key', 'k', false],
    ['code', 'Escape', false],
  ] as const) {
    const [result] = await eslint.lintText(
      `export const match = (event: KeyboardEvent) => event.${property} === '${key}';`,
      { filePath: 'src/shell/shortcut.ts' },
    );
    expect(result?.messages.some((m) => m.ruleId === 'no-restricted-syntax')).toBe(blocked);
  }
});
