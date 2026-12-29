import { expect, it } from 'vitest';
import { buildShellNav, groupNavigation } from './nav';

it.each([
  ['tr', 'Yönetim'],
  ['en', 'Administration'],
] as const)('groups permitted links in %s', (language, title) => {
  const nav = buildShellNav([], new Set(['PLT Tenant Settings']));
  const groups = groupNavigation([...nav, ...nav], language);
  expect(groups.map((g) => g.id)).toEqual(['review', 'management']);
  expect(groups[1]?.label).toBe(title);
  const paths = groups.flatMap((g) => g.children.map((link) => link.to));
  expect(paths).toContain('/settings');
  expect(paths).not.toContain('/settings/branding');
  expect(new Set(paths).size).toBe(paths.length);
});
