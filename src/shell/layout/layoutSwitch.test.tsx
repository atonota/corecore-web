// AJA-3668, design document AJA-3605 section 5: focus and form data survive a layout switch.
// The media query and the visual viewport are controlled by the test, so the switch happens
// while the shell stays mounted, the same way a phone rotates or a window widens.
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@ant-design/x', () => import('../testing/antdXMock'));

import { LanguageProvider } from '@/app/locale';

import { FocusDimProvider } from '../focus-dim';
import { routeNav } from '../nav';
import { sampleNav, sampleWorkspaces } from '../sampleData';
import { Sidebar } from '../sidebar/Sidebar';
import { AppShell } from './AppShell';
import { COMPACT_QUERY } from './useMedia';

const originalMatchMedia = window.matchMedia;
const originalViewport = Object.getOwnPropertyDescriptor(window, 'visualViewport');
const originalInnerHeight = window.innerHeight;

let compact = true;
const mediaListeners = new Set<() => void>();
const viewportListeners = new Set<() => void>();
const viewport = { height: 800, scale: 1 };

function setCompact(next: boolean) {
  act(() => {
    compact = next;
    mediaListeners.forEach((l) => l());
  });
}

/** Opens or closes the virtual keyboard: the visual viewport shrinks, the window does not. */
function setKeyboard(open: boolean) {
  act(() => {
    viewport.height = open ? 400 : 800;
    viewportListeners.forEach((l) => l());
  });
}

beforeEach(() => {
  compact = true;
  viewport.height = 800;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );
  window.matchMedia = (query: string) =>
    ({
      get matches() {
        return query === COMPACT_QUERY ? compact : false;
      },
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: (_: string, cb: () => void) => mediaListeners.add(cb),
      removeEventListener: (_: string, cb: () => void) => mediaListeners.delete(cb),
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList;
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
  Object.defineProperty(window, 'visualViewport', {
    configurable: true,
    value: {
      get height() {
        return viewport.height;
      },
      get scale() {
        return viewport.scale;
      },
      addEventListener: (_: string, cb: () => void) => viewportListeners.add(cb),
      removeEventListener: (_: string, cb: () => void) => viewportListeners.delete(cb),
    },
  });
});

afterEach(() => {
  window.matchMedia = originalMatchMedia;
  if (originalViewport) Object.defineProperty(window, 'visualViewport', originalViewport);
  else Reflect.deleteProperty(window, 'visualViewport');
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalInnerHeight });
  mediaListeners.clear();
  viewportListeners.clear();
  localStorage.clear();
  vi.unstubAllGlobals();
});

function renderShell() {
  render(
    // The menu follows the account's language (AJA-3611). These tests read the Turkish menu.
    <LanguageProvider initialLanguage="tr">
      <MemoryRouter>
        <AppShell>
          <label>
            Not
            <input defaultValue="" />
          </label>
        </AppShell>
      </MemoryRouter>
    </LanguageProvider>,
  );
  return {
    shell: () => document.body.querySelector('.shell'),
    drawer: () => document.getElementById('shell-drawer'),
  };
}

describe('kabuk türü değişimi', () => {
  it('yazılan metin, seçim ve odak aynı öğede kalır; öğe yeniden kurulmaz', async () => {
    renderShell();
    const user = userEvent.setup();
    const input = screen.getByRole('textbox', { name: 'Not' });
    await user.type(input, 'merhaba dünya');
    (input as HTMLInputElement).setSelectionRange(2, 7);

    setCompact(false);
    expect(document.body.querySelector('.shell')).toHaveAttribute('data-layout', 'wide');
    expect(screen.getByRole('textbox', { name: 'Not' })).toBe(input);
    expect(input).toHaveValue('merhaba dünya');
    expect(input).toHaveFocus();
    expect([
      (input as HTMLInputElement).selectionStart,
      (input as HTMLInputElement).selectionEnd,
    ]).toEqual([2, 7]);

    setCompact(true);
    expect(screen.getByRole('textbox', { name: 'Not' })).toBe(input);
    expect(input).toHaveFocus();
  });

  it('telefondan geniş ekrana geçince açık çekmece kapanır ve geri dönünce kapalı kalır', async () => {
    const { drawer } = renderShell();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Menüyü aç' }));
    expect(drawer()).toHaveAttribute('data-open', 'true');

    setCompact(false);
    expect(screen.getByRole('main')).not.toHaveAttribute('inert');

    setCompact(true);
    expect(drawer()).toHaveAttribute('data-open', 'false');
    expect(screen.getByRole('main')).not.toHaveAttribute('inert');
  });

  it('geniş ekrandan telefona geçince gizlenen menüdeki odak menü düğmesine döner', async () => {
    compact = false;
    renderShell();
    // The home link of the menu is named "Bekleyenler" (mock-up AJA-880).
    const link = screen.getByRole('link', { name: 'Bekleyenler' });
    act(() => link.focus());
    expect(link).toHaveFocus();

    setCompact(true);
    expect(screen.getByRole('button', { name: 'Menüyü aç' })).toHaveFocus();
  });

  it('telefondan geniş ekrana geçince kaybolan düğmedeki odak menüye geçer', async () => {
    renderShell();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Menüyü aç' }));
    const close = screen.getByRole('button', { name: 'Menüyü kapat' });
    act(() => close.focus());

    setCompact(false);
    const nav = screen.getByRole('complementary');
    expect(nav).toContainElement(document.activeElement as HTMLElement);
  });

  it('sanal klavye açıkken kabuk türü değişmez; klavye kapanınca değişir', async () => {
    const { shell } = renderShell();
    const user = userEvent.setup();
    const input = screen.getByRole('textbox', { name: 'Not' });
    await user.type(input, 'abc');
    setKeyboard(true);

    setCompact(false);
    expect(shell()).toHaveAttribute('data-layout', 'compact');
    expect(input).toHaveFocus();

    setKeyboard(false);
    expect(shell()).toHaveAttribute('data-layout', 'wide');
    expect(input).toHaveValue('abc');
  });
});

describe('alt menü paneli', () => {
  function renderSidebar(isCompact: boolean) {
    const ui = (c: boolean) => (
      <MemoryRouter initialEntries={['/']}>
        <FocusDimProvider>
          <Sidebar
            variant="solid"
            onVariantChange={vi.fn()}
            nav={[...routeNav, ...sampleNav]}
            agents={[]}
            workspaces={{ items: sampleWorkspaces, current: 'a' }}
            compact={c}
          />
        </FocusDimProvider>
      </MemoryRouter>
    );
    const view = render(ui(isCompact));
    return { rerender: (c: boolean) => view.rerender(ui(c)) };
  }

  it('geniş ekrandan telefona geçince açık panel kapanır; odak üst öğeye döner', async () => {
    const { rerender } = renderSidebar(false);
    const user = userEvent.setup();
    const parent = screen.getByRole('button', { name: /^Satış$/ });
    act(() => parent.focus());
    await user.keyboard('{ArrowRight}');
    const group = screen.getByRole('group', { name: 'Satış' });
    expect(group).toContainElement(document.activeElement as HTMLElement);

    rerender(true);
    expect(parent).toHaveAttribute('aria-expanded', 'false');
    expect(parent).toHaveFocus();
  });

  it('telefonda açık panel yön değişiminde açık kalır', async () => {
    const { rerender } = renderSidebar(true);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /^Satış$/ }));
    rerender(true);
    expect(screen.getByRole('button', { name: /^Satış$/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });
});
