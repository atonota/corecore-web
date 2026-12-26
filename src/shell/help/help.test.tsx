import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppShell } from '../layout/AppShell';
import { HelpMarker, SELF_HELP_KEY } from './index';
import { renderInTurkish as render } from '@/shell/testing/renderInTurkish';

const original = window.matchMedia;

beforeEach(() => {
  // jsdom has no ResizeObserver. Bottom bar and identity strip measurements are tested in Playwright.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );
});

/** `wide` enables the wide shell, `dock` the side-by-side layout. */
function mockMedia({ compact, dock }: { compact: boolean; dock: boolean }) {
  window.matchMedia = (query: string) =>
    ({
      matches: query.includes('max-') ? compact : query.includes('min-width') ? dock : false,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }) as MediaQueryList;
}

afterEach(() => {
  window.matchMedia = original;
  localStorage.clear();
  vi.unstubAllGlobals();
});

function renderShell() {
  render(
    <MemoryRouter>
      <AppShell>
        <label htmlFor="baslik">Başlık</label>
        <input id="baslik" />
        <HelpMarker
          target={{ kind: 'field', label: 'Başlık', fieldname: 'title', description: 'Kısa ad.' }}
        />
      </AppShell>
    </MemoryRouter>,
  );
}

const tab = () => screen.getByRole('button', { name: 'Yardım' });

/**
 * The panel lazy-loads on first open. Waits until the panel code arrives and focus moves to the panel.
 * The expected behaviour is the same: once open, focus is inside the panel.
 */
async function panelReady() {
  await waitFor(() =>
    expect(document.getElementById('shell-help')).toContainElement(
      document.activeElement as HTMLElement,
    ),
  );
  return document.getElementById('shell-help') as HTMLElement;
}

describe('yardım kulakçığı (G-137)', () => {
  it('panel açılmadan yalnız boş ve gizli yer tutucu vardır', () => {
    mockMedia({ compact: false, dock: true });
    renderShell();
    const holder = document.getElementById('shell-help');
    expect(holder).toHaveAttribute('hidden');
    expect(holder).toBeEmptyDOMElement();
  });

  it('kulakçık aria-expanded taşır; panel bölümleri ve anahtar görünür', async () => {
    mockMedia({ compact: false, dock: true });
    renderShell();
    expect(tab()).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(tab());
    expect(tab()).toHaveAttribute('aria-expanded', 'true');
    const p = within(await panelReady());
    expect(p.getByRole('heading', { name: 'Sayfa yardımı' })).toBeInTheDocument();
    expect(p.getByRole('heading', { name: 'Sık görevler' })).toBeInTheDocument();
    expect(p.getByRole('switch', { name: 'Kendi kendine destek modu' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
  });

  it('Escape paneli kapatır; odak kulakçığa döner', async () => {
    mockMedia({ compact: false, dock: true });
    renderShell();
    await userEvent.click(tab());
    await panelReady();
    await userEvent.keyboard('{Escape}');
    expect(document.getElementById('shell-help')).toHaveAttribute('hidden');
    expect(tab()).toHaveFocus();
  });

  it('mod kapalıyken alan işareti yoktur; açılınca alan adıyla görünür ve saklanır', async () => {
    mockMedia({ compact: false, dock: true });
    renderShell();
    expect(screen.queryByRole('button', { name: 'Başlık alanının yardımı' })).toBeNull();
    await userEvent.click(tab());
    await panelReady();
    await userEvent.click(screen.getByRole('switch', { name: 'Kendi kendine destek modu' }));
    expect(screen.getByRole('button', { name: 'Başlık alanının yardımı' })).toBeInTheDocument();
    expect(localStorage.getItem(SELF_HELP_KEY)).toBe('on');
  });

  it('alan işareti alan yardımını açar; Escape odağı işarete döndürür', async () => {
    localStorage.setItem(SELF_HELP_KEY, 'on');
    mockMedia({ compact: false, dock: true });
    renderShell();
    const mark = screen.getByRole('button', { name: 'Başlık alanının yardımı' });
    await userEvent.click(mark);
    const p = within(await panelReady());
    expect(p.getByRole('heading', { name: 'Başlık' })).toBeInTheDocument();
    expect(p.getByText('Kısa ad.')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(mark).toHaveFocus();
  });

  it('yan yana sığınca panel tamamlayıcı bölgedir, sayfa etkileşime açıktır', async () => {
    mockMedia({ compact: false, dock: true });
    renderShell();
    await userEvent.click(tab());
    const panel = await panelReady();
    expect(panel).not.toHaveAttribute('role', 'dialog');
    expect(panel.tagName).toBe('ASIDE');
    expect(screen.getByRole('main')).not.toHaveAttribute('inert');
  });

  it('yer yetmezse panel modal çekmecedir; sayfa etkileşime kapanır', async () => {
    mockMedia({ compact: true, dock: false });
    renderShell();
    await userEvent.click(tab());
    await panelReady();
    const panel = screen.getByRole('dialog', { name: 'Yardım' });
    expect(panel).toHaveAttribute('aria-modal', 'true');
    expect(panel).toHaveAttribute('data-mode', 'drawer');
    expect(screen.getByRole('main', { hidden: true })).toHaveAttribute('inert');
  });
});
