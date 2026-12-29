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
import { useCommandDraft } from './commandDraft';

const actions = [
  { key: 'sayfa', label: 'Sayfa aç', to: '/iki?gorunum=kart' },
  { key: 'soru', label: 'Soru gönder', prompt: 'Örnek soru' },
];

const search = vi.fn<ShellSearchData['search']>();
let go: NavigateFunction;
let openMenu: () => void;
let enter: (workspace: string) => void;

/** The menu holds the command box only while it is open, as in the rail and on the phone. */
function Shell() {
  const [open, setOpen] = useState(true);
  const [workspace, setWorkspace] = useState('a');
  const draft = useCommandDraft(workspace);
  const navigate = useNavigate();
  useEffect(() => {
    go = navigate;
    openMenu = () => setOpen(true);
    enter = setWorkspace;
  }, [navigate]);
  return (
    <>
      <div id="shell-drawer">
        {open && <CommandBox draft={draft} actions={actions} onSubmitted={() => setOpen(false)} />}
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
  search.mockResolvedValue([{ doctype: 'Note', name: 'N1', title: 'Bulunan', href: '/iki' }]);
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

const field = () => screen.getByRole('textbox');
const main = () => screen.getByRole('main');

async function press(el: HTMLElement, key = '{Enter}') {
  act(() => el.focus());
  await userEvent.keyboard(key);
}

describe('komut kutusundan klavyeyle açılan sayfa', () => {
  it('yazıp Enter ile gönderince odak içeriğe geçer', async () => {
    await userEvent.type(field(), 'Soru{Enter}');
    expect(screen.getByText('Asistan sayfası')).toBeInTheDocument();
    expect(main()).toHaveFocus();
  });

  it('asistan zaten açıkken yeni soru da odağı içeriğe geçirir', async () => {
    act(() => go('/asistan'));
    await userEvent.type(field(), 'Soru{Enter}');
    expect(main()).toHaveFocus();
  });

  it.each([
    ['Sayfa aç', '{Enter}', 'İkinci sayfa'],
    ['Soru gönder', ' ', 'Asistan sayfası'],
  ])('"%s" hazır eylemi klavyeyle çalışır ve odağı taşır', async (name, key, page) => {
    await press(screen.getByRole('button', { name }), key);
    expect(screen.getByText(page)).toBeInTheDocument();
    expect(main()).toHaveFocus();
  });

  it('hazır eylem fareyle odağı taşımaz', async () => {
    await userEvent.click(screen.getByText('Sayfa aç'));
    expect(screen.getByText('İkinci sayfa')).toBeInTheDocument();
    expect(main()).not.toHaveFocus();
  });

  it('gönder düğmesine fareyle basmak odağı taşımaz', async () => {
    await userEvent.type(field(), 'Soru');
    const send = document.querySelector<HTMLElement>('.ant-sender-actions-btn');
    await userEvent.click(send!);
    expect(screen.getByText('Asistan sayfası')).toBeInTheDocument();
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
    expect(field()).toHaveFocus();
  });

  it('yalnız arama yapınca odak alanda kalır, sonuç açılınca içeriğe geçer', async () => {
    await userEvent.click(screen.getByText('Search', { selector: '.ant-segmented-item-label' }));
    await userEvent.type(field(), 'bul{Enter}');
    const hit = await screen.findByRole('link', { name: /Bulunan/ });
    expect(field()).toHaveFocus();
    await press(hit);
    expect(screen.getByText('İkinci sayfa')).toBeInTheDocument();
    expect(main()).toHaveFocus();
  });
});

describe('komut kutusundaki soru', () => {
  it('asistan bu soruyla açılınca silinir, asistan açıkken de', async () => {
    for (const text of ['İlk soru', 'İkinci soru']) {
      await userEvent.type(field(), `  ${text} {Enter}`);
      act(() => openMenu());
      expect(field()).toHaveValue('');
    }
  });

  it('başka sayfa, sorusuz asistan ve başka soru ile silinmez', async () => {
    await userEvent.type(field(), 'Yarım soru');
    act(() => go('/iki'));
    act(() => go('/asistan'));
    act(() => go('/asistan', { state: { q: 'Başka soru' } }));
    expect(field()).toHaveValue('Yarım soru');
  });

  it('Geri ve İleri ile asistana dönünce yeniden yazılan soru silinmez', async () => {
    await userEvent.type(field(), 'Aynı soru{Enter}');
    act(() => go(-1));
    expect(await screen.findByText('İlk sayfa')).toBeInTheDocument();
    act(() => openMenu());
    await userEvent.type(field(), 'Aynı soru');
    act(() => go(1));
    expect(await screen.findByText('Asistan sayfası')).toBeInTheDocument();
    expect(field()).toHaveValue('Aynı soru');
  });

  it('hazır eylem gönderilince yazılan soru silinmez', async () => {
    await userEvent.type(field(), 'Yarım soru');
    await userEvent.click(screen.getByText('Soru gönder'));
    expect(screen.getByText('Asistan sayfası')).toBeInTheDocument();
    act(() => openMenu());
    expect(field()).toHaveValue('Yarım soru');
  });

  it('çalışma alanı değişince silinir', async () => {
    await userEvent.type(field(), 'Yarım soru');
    act(() => enter('b'));
    expect(field()).toHaveValue('');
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
