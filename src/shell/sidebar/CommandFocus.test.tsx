import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState } from 'react';
import type { NavigateFunction } from 'react-router-dom';
import { BrowserRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BottomBar } from '../layout/BottomBar';
import { MenuFocus } from '../layout/MenuFocus';
import type { ShellSearchData } from '../view-data';
import { ViewDataProvider } from '../view-data/ViewDataProvider';
import { CommandBox } from './CommandBox';

const actions = [
  { key: 'sayfa', label: 'Sayfa aç', to: '/iki?gorunum=kart' },
  { key: 'ornek', label: 'Teklif oluştur', prompt: 'Yeni teklif' },
];

const search = vi.fn<ShellSearchData['search']>();
let go: NavigateFunction;

/** The menu holds the command box only while it is open, as in the rail and on the phone. */
function Shell() {
  const [open, setOpen] = useState(true);
  const navigate = useNavigate();
  useEffect(() => {
    go = navigate;
  }, [navigate]);
  return (
    <>
      <div id="shell-drawer">
        {open && <CommandBox actions={actions} onSubmitted={() => setOpen(false)} />}
      </div>
      <main id="main">
        <MenuFocus />
        <Routes>
          <Route path="/asistan" element={<p>Asistan sayfası</p>} />
          <Route path="/iki" element={<p>İkinci sayfa</p>} />
          <Route path="*" element={<p>İlk sayfa</p>} />
        </Routes>
      </main>
      <BottomBar open={false} opener={null} onMenu={() => undefined} onSearch={() => undefined} />
    </>
  );
}

beforeEach(() => {
  // jsdom has no ResizeObserver. The bottom bar only measures its size with it.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = () => undefined;
      disconnect = () => undefined;
    },
  );
  search
    .mockReset()
    .mockResolvedValue([{ doctype: 'Note', name: 'N1', title: 'Bulunan', href: '/iki' }]);
  // The live panel does not sit at the root address.
  window.history.replaceState(null, '', '/panel/');
  render(
    <ViewDataProvider value={{ search: { search } }}>
      <BrowserRouter basename="/panel">
        <Shell />
      </BrowserRouter>
    </ViewDataProvider>,
  );
});

const field = () => screen.getByRole('searchbox');
const main = () => screen.getByRole('main');

async function press(el: HTMLElement, key = '{Enter}') {
  act(() => el.focus());
  await userEvent.keyboard(key);
}

describe('komut kutusundan klavyeyle açılan sayfa', () => {
  it.each(['{Enter}', ' '])(
    'sayfa açan hazır eylem "%s" ile çalışır ve odağı taşır',
    async (key) => {
      await press(screen.getByRole('button', { name: 'Sayfa aç' }), key);
      expect(screen.getByText('İkinci sayfa')).toBeInTheDocument();
      expect(main()).toHaveFocus();
    },
  );

  it('örnek gösteren hazır eylem sayfa açmaz ve odağı tutar', async () => {
    const example = screen.getByRole('button', { name: 'Example · Teklif oluştur' });
    await press(example);
    expect(screen.getByRole('status')).toHaveTextContent('Example · Yeni teklif');
    expect(screen.getByText('İlk sayfa')).toBeInTheDocument();
    expect(example).toHaveFocus();
    // The press leaves no note: a page that opens later does not take the focus.
    act(() => go('/iki'));
    expect(example).toHaveFocus();
  });

  it('hazır eylem fareyle odağı taşımaz', async () => {
    await userEvent.click(screen.getByText('Sayfa aç'));
    expect(screen.getByText('İkinci sayfa')).toBeInTheDocument();
    expect(main()).not.toHaveFocus();
  });

  it('boş metinde Enter sonraki sayfaya odak vermez', async () => {
    await press(field());
    act(() => go('/asistan'));
    expect(field()).toHaveFocus();
  });

  it('IME yazımını bitiren Enter hiçbir şey açmaz', () => {
    act(() => field().focus());
    fireEvent.compositionStart(field());
    fireEvent.change(field(), { target: { value: 'にほん' } });
    fireEvent.keyDown(field(), { key: 'Enter', isComposing: true });
    expect(screen.getByText('İlk sayfa')).toBeInTheDocument();
    expect(search).not.toHaveBeenCalled();
    expect(field()).toHaveFocus();
  });

  it('yalnız arama yapınca odak alanda kalır, sonuç açılınca içeriğe geçer', async () => {
    await userEvent.type(field(), 'bul{Enter}');
    const hit = await screen.findByRole('link', { name: /Bulunan/ });
    expect(field()).toHaveFocus();
    await press(hit);
    expect(screen.getByText('İkinci sayfa')).toBeInTheDocument();
    expect(main()).toHaveFocus();
  });
});

describe('alt çubuktan klavyeyle açılan sayfa', () => {
  const bar = () => document.querySelectorAll<HTMLElement>('.shell-bar-item');

  it.each([
    [0, 'İlk sayfa'],
    [2, 'Asistan sayfası'],
  ])('%s. sıradaki bağlantı odağı içeriğe taşır', async (index, page) => {
    await press(bar()[index]!);
    expect(screen.getByText(page)).toBeInTheDocument();
    expect(main()).toHaveFocus();
  });

  it.each([1, 3])('%s. sıradaki panel düğmesi odağı taşımaz', async (index) => {
    await press(bar()[index]!);
    expect(bar()[index]).toHaveFocus();
  });

  it('fareyle açınca odak içeriğe geçmez', async () => {
    await userEvent.click(bar()[2]!);
    expect(screen.getByText('Asistan sayfası')).toBeInTheDocument();
    expect(main()).not.toHaveFocus();
  });
});
