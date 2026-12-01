import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { forwardRef } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppShell } from '../layout/AppShell';

/**
 * ProPR bulgusu 2 (AJA-2947): telefonda panel parçası gecikirse uygulama kilitlenmez.
 * Panel modülü burada sahtedir. Modül `gate.open()` çağrılana kadar inmez.
 * Bu, yavaş ağda parça dosyasının geç inmesiyle aynı sonucu doğurur.
 */
const gate = vi.hoisted(() => {
  let open: () => void = () => undefined;
  const wait = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { wait, open: () => open() };
});

vi.mock('./HelpPanel', async () => {
  await gate.wait;
  return {
    HelpPanel: forwardRef<HTMLElement, { open: boolean }>(function HelpPanelStub({ open }, ref) {
      return (
        <aside ref={ref} id="shell-help" role="dialog" aria-label="Yardım" hidden={!open}>
          <button type="button" data-help-close="">
            Yardımı kapat
          </button>
        </aside>
      );
    }),
  };
});

const original = window.matchMedia;

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );
  // Telefon yerleşimi: panel tam ekran modal çekmecedir.
  window.matchMedia = (query: string) =>
    ({
      matches: query.includes('max-'),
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
});

const tab = () => screen.getByRole('button', { name: 'Yardım' });
const main = () => document.getElementById('main') as HTMLElement;
const holder = () => document.getElementById('shell-help') as HTMLElement;

describe('bulgu 2: panel parçası gecikirse', () => {
  it('kabuk etkileşime açık kalır; kullanıcı kulakçığa dokunarak çıkar', async () => {
    render(
      <MemoryRouter>
        <AppShell>
          <label htmlFor="baslik">Başlık</label>
          <input id="baslik" />
        </AppShell>
      </MemoryRouter>,
    );
    await userEvent.click(tab());
    expect(tab()).toHaveAttribute('aria-expanded', 'true');
    // Parça henüz inmedi. Ekranda panel yoktur. Kabuk kilitlenmez.
    expect(holder()).toHaveAttribute('hidden');
    expect(main()).not.toHaveAttribute('inert');
    expect(tab()).not.toHaveAttribute('inert');
    await userEvent.type(screen.getByLabelText('Başlık'), 'Taslak');
    expect(screen.getByLabelText('Başlık')).toHaveValue('Taslak');
    // Kullanıcı beklemekten vazgeçer ve kulakçığa yeniden dokunur.
    await userEvent.click(tab());
    expect(tab()).toHaveAttribute('aria-expanded', 'false');
    expect(main()).not.toHaveAttribute('inert');

    // Parça iner. Kullanıcı paneli yeniden açar. Çekmece artık modaldır.
    await userEvent.click(tab());
    gate.open();
    await waitFor(() => expect(holder()).not.toHaveAttribute('hidden'));
    await waitFor(() => expect(main()).toHaveAttribute('inert'));
    expect(tab()).toHaveAttribute('inert');
    expect(holder()).toContainElement(document.activeElement as HTMLElement);
    expect(screen.getByLabelText('Başlık')).toHaveValue('Taslak');
  });
});
