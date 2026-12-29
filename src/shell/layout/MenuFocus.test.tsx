import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { lazy, Suspense, useEffect, useRef } from 'react';
import { BrowserRouter, Link, Route, Routes, useNavigate } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';

import { focusContent } from './focusContent';
import { MenuFocus } from './MenuFocus';

function OwnFocus() {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  return <input ref={field} aria-label="Alan" />;
}

function Elsewhere() {
  const navigate = useNavigate();
  return <button onClick={() => navigate('/iki')}>Düğme</button>;
}

let arrive: () => void;

beforeEach(() => {
  const Slow = lazy(
    () =>
      new Promise<{ default: () => JSX.Element }>((resolve) => {
        arrive = () => resolve({ default: () => <p>Yavaş sayfa</p> });
      }),
  );
  window.history.replaceState(null, '', '/');
  render(
    <BrowserRouter>
      <div id="shell-drawer">
        <button>Grup</button>
        <Link to="/">Bir</Link>
        <Link to="/iki">İki</Link>
        <Link to="/alan">Alanlı</Link>
        <Link to="/yavas">Yavaş</Link>
      </div>
      <nav className="shell-bar">
        <Link to="/yavas">Çubuktaki yavaş</Link>
        <button>Çubuktaki menü</button>
      </nav>
      <main id="main">
        <MenuFocus />
        <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<Elsewhere />} />
            <Route path="/iki" element={<p>İkinci sayfa</p>} />
            <Route path="/alan" element={<OwnFocus />} />
            <Route path="/yavas" element={<Slow />} />
          </Routes>
        </Suspense>
      </main>
    </BrowserRouter>,
  );
});

const link = (name: string) => screen.getByRole('link', { name });

describe('menüden klavyeyle açılan sayfa', () => {
  it.each(['İki', 'Bir'])('"%s" bağlantısı Enter ile odağı içeriğe taşır', async (name) => {
    link(name).focus();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('fareyle açınca odak taşınmaz', async () => {
    await userEvent.click(link('İki'));
    expect(screen.getByText('İkinci sayfa')).toBeInTheDocument();
    expect(screen.getByRole('main')).not.toHaveAttribute('tabindex');
  });

  it('yeni sekmede açma odağı taşımaz', () => {
    link('İki').focus();
    fireEvent.click(link('İki'), { ctrlKey: true });
    expect(link('İki')).toHaveFocus();
  });

  it('sayfanın kendi verdiği odağı ezmez', async () => {
    link('Alanlı').focus();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('textbox', { name: 'Alan' })).toHaveFocus();
  });

  it('grup düğmesinden sonra içerikteki düğme odağı taşımaz', async () => {
    screen.getByRole('button', { name: 'Grup' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Grup' })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Düğme' }));
    expect(screen.getByText('İkinci sayfa')).toBeInTheDocument();
    expect(screen.getByRole('main')).not.toHaveFocus();
  });

  it('sayfa geç gelse de odağı içeriğe taşır', async () => {
    link('Yavaş').focus();
    await userEvent.keyboard('{Enter}');
    await act(async () => arrive());
    expect(await screen.findByText('Yavaş sayfa')).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it.each(['{Tab}', '{Shift>}{Tab}{/Shift}', '{ArrowUp}'])(
    'sayfa beklenirken basılan %s tuşu taşımayı iptal eder',
    async (keys) => {
      link('Yavaş').focus();
      await userEvent.keyboard(`{Enter}${keys}`);
      await act(async () => arrive());
      expect(await screen.findByText('Yavaş sayfa')).toBeInTheDocument();
      expect(screen.getByRole('main')).not.toHaveFocus();
    },
  );

  it('sayfa beklenirken fareyle başka yere geçen kişinin odağı kalır', async () => {
    link('Yavaş').focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(screen.getByRole('button', { name: 'Grup' }));
    await act(async () => arrive());
    expect(await screen.findByText('Yavaş sayfa')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Grup' })).toHaveFocus();
  });

  it('sayfa beklenirken alt çubukta tuşsuz taşınan odak yerinde kalır', async () => {
    link('Çubuktaki yavaş').focus();
    await userEvent.keyboard('{Enter}');
    const menu = screen.getByRole('button', { name: 'Çubuktaki menü' });
    act(() => menu.focus());
    await act(async () => arrive());
    expect(await screen.findByText('Yavaş sayfa')).toBeInTheDocument();
    expect(menu).toHaveFocus();
  });

  it('art arda iki seçimde odak son sayfayla gelir', async () => {
    link('Yavaş').focus();
    await userEvent.keyboard('{Enter}');
    link('İki').focus();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByText('İkinci sayfa')).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveFocus();
  });
});

describe('focusContent', () => {
  it('odak verilemezse iz bırakmaz', () => {
    const main = screen.getByRole('main');
    main.focus = () => undefined;
    expect(focusContent()).toBe(false);
    expect(main).not.toHaveAttribute('tabindex');
  });
});
