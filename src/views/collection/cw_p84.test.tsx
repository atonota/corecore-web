import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { expect, it } from 'vitest';

import { LanguageProvider } from '@/app/locale';
import CollectionRoute from '@/shell/pages/CollectionRoute';
import { ViewDataProvider } from '@/shell/view-data';
import { createDefinition } from './model';
import { sampleMeta } from './sample';
import type { ViewRoles } from './types';

const enabled = { providerAvailable: true, allowed: true };

function openCollection(views: NonNullable<ViewRoles['views']>) {
  const collection = {
    loadDefinition: async () => createDefinition(sampleMeta, { groupField: 'status', views }),
    source: {
      list: async () => ({ data: [{ name: 'ROW-1', status: 'Open' }], hasNextPage: false }),
    },
  };
  render(
    <LanguageProvider initialLanguage="en-GB">
      <MemoryRouter initialEntries={['/example/items?view=kanban']}>
        <ViewDataProvider value={{ collection }}>
          <Routes>
            <Route path="/:module/:doctype" element={<CollectionRoute />} />
          </Routes>
        </ViewDataProvider>
      </MemoryRouter>
    </LanguageProvider>,
  );
}

async function options() {
  const select = screen.getByRole('combobox', { name: 'View' });
  fireEvent.keyDown(select, { key: 'ArrowDown', keyCode: 40 });
  await screen.findByRole('listbox');
  return screen.getAllByRole('option').map((el) => el.textContent);
}

it('opens declared Kanban and excludes unavailable and undeclared views', async () => {
  openCollection({ kanban: enabled, report: { ...enabled, allowed: false } });
  await screen.findByText('Records on this page are grouped by status.', {}, { timeout: 3000 });
  expect(await options()).toEqual(['Table', 'Kanban']);
});

it.each([
  ['table only', { table: enabled }],
  ['missing provider', { kanban: { allowed: true } }],
  ['missing permission', { kanban: { providerAvailable: true } }],
  ['denied permission', { kanban: { ...enabled, allowed: false } }],
] as const)('keeps the list open for a direct Kanban link with %s', async (_, views) => {
  openCollection(views);
  await screen.findByText('ROW-1');
  expect(
    screen.getByText('The requested view is turned off right now. The table is shown.'),
  ).toBeVisible();
  expect(await options()).toEqual(['Table']);
});
