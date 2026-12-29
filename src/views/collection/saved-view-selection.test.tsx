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
const rows = Array.from({ length: 25 }, (_, index) => ({
  name: `ORNEK-${String(index + 1).padStart(4, '0')}`,
  title: `Örnek veri ${index + 1}`,
  status: 'Açık',
  amount: index + 1,
}));
/** Answers like the server: only the asked part of the rows. */
const answerFor = ({ limit_start: from, limit_page_length: size }: ListRequest) => ({
  data: rows.slice(from, from + size),
  hasNextPage: rows.length > from + size,
});
const answered = () => vi.fn((request: ListRequest) => Promise.resolve(answerFor(request)));
/** Time for a request that must not be sent to show itself. */
const settle = () => act(() => new Promise((done) => setTimeout(done, 50)));

function Address() {
  return <output aria-label="Adres">{useLocation().search}</output>;
}

function open(
  search: string,
  list: (request: ListRequest, signal: AbortSignal) => Promise<unknown>,
) {
  const source = { list };
  const tree = (status: 'loading' | 'ready' | 'error', views?: readonly SavedView[]) => (
    <MemoryRouter initialEntries={['/' + search]}>
      <CollectionView
        definition={sampleDefinition}
        source={source}
        savedViews={views}
        savedViewsStatus={status}
      />
      <Address />
    </MemoryRouter>
  );
  const view = render(tree('loading'));
  return {
    /** The saved views arrive from the server. */
    arrive: (views: readonly SavedView[]) => {
      view.rerender(tree('ready', views));
    },
    /** The read of the saved views fails. */
    fail: () => {
      view.rerender(tree('error'));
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
    release(answerFor(list.mock.calls[0]![0]));
    await Promise.resolve();
  });
  expect(await screen.findByText('ORNEK-0001')).toBeInTheDocument();
  expect(list).toHaveBeenCalledTimes(1);
  expect(signals[0]?.aborted).toBe(false);
});

it('waits for a view the address only names and sends one filtered request', async () => {
  const list = answered();
  const { arrive } = open('?saved=bekleyen', list);
  await settle();
  expect(list).not.toHaveBeenCalled();
  expect(screen.getByText('Kayıtlar yükleniyor.')).toBeInTheDocument();
  expect(screen.queryByText('Etkin süzgeç yok.')).not.toBeInTheDocument();
  expect(checked()).toEqual([]);
  arrive([pending]);
  expect(await screen.findByText('ORNEK-0001')).toBeInTheDocument();
  expect(list.mock.calls.map(([request]) => request.filters)).toEqual([[['status', '=', 'Açık']]]);
  expect(checked()).toEqual(['Bekleyenler']);
  expect(screen.getByText('1 süzgeç etkin')).toBeInTheDocument();
});

it('opens the unfiltered list when "Tümü" is chosen during the wait', async () => {
  const list = answered();
  const { arrive } = open('?saved=bekleyen', list);
  fireEvent.click(screen.getByRole('radio', { name: 'Tümü' }));
  expect(await screen.findByText('ORNEK-0001')).toBeInTheDocument();
  expect(address().has('saved')).toBe(false);
  expect(checked()).toEqual(['Tümü']);
  // The late answer does not replace the choice.
  arrive([pending]);
  expect(await screen.findByRole('radio', { name: 'Bekleyenler' })).toBeInTheDocument();
  await settle();
  expect(checked()).toEqual(['Tümü']);
  expect(list.mock.calls.map(([request]) => request.filters)).toEqual([[]]);
});

it.each(['', '?page=2', '?saved=', '?saved=bekleyen&filter=status&value=A%C3%A7%C4%B1k'])(
  'does not wait for the views at the address "%s"',
  async (search) => {
    const list = answered();
    open(search, list);
    expect(await screen.findByText(/^ORNEK-00(01|21)$/)).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(1);
  },
);

it('does not select a view that changed on the server after the link was made', async () => {
  const list = answered();
  const { arrive } = open('?saved=bekleyen&filter=status&value=Kapal%C4%B1', list);
  arrive([pending]);
  await screen.findByText('ORNEK-0001');
  expect(list.mock.calls.at(-1)?.[0].filters).toEqual([['status', '=', 'Kapalı']]);
  expect(checked()).toEqual([]);
});

it('offers no next page during the wait and pages through the named view afterwards', async () => {
  const list = answered();
  const { arrive } = open('?saved=bekleyen', list);
  // The page buttons stay hidden until the first answer.
  expect(screen.getByText('Sonraki sayfa').closest('button')).toBeDisabled();
  arrive([pending]);
  await screen.findByText('ORNEK-0001');
  fireEvent.click(screen.getByRole('button', { name: 'Sonraki sayfa' }));
  expect(await screen.findByText('ORNEK-0021')).toBeInTheDocument();
  expect(address().get('saved')).toBe('bekleyen');
  expect(list.mock.calls.at(-1)?.[0].filters).toEqual([['status', '=', 'Açık']]);
  expect(checked()).toEqual(['Bekleyenler']);
});

it('keeps the named view when the page size changes during the wait', async () => {
  const list = answered();
  const { arrive } = open('?saved=bekleyen', list);
  fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Sayfadaki kayıt sayısı' }));
  fireEvent.click(await screen.findByTitle('50'));
  await waitFor(() => {
    expect(address().get('size')).toBe('50');
  });
  expect(address().get('saved')).toBe('bekleyen');
  expect(list).not.toHaveBeenCalled();
  arrive([pending]);
  expect(await screen.findByText('ORNEK-0025')).toBeInTheDocument();
  expect(list.mock.calls.map(([request]) => request.filters)).toEqual([[['status', '=', 'Açık']]]);
});

it('keeps the search text typed during the wait when the view arrives', async () => {
  const { arrive } = open('?saved=arama', answered());
  const box = () => screen.getByRole('textbox', { name: 'Kayıt ara' });
  fireEvent.change(box(), { target: { value: 'yarım' } });
  arrive([{ id: 'arama', label: 'Aramam', query: { search: 'veri' } }]);
  await screen.findByText('ORNEK-0001');
  expect(checked()).toEqual(['Aramam']);
  expect(box()).toHaveValue('yarım');
  // Choosing another view builds the search again.
  fireEvent.click(screen.getByRole('radio', { name: 'Tümü' }));
  await waitFor(() => {
    expect(box()).toHaveValue('');
  });
});

it('shows the search of the view when nothing was typed during the wait', async () => {
  const { arrive } = open('?saved=arama', answered());
  const box = () => screen.getByRole('textbox', { name: 'Kayıt ara' });
  fireEvent.change(box(), { target: { value: 'y' } });
  fireEvent.change(box(), { target: { value: '' } });
  arrive([{ id: 'arama', label: 'Aramam', query: { search: 'veri' } }]);
  await screen.findByText('ORNEK-0001');
  expect(box()).toHaveValue('veri');
});

const MISSING = 'Kayıtlı görünüm bulunamadı.';
const FAILED = 'Kayıtlı görünümler yüklenemedi.';

it('says that the named view is missing and opens the unfiltered list', async () => {
  const list = answered();
  const { arrive } = open('?saved=yok', list);
  expect(screen.queryByText(MISSING)).not.toBeInTheDocument();
  arrive([pending]);
  expect(await screen.findByText('ORNEK-0001')).toBeInTheDocument();
  expect(screen.getByText(MISSING)).toHaveAttribute('role', 'status');
  expect(list.mock.calls.map(([request]) => request.filters)).toEqual([[]]);
  expect(checked()).toEqual(['Tümü']);
});

it('says that the views could not be read and leaves no stale view in the address', async () => {
  const list = answered();
  const { fail } = open('?saved=bekleyen', list);
  fail();
  expect(await screen.findByText('ORNEK-0001')).toBeInTheDocument();
  expect(screen.getByText(FAILED)).toHaveAttribute('role', 'status');
  expect(checked()).toEqual(['Tümü']);
  // The page number belongs to the unfiltered list. It must not meet the view after a reload.
  fireEvent.click(screen.getByRole('button', { name: 'Sonraki sayfa' }));
  expect(await screen.findByText('ORNEK-0021')).toBeInTheDocument();
  expect(address().has('saved')).toBe(false);
});

it.each(['', '?saved=tumu&sort=name&direction=asc'])(
  'shows no message about a failed read at the address "%s"',
  async (search) => {
    const { fail } = open(search, answered());
    fail();
    await screen.findByText('ORNEK-0001');
    expect(screen.queryByText(FAILED)).not.toBeInTheDocument();
    expect(screen.queryByText(MISSING)).not.toBeInTheDocument();
  },
);

it('drops an unknown view from the address once the views are known', async () => {
  const { arrive } = open('?saved=yok', answered());
  arrive([pending]);
  await screen.findByText('ORNEK-0001');
  fireEvent.click(screen.getByRole('button', { name: 'Sonraki sayfa' }));
  await waitFor(() => {
    expect(address().get('page')).toBe('2');
  });
  expect(address().has('saved')).toBe(false);
});

it('selects one option when a server view uses the id of the "Tümü" view', async () => {
  const { arrive } = open('', answered());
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
  const { arrive } = open('', answered());
  arrive([{ id: 'benim', label: 'Benim', query: { sort: 'name', direction: 'asc' } }]);
  await screen.findByText('ORNEK-0001');
  // The browser clears the first radio of a group itself, so the selected label is checked too.
  expect(checked()).toEqual(['Tümü']);
  fireEvent.click(screen.getByRole('radio', { name: 'Benim' }));
  await waitFor(() => {
    expect(checked()).toEqual(['Benim']);
  });
});
