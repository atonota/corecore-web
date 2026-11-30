import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppShell } from '../layout/AppShell';

/**
 * PR #40 incelemesi, bulgu 2 (AJA-2668): panel parçası inmezse kabuk çökmez.
 * Panel modülü burada sahtedir. `fail` açıkken modül okununca hata verir.
 * Bu, tarayıcıda parça dosyasının inmemesiyle aynı sonucu doğurur: `import()` reddedilir.
 */
const chunk = vi.hoisted(() => ({ fail: true }));

vi.mock('./HelpPanel', () => ({
  get HelpPanel() {
    if (chunk.fail) throw new Error('parça inmedi');
    return function HelpPanelStub({ open }: { open: boolean }) {
      return (
        <aside id="shell-help" hidden={!open}>
          <button type="button" data-help-close="">
            Yardımı kapat
          </button>
        </aside>
      );
    };
  },
}));

const original = window.matchMedia;

beforeEach(() => {
  chunk.fail = true;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );
  // React, yakalanan hatayı konsola da yazar. Test çıktısı temiz kalsın diye susturulur.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  window.matchMedia = (query: string) =>
    ({
      matches: query.includes('max-') ? false : query.includes('min-width'),
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }) as MediaQueryList;
});

afterEach(() => {
  window.matchMedia = original;
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function renderShell() {
  render(
    <MemoryRouter>
      <AppShell>
        <label htmlFor="baslik">Başlık</label>
        <input id="baslik" />
      </AppShell>
    </MemoryRouter>,
  );
}

const tab = () => screen.getByRole('button', { name: 'Yardım' });

describe('bulgu 2: panel parçası inmezse', () => {
  it('kabuk ve yazılan girdi yerinde kalır; kullanıcı hata iletisini görür', async () => {
    renderShell();
    await userEvent.type(screen.getByLabelText('Başlık'), 'Taslak');
    await userEvent.click(tab());
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText(/Yardım yüklenemedi/)).toBeInTheDocument();
    expect(screen.getByLabelText('Başlık')).toHaveValue('Taslak');
    expect(tab()).toHaveAttribute('aria-expanded', 'false');
    expect(tab()).toHaveFocus();
    // Kulakçığın `aria-controls` başvurusu yine var olan öğeyi gösterir.
    expect(document.getElementById('shell-help')).toHaveAttribute('hidden');
  });

  it('kulakçığa yeniden basınca panel yeniden denenir ve açılır', async () => {
    renderShell();
    await userEvent.click(tab());
    await screen.findByRole('alert');
    chunk.fail = false;
    await userEvent.click(tab());
    await waitFor(() =>
      expect(document.getElementById('shell-help')).not.toHaveAttribute('hidden'),
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(tab()).toHaveAttribute('aria-expanded', 'true');
  });
});
