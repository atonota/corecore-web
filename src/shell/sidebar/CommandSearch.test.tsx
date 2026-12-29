import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import type { ShellSearchData } from '../view-data';
import { ViewDataProvider } from '../view-data/ViewDataProvider';
import { CommandBox as Box } from './CommandBox';
import { useCommandDraft } from './commandDraft';

function CommandBox(props: Omit<ComponentProps<typeof Box>, 'draft'>) {
  return <Box draft={useCommandDraft(undefined)} {...props} />;
}

function Where() {
  const location = useLocation();
  return <output data-testid="where">{location.pathname}</output>;
}

function renderBox(search: ShellSearchData | undefined, onSubmitted = vi.fn()) {
  render(
    <ViewDataProvider value={search ? { search } : {}}>
      <MemoryRouter initialEntries={['/']}>
        <CommandBox mode="search" onSubmitted={onSubmitted} />
        <Routes>
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </ViewDataProvider>,
  );
  return onSubmitted;
}

async function submit(text: string) {
  const box = screen.getByRole('textbox');
  await userEvent.type(box, text);
  fireEvent.keyDown(box, { key: 'Enter' });
}

describe('Komut alanı global arama (G-93)', () => {
  it('IME yazımı bittiğinde son metni bir kez arar', async () => {
    const search = vi.fn<ShellSearchData['search']>().mockResolvedValue([]);
    renderBox({ search });
    const input = screen.getByRole('textbox');
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: 'にほん' } });
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    expect(search).not.toHaveBeenCalled();
    fireEvent.compositionEnd(input, { data: 'にほん' });
    await waitFor(() => expect(search).toHaveBeenCalledTimes(1));
    expect(search).toHaveBeenCalledWith('にほん', expect.any(AbortSignal));
  });
  it('"Ara" kipinde istek sunucu aramasına gider ve sonuçlar bağlantı olur', async () => {
    const search = vi.fn<ShellSearchData['search']>().mockResolvedValue([
      {
        doctype: 'Leave Application',
        name: 'HR-LAP-0001',
        title: 'HR-LAP-0001',
        content: 'Ayşe Yılmaz yıllık izin',
        href: '/hr/leave-application/HR-LAP-0001',
      },
    ]);
    const onSubmitted = renderBox({ search });
    await submit('izin');

    expect(search).toHaveBeenCalledWith('izin', expect.any(AbortSignal));
    const results = await screen.findByRole('list', { name: 'Search results' });
    const link = await screen.findByRole('link', { name: /HR-LAP-0001/ });
    expect(results).toContainElement(link);
    expect(link).toHaveAttribute('href', '/hr/leave-application/HR-LAP-0001');
    expect(screen.getByTestId('where')).toHaveTextContent('/');

    await userEvent.click(link);
    expect(screen.getByTestId('where')).toHaveTextContent('/hr/leave-application/HR-LAP-0001');
    expect(onSubmitted).toHaveBeenCalled();
  });

  it('istemci sonuçları süzmez, yalnız sunucunun döndürdüğünü gösterir', async () => {
    const search = vi
      .fn<ShellSearchData['search']>()
      .mockResolvedValue([{ doctype: 'Note', name: 'NOTE-1', title: 'Toplantı notu' }]);
    renderBox({ search });
    await submit('not');
    const results = await screen.findByRole('list', { name: 'Search results' });
    expect(results.querySelectorAll('li')).toHaveLength(1);
    // A result without an address stays plain text. No link to a wrong page is drawn.
    expect(screen.getByText('Toplantı notu')).toBeVisible();
    expect(screen.queryByRole('link', { name: /Toplantı notu/ })).toBeNull();
  });

  it('sonuç yoksa bunu söyler', async () => {
    const search = vi.fn<ShellSearchData['search']>().mockResolvedValue([]);
    renderBox({ search });
    await submit('yok');
    expect(await screen.findByText('No records found.')).toHaveAttribute('role', 'status');
  });

  it('arama başarısız olursa hata gösterir', async () => {
    const search = vi.fn<ShellSearchData['search']>().mockRejectedValue(new Error('ağ'));
    renderBox({ search });
    await submit('izin');
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not search/i);
  });

  it('kip "Ara" kipinden çıkınca süren arama isteği durur', async () => {
    let signal: AbortSignal | undefined;
    const search = vi.fn<ShellSearchData['search']>((_q, s) => {
      signal = s;
      return new Promise<never>(() => undefined);
    });
    const box = (mode: 'search' | 'ask') => (
      <ViewDataProvider value={{ search: { search } }}>
        <MemoryRouter initialEntries={['/']}>
          <CommandBox mode={mode} />
        </MemoryRouter>
      </ViewDataProvider>
    );
    const { rerender } = render(box('search'));
    await submit('izin');
    expect(signal?.aborted).toBe(false);

    rerender(box('ask'));
    expect(signal?.aborted).toBe(true);
  });

  it('arama bağlantısı yoksa istek asistana gider', async () => {
    renderBox(undefined);
    await submit('izin');
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/asistan'));
  });
});
