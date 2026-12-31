import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { CommandBox } from '../sidebar/CommandBox';
import { ViewDataProvider, type ShellSearchData } from '../view-data';

function box(search: ShellSearchData, tenant = 'one', user = 'admin') {
  return (
    <MemoryRouter>
      <ViewDataProvider value={{ search, modules: { tenant, user, mode: 'example' } }}>
        <CommandBox actions={[{ key: 'demo', label: 'Sample task', prompt: 'Create a quote' }]} />
      </ViewDataProvider>
    </MemoryRouter>
  );
}

it('keeps the search draft local across example selections', async () => {
  const search = vi.fn<ShellSearchData['search']>().mockResolvedValue([]);
  render(box({ search }));
  const user = userEvent.setup();
  await user.type(screen.getByRole('searchbox'), 'private');
  await user.click(screen.getByText('Task', { selector: '.ant-segmented-item-label' }));
  expect(screen.queryByRole('searchbox')).toBeNull();
  expect(screen.getByRole('status')).toHaveTextContent('Example task');
  await user.click(screen.getByText(/Sample task/));
  expect(search).not.toHaveBeenCalled();
  await user.click(screen.getByText('Search', { selector: '.ant-segmented-item-label' }));
  expect(screen.getByRole('searchbox')).toHaveValue('private');
  expect(search).not.toHaveBeenCalled();
});

// The module data has its own chunk. Slow networks draw the command box first.
it('keeps the text and the focus when the module data arrives late', async () => {
  const search = vi.fn<ShellSearchData['search']>().mockResolvedValue([]);
  const late = (modules?: { tenant: string; user: string; mode: 'example' }) => (
    <MemoryRouter>
      <ViewDataProvider value={{ search: { search }, ...(modules ? { modules } : {}) }}>
        <CommandBox />
      </ViewDataProvider>
    </MemoryRouter>
  );
  const { rerender } = render(late());
  await userEvent.type(screen.getByRole('searchbox'), 'private');
  rerender(late({ tenant: 'one', user: 'admin', mode: 'example' }));
  expect(screen.getByRole('searchbox')).toHaveValue('private');
  expect(screen.getByRole('searchbox')).toHaveFocus();
  // The data goes away for a moment and comes back for somebody else.
  rerender(late());
  rerender(late({ tenant: 'one', user: 'reader', mode: 'example' }));
  expect(screen.getByRole('searchbox')).toHaveValue('');
});

it.each([
  ['two', 'admin'],
  ['one', 'reader'],
])('isolates drafts and results for %s / %s', async (tenant, user) => {
  const search = vi
    .fn<ShellSearchData['search']>()
    .mockResolvedValue([{ doctype: 'Note', name: 'TEST-1', title: 'Private result' }]);
  const { rerender } = render(box({ search }));
  await userEvent.type(screen.getByRole('searchbox'), 'private{Enter}');
  await screen.findByText('Private result');
  rerender(box({ search }, tenant, user));
  expect(screen.queryByText('Private result')).toBeNull();
  expect(screen.getByRole('searchbox')).toHaveValue('');
});
