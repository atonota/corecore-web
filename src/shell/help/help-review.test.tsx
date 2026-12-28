import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppShell } from '../layout/AppShell';
import type { ShellHelpAnswer, ShellHelpData, ShellViewData } from '../view-data';
import { ViewDataProvider } from '../view-data';
import { HelpMarker, SELF_HELP_KEY } from './index';
import { renderInTurkish as render } from '@/shell/testing/renderInTurkish';

/**
 * Findings of the PR #40 review (AJA-2668).
 * Each test describes the expected behaviour of one finding.
 */

const original = window.matchMedia;

interface Layout {
  compact: boolean;
  dock: boolean;
}

/** Changes the layout inside the test. The returned function notifies listeners of the new layout. */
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

function renderShell(help?: ShellHelpData, doctype?: string) {
  const viewData: ShellViewData = help ? { help } : {};
  render(
    <MemoryRouter initialEntries={['/ilk']}>
      <ViewDataProvider value={viewData}>
        <AppShell>
          <label htmlFor="baslik">Başlık</label>
          <input id="baslik" />
          <Link to="/diger">Diğer sayfa</Link>
          <HelpMarker
            target={{
              kind: 'field',
              label: 'Başlık',
              fieldname: 'title',
              description: 'Kısa ad.',
              doctype,
            }}
          />
          <HelpMarker
            target={{
              kind: 'component',
              componentId: 'record-form',
              labelKey: 'record.helpComponentLabel',
            }}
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

const FAILED = /Yardım yüklenemedi/;
const EMPTY = 'Bu bileşen için yardım metni yok.';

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
    expect(await p.findByText(FAILED)).toBeInTheDocument();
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

/**
 * QA finding (AJA-2702, AJA-2715): the docked panel stays open.
 * The user presses the same marker again. If the previous request failed, the request goes again.
 */
describe('AJA-2715: sabit panel açıkken aynı işarete yeniden basma', () => {
  it('önceki istek başarısızsa istek yeniden gider ve yardım görünür', async () => {
    localStorage.setItem(SELF_HELP_KEY, 'on');
    mockMedia({ compact: false, dock: true });
    const loadComponent = vi
      .fn<ShellHelpData['loadComponent']>()
      .mockRejectedValueOnce(new Error('ağ'))
      .mockResolvedValue(answer());
    renderShell({ loadComponent, loadField: vi.fn() });
    await userEvent.click(compMark());
    const p = within(await panelReady());
    expect(await p.findByText(FAILED)).toBeInTheDocument();
    // The panel stays open. The user presses the same marker without closing the panel.
    await userEvent.click(compMark());
    expect(await p.findByText('Kaydı bu formda düzenlersiniz.')).toBeInTheDocument();
    expect(p.queryByText(FAILED)).toBeNull();
    expect(loadComponent).toHaveBeenCalledTimes(2);
    expect(tab()).toHaveAttribute('aria-expanded', 'true');
  });

  it('istek başarısız olunca panel hata olduğunu söyler; "yardım metni yok" yazmaz', async () => {
    localStorage.setItem(SELF_HELP_KEY, 'on');
    mockMedia({ compact: false, dock: true });
    const loadComponent = vi
      .fn<ShellHelpData['loadComponent']>()
      .mockRejectedValue(new Error('ağ'));
    renderShell({ loadComponent, loadField: vi.fn() });
    await userEvent.click(compMark());
    const p = within(await panelReady());
    const alert = await p.findByRole('alert');
    expect(alert).toHaveTextContent(FAILED);
    expect(p.queryByText(EMPTY)).toBeNull();
    // The second try fails too. The message stays and the request has gone again.
    await userEvent.click(compMark());
    await waitFor(() => expect(loadComponent).toHaveBeenCalledTimes(2));
    expect(await p.findByRole('alert')).toHaveTextContent(FAILED);
    expect(p.queryByText(EMPTY)).toBeNull();
  });

  it('başarılı yanıt saklanır; açık panelde aynı işarete basmak yeni istek göndermez', async () => {
    localStorage.setItem(SELF_HELP_KEY, 'on');
    mockMedia({ compact: false, dock: true });
    const loadComponent = vi.fn<ShellHelpData['loadComponent']>().mockResolvedValue(answer());
    renderShell({ loadComponent, loadField: vi.fn() });
    await userEvent.click(compMark());
    const p = within(await panelReady());
    expect(await p.findByText('Kaydı bu formda düzenlersiniz.')).toBeInTheDocument();
    await userEvent.click(compMark());
    await userEvent.click(compMark());
    expect(p.getByText('Kaydı bu formda düzenlersiniz.')).toBeInTheDocument();
    expect(loadComponent).toHaveBeenCalledTimes(1);
  });

  it('sunucu yardım vermezse panel "yardım metni yok" yazar; hata iletisi çıkmaz', async () => {
    localStorage.setItem(SELF_HELP_KEY, 'on');
    mockMedia({ compact: false, dock: true });
    const loadComponent = vi.fn<ShellHelpData['loadComponent']>().mockResolvedValue(null);
    renderShell({ loadComponent, loadField: vi.fn() });
    await userEvent.click(compMark());
    const p = within(await panelReady());
    expect(await p.findByText(EMPTY)).toBeInTheDocument();
    expect(p.queryByRole('alert')).toBeNull();
    // "No help" is a reply too. Pressing again does not send a new request.
    await userEvent.click(compMark());
    expect(loadComponent).toHaveBeenCalledTimes(1);
  });

  it('alan yardımı başarısız olursa alan açıklaması kalır ve hata iletisi görünür', async () => {
    localStorage.setItem(SELF_HELP_KEY, 'on');
    mockMedia({ compact: false, dock: true });
    const loadField = vi
      .fn<ShellHelpData['loadField']>()
      .mockRejectedValueOnce(new Error('ağ'))
      .mockResolvedValue(answer({ content: 'Başlığı kısa yazın.' }));
    renderShell({ loadComponent: vi.fn(), loadField }, 'Örnek Kayıt');
    await userEvent.click(fieldMark());
    const p = within(await panelReady());
    expect(await p.findByRole('alert')).toHaveTextContent(FAILED);
    expect(p.getByText('Kısa ad.')).toBeInTheDocument();
    await userEvent.click(fieldMark());
    expect(await p.findByText('Başlığı kısa yazın.')).toBeInTheDocument();
    expect(p.queryByRole('alert')).toBeNull();
    expect(loadField).toHaveBeenCalledTimes(2);
  });
});

/**
 * ProPR finding 4 (AJA-2947): a field marker opens the panel, the user closes it with the tab.
 * Expected: focus stays on the tab the user pressed. Focus does not go to the field marker.
 */
describe('AJA-2947: paneli kulakçıktan kapatma', () => {
  it('paneli alan işareti açtıysa kulakçık kapatınca odak kulakçığa döner', async () => {
    localStorage.setItem(SELF_HELP_KEY, 'on');
    mockMedia({ compact: false, dock: true });
    renderShell();
    await userEvent.click(fieldMark());
    await panelReady();
    await userEvent.click(tab());
    expect(holder()).toHaveAttribute('hidden');
    expect(tab()).toHaveFocus();
  });

  it('Escape yine paneli açan alan işaretine döner', async () => {
    localStorage.setItem(SELF_HELP_KEY, 'on');
    mockMedia({ compact: false, dock: true });
    renderShell();
    await userEvent.click(fieldMark());
    await panelReady();
    await userEvent.keyboard('{Escape}');
    expect(holder()).toHaveAttribute('hidden');
    expect(fieldMark()).toHaveFocus();
  });
});
