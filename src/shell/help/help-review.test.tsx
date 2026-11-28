import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppShell } from '../layout/AppShell';
import type { ShellHelpAnswer, ShellHelpData, ShellViewData } from '../view-data';
import { ViewDataProvider } from '../view-data';
import { HelpMarker, SELF_HELP_KEY } from './index';

/**
 * PR #40 incelemesinin bulguları (AJA-2668).
 * Her test bir bulgunun beklenen davranışını yazar.
 */

const original = window.matchMedia;

interface Layout {
  compact: boolean;
  dock: boolean;
}

/** Yerleşimi test içinde değiştirir. Dönen işlev yeni yerleşimi dinleyicilere bildirir. */
function mockMedia(initial: Layout) {
  let state = initial;
  const listeners = new Set<() => void>();
  window.matchMedia = (query: string) =>
    ({
      get matches() {
        if (query.includes('max-')) return state.compact;
        return query.includes('min-width') ? state.dock : false;
      },
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: (_: string, cb: () => void) => listeners.add(cb),
      removeEventListener: (_: string, cb: () => void) => listeners.delete(cb),
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList;
  return (next: Layout) => {
    state = next;
    act(() => listeners.forEach((cb) => cb()));
  };
}

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );
});

afterEach(() => {
  window.matchMedia = original;
  localStorage.clear();
  vi.unstubAllGlobals();
});

const answer = (over: Partial<ShellHelpAnswer> = {}): ShellHelpAnswer => ({
  title: 'Kayıt formu',
  content: 'Kaydı bu formda düzenlersiniz.',
  tour_url: '/tours/record',
  doc_url: 'https://docs.example.test/record',
  support_url: '/helpdesk/new',
  ...over,
});

function renderShell(help?: ShellHelpData) {
  const viewData: ShellViewData = help ? { help } : {};
  render(
    <MemoryRouter initialEntries={['/ilk']}>
      <ViewDataProvider value={viewData}>
        <AppShell>
          <label htmlFor="baslik">Başlık</label>
          <input id="baslik" />
          <Link to="/diger">Diğer sayfa</Link>
          <HelpMarker
            target={{ kind: 'field', label: 'Başlık', fieldname: 'title', description: 'Kısa ad.' }}
          />
          <HelpMarker
            target={{ kind: 'component', componentId: 'record-form', label: 'Kayıt formu' }}
          />
        </AppShell>
      </ViewDataProvider>
    </MemoryRouter>,
  );
}

const tab = () => screen.getByRole('button', { name: 'Yardım' });
const input = () => screen.getByLabelText('Başlık');
const holder = () => document.getElementById('shell-help') as HTMLElement;
const fieldMark = () => screen.getByRole('button', { name: 'Başlık alanının yardımı' });
const compMark = () => screen.getByRole('button', { name: 'Kayıt formu bileşeninin yardımı' });

async function panelReady() {
  await waitFor(() => expect(holder()).toContainElement(document.activeElement as HTMLElement));
  return holder();
}

describe('bulgu 1: Escape ve sabit panel', () => {
  it('sabit modda panelin dışındaki Escape paneli kapatmaz', async () => {
    mockMedia({ compact: false, dock: true });
    renderShell();
    await userEvent.click(tab());
    await panelReady();
    await userEvent.click(input());
    expect(input()).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(holder()).not.toHaveAttribute('hidden');
    expect(input()).toHaveFocus();
  });

  it('sabit modda panelin içindeki Escape paneli kapatır; odak kulakçığa döner', async () => {
    mockMedia({ compact: false, dock: true });
    renderShell();
    await userEvent.click(tab());
    await panelReady();
    await userEvent.click(input());
    within(holder()).getByRole('button', { name: 'Yardımı kapat' }).focus();
    await userEvent.keyboard('{Escape}');
    expect(holder()).toHaveAttribute('hidden');
    expect(tab()).toHaveFocus();
  });

  it('çekmece modunda Escape paneli kapatır; odak kulakçığa döner', async () => {
    mockMedia({ compact: true, dock: false });
    renderShell();
    await userEvent.click(tab());
    const panel = await panelReady();
    expect(panel).toHaveAttribute('role', 'dialog');
    await userEvent.keyboard('{Escape}');
    expect(holder()).toHaveAttribute('hidden');
    expect(tab()).toHaveFocus();
  });
});

describe('bulgu 3: tur, belge ve destek bağlantıları', () => {
  it('üç bağlantı da yeni sekmede açılır ve açan sayfaya erişemez', async () => {
    localStorage.setItem(SELF_HELP_KEY, 'on');
    mockMedia({ compact: false, dock: true });
    renderShell({ loadComponent: vi.fn(async () => answer()), loadField: vi.fn() });
    await userEvent.click(compMark());
    const p = within(await panelReady());
    for (const name of ['Tur', 'Belge', 'Destek talebi']) {
      const link = await p.findByRole('link', { name });
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      expect(link).toHaveAccessibleDescription('Yeni sekmede açılır.');
    }
  });
});

describe('bulgu 4: sayfa değişince panel', () => {
  it('sabit panel alan yardımını bırakır ve sayfa yardımına döner; odak yerinde kalır', async () => {
    localStorage.setItem(SELF_HELP_KEY, 'on');
    mockMedia({ compact: false, dock: true });
    renderShell();
    await userEvent.click(fieldMark());
    const p = within(await panelReady());
    expect(p.getByRole('heading', { name: 'Başlık' })).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Diğer sayfa' });
    await userEvent.click(link);
    expect(p.queryByRole('heading', { name: 'Başlık' })).toBeNull();
    expect(p.getByRole('heading', { name: 'Sayfa yardımı' })).toBeInTheDocument();
    expect(holder()).not.toHaveAttribute('hidden');
    expect(link).toHaveFocus();
  });
});

describe('bulgu 5: sabit moddan çekmeceye geçiş', () => {
  it('odak içerikteyken panel çekmece olursa odak panele geçer', async () => {
    const setLayout = mockMedia({ compact: false, dock: true });
    renderShell();
    await userEvent.click(tab());
    await panelReady();
    await userEvent.click(input());
    expect(input()).toHaveFocus();
    setLayout({ compact: true, dock: false });
    expect(holder()).toHaveAttribute('role', 'dialog');
    await waitFor(() => expect(holder()).toContainElement(document.activeElement as HTMLElement));
  });
});

describe('bulgu 6: başarısız yardım isteği', () => {
  it('hata önbelleğe alınmaz; işaret yeniden açılınca istek yeniden gider', async () => {
    localStorage.setItem(SELF_HELP_KEY, 'on');
    mockMedia({ compact: false, dock: true });
    const loadComponent = vi
      .fn<ShellHelpData['loadComponent']>()
      .mockRejectedValueOnce(new Error('ağ'))
      .mockResolvedValue(answer());
    renderShell({ loadComponent, loadField: vi.fn() });
    await userEvent.click(compMark());
    const p = within(await panelReady());
    expect(await p.findByText('Bu bileşen için yardım metni yok.')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(compMark());
    await panelReady();
    expect(await p.findByText('Kaydı bu formda düzenlersiniz.')).toBeInTheDocument();
    expect(loadComponent).toHaveBeenCalledTimes(2);
  });

  it('başarılı yanıt saklanır; işaret yeniden açılınca yeni istek gitmez', async () => {
    localStorage.setItem(SELF_HELP_KEY, 'on');
    mockMedia({ compact: false, dock: true });
    const loadComponent = vi.fn<ShellHelpData['loadComponent']>().mockResolvedValue(answer());
    renderShell({ loadComponent, loadField: vi.fn() });
    await userEvent.click(compMark());
    const p = within(await panelReady());
    expect(await p.findByText('Kaydı bu formda düzenlersiniz.')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(compMark());
    await panelReady();
    expect(p.getByText('Kaydı bu formda düzenlersiniz.')).toBeInTheDocument();
    expect(loadComponent).toHaveBeenCalledTimes(1);
  });
});
