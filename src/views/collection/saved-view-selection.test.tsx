// Saved views that arrive after the list (G-70). The view name and the applied query always agree.
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { expect, it, vi } from 'vitest';

import { CollectionView } from './CollectionView';
import { sampleDefinition } from './sample';
import { render } from './test-support/render';
import type { ListRequest, SavedView } from './types';

const pending: SavedView = {
  id: 'bekleyen',
  label: 'Bekleyenler',
  query: { filter: 'status', value: 'Açık' },
};
const answer = {
  data: [{ name: 'ORNEK-0001', title: 'Örnek veri 1', status: 'Açık', amount: 25 }],
  hasNextPage: true,
};

function Address() {
  return <output aria-label="Adres">{useLocation().search}</output>;
}

function open(
  search: string,
  list: (request: ListRequest, signal: AbortSignal) => Promise<unknown>,
) {
  const source = { list };
  const tree = (views?: readonly SavedView[]) => (
    <MemoryRouter initialEntries={['/' + search]}>
      <CollectionView definition={sampleDefinition} source={source} savedViews={views} />
      <Address />
    </MemoryRouter>
  );
  const view = render(tree());
  return {
    /** The saved views arrive from the server. */
    arrive: (views: readonly SavedView[]) => {
      view.rerender(tree(views));
    },
  };
}
const address = () => new URLSearchParams(screen.getByLabelText('Adres').textContent);
const checked = () =>
  screen
    .getAllByRole<HTMLInputElement>('radio')
    .filter((radio) => radio.checked)
    .map((radio) => radio.parentElement?.textContent);

it('sends the list request once when the saved views arrive first', async () => {
  let release: (value: unknown) => void = () => undefined;
  const signals: AbortSignal[] = [];
  const list = vi.fn((_request: ListRequest, signal: AbortSignal) => {
    signals.push(signal);
    return new Promise<unknown>((resolve) => {
      release = resolve;
    });
  });
  const { arrive } = open('', list);
  await waitFor(() => {
    expect(list).toHaveBeenCalledTimes(1);
  });
  arrive([pending]);
  expect(await screen.findByRole('radio', { name: 'Bekleyenler' })).toBeInTheDocument();
  await act(async () => {
    release(answer);
    await Promise.resolve();
  });
  expect(await screen.findByText('ORNEK-0001')).toBeInTheDocument();
  expect(list).toHaveBeenCalledTimes(1);
  expect(signals[0]?.aborted).toBe(false);
});

it('applies the filter of a view the address only names', async () => {
  const list = vi.fn((_request: ListRequest) => Promise.resolve(answer));
  const { arrive } = open('?saved=bekleyen', list);
  await screen.findByText('ORNEK-0001');
  expect(checked()).toEqual(['Tümü']);
  arrive([pending]);
  await waitFor(() => {
    expect(list.mock.calls.at(-1)?.[0].filters).toEqual([['status', '=', 'Açık']]);
  });
  expect(checked()).toEqual(['Bekleyenler']);
  expect(screen.getByText('1 süzgeç etkin')).toBeInTheDocument();
});

it('does not select a view that changed on the server after the link was made', async () => {
  const list = vi.fn((_request: ListRequest) => Promise.resolve(answer));
  const { arrive } = open('?saved=bekleyen&filter=status&value=Kapal%C4%B1', list);
  arrive([pending]);
  await screen.findByText('ORNEK-0001');
  expect(list.mock.calls.at(-1)?.[0].filters).toEqual([['status', '=', 'Kapalı']]);
  expect(checked()).toEqual([]);
});

it('keeps the named view when the page changes before the views arrive', async () => {
  const list = vi.fn((_request: ListRequest) => Promise.resolve(answer));
  const { arrive } = open('?saved=bekleyen', list);
  await screen.findByText('ORNEK-0001');
  fireEvent.click(screen.getByRole('button', { name: 'Sonraki sayfa' }));
  await waitFor(() => {
    expect(address().get('page')).toBe('2');
  });
  expect(address().get('saved')).toBe('bekleyen');
  arrive([pending]);
  await waitFor(() => {
    expect(checked()).toEqual(['Bekleyenler']);
  });
  expect(list.mock.calls.at(-1)?.[0].filters).toEqual([['status', '=', 'Açık']]);
});

it('keeps the named view when the page size changes before the views arrive', async () => {
  open('?saved=bekleyen', () => Promise.resolve(answer));
  await screen.findByText('ORNEK-0001');
  fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Sayfadaki kayıt sayısı' }));
  fireEvent.click(await screen.findByTitle('50'));
  await waitFor(() => {
    expect(address().get('size')).toBe('50');
  });
  expect(address().get('saved')).toBe('bekleyen');
});

it('drops an unknown view from the address once the views are known', async () => {
  const { arrive } = open('?saved=yok', () => Promise.resolve(answer));
  arrive([pending]);
  await screen.findByText('ORNEK-0001');
  fireEvent.click(screen.getByRole('button', { name: 'Sonraki sayfa' }));
  await waitFor(() => {
    expect(address().get('page')).toBe('2');
  });
  expect(address().has('saved')).toBe(false);
});

it('selects one option when a server view uses the id of the "Tümü" view', async () => {
  const { arrive } = open('', () => Promise.resolve(answer));
  arrive([{ ...pending, id: 'tumu' }]);
  await screen.findByText('ORNEK-0001');
  const values = screen.getAllByRole('radio').map((radio) => radio.getAttribute('value'));
  expect(new Set(values).size).toBe(2);
  expect(checked()).toEqual(['Tümü']);
  fireEvent.click(screen.getByRole('radio', { name: 'Bekleyenler' }));
  await waitFor(() => {
    expect(checked()).toEqual(['Bekleyenler']);
  });
  fireEvent.click(screen.getByRole('radio', { name: 'Tümü' }));
  await waitFor(() => {
    expect(checked()).toEqual(['Tümü']);
  });
});

it('selects one option when a server view has no filter of its own', async () => {
  const { arrive } = open('', () => Promise.resolve(answer));
  arrive([{ id: 'benim', label: 'Benim', query: { sort: 'name', direction: 'asc' } }]);
  await screen.findByText('ORNEK-0001');
  // The browser clears the first radio of a group itself, so the selected label is checked too.
  expect(checked()).toEqual(['Tümü']);
  fireEvent.click(screen.getByRole('radio', { name: 'Benim' }));
  await waitFor(() => {
    expect(checked()).toEqual(['Benim']);
  });
});
