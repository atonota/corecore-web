// Role names on the administration pages come from the server names. Requests keep the raw name.
import { cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { LanguageProvider } from '@/app/locale';
import { DisplayNamesContext, useDisplayNames } from '@/shell/display-names';
import { displayNamesFrom } from '@/shell/nav';
import { displayCell } from '@/views/collection/presentation';
import type { CollectionField } from '@/views/collection/types';

import { ModuleProvider, type AdminClient } from '../runtime';
import { RoleMatrix } from './RoleMatrix';

// jsdom has no ResizeObserver. The matrix measures only for the scroll note.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe = vi.fn();
    disconnect = vi.fn();
  },
);

afterEach(cleanup);

const ROLES = {
  'PLT AI Manager': 'AI Manager',
  'PLT Auditor': 'Auditor',
  Auditor: 'Auditor',
  'Sales User': 'Sales User',
};

it('lists roles by display name and tells two roles with one name apart', async () => {
  const setRolePermission = vi.fn().mockResolvedValue({});
  const admin = {
    listRoles: vi.fn().mockResolvedValue({
      data: Object.keys(ROLES).map((name) => ({ name, desk_access: 0, disabled: 0 })),
    }),
    listRolePermissions: vi.fn(async (doctype: string) => ({
      doctype,
      stored: true,
      rows: [{ role: 'PLT Auditor', permlevel: 0, if_owner: 0, read: 1 }],
    })),
    setRolePermission,
  } as unknown as AdminClient;
  render(
    <LanguageProvider initialLanguage="en">
      <DisplayNamesContext.Provider value={displayNamesFrom([], 'en', null, {}, ROLES)}>
        <ModuleProvider value={{ tenant: 'example-site', user: 'manager', mode: 'example' }}>
          <RoleMatrix admin={admin} />
        </ModuleProvider>
      </DisplayNamesContext.Provider>
    </LanguageProvider>,
  );
  fireEvent.mouseDown(await screen.findByLabelText('Role'));
  const shown = [...document.querySelectorAll('.ant-select-item-option')].map((o) => o.textContent);
  expect(shown).toEqual(['AI Manager', 'Auditor', 'Auditor (PLT Auditor)', 'Sales User']);

  fireEvent.click(screen.getByText('Auditor (PLT Auditor)'));
  const matrix = await screen.findByRole('region', {
    name: 'Role matrix: Auditor (PLT Auditor)',
  });
  fireEvent.click(within(matrix).getAllByRole('checkbox', { name: /Write|Edit/ })[0]!);
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  fireEvent.click(await screen.findByRole('button', { name: /Save changes/ }));
  await vi.waitFor(() => expect(setRolePermission).toHaveBeenCalled());
  expect(setRolePermission.mock.calls[0]?.[0]).toMatchObject({ role: 'PLT Auditor' });
});

it('tells a role made after the menu was read apart from the role with that display name', () => {
  const { result } = renderHook(() => useDisplayNames(), {
    wrapper: ({ children }) => (
      <DisplayNamesContext.Provider
        value={displayNamesFrom([], 'en', null, {}, { 'PLT AI Manager': 'AI Manager' })}
      >
        {children}
      </DisplayNamesContext.Provider>
    ),
  });
  expect(result.current.roleOptions(['PLT AI Manager', 'AI Manager'])).toEqual([
    { value: 'AI Manager', label: 'AI Manager' },
    { value: 'PLT AI Manager', label: 'AI Manager (PLT AI Manager)' },
  ]);
  // A link field names one role at a time.
  expect(result.current.record('Role', 'PLT AI Manager')).toBe('AI Manager');
  expect(result.current.record('Role', 'AI Manager')).toBe('AI Manager (AI Manager)');
});

it('shows a role column of a list by display name', () => {
  const field = { fieldname: 'name', fieldtype: 'Data', nameOf: 'Role' } as CollectionField;
  const shown = displayCell(
    { name: 'PLT AI Manager' },
    field,
    {} as never,
    (key) => key,
    (type, name) => `${type}:${name}`,
  );
  expect(shown).toBe('Role:PLT AI Manager');
});
