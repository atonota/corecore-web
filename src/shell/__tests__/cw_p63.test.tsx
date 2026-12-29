/**
 * CW-P63: the home page says nothing about pending work unless a trusted source answers.
 * The contract has no pending work endpoint, so the page never claims "no pending work".
 * It lists the sections the user can open under a neutral heading.
 * The page runs inside the real shell, so the permission probe is the product path.
 */
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LanguageProvider } from '@/app/locale';

import { AppShell } from '../layout/AppShell';
import HomePage from '../pages/HomePage';
import type { ShellViewData } from '../view-data';
import { ViewDataProvider } from '../view-data';

const ZERO_CLAIM = /bekleyen işiniz yok|no pending work/i;
const original = window.matchMedia;

beforeEach(() => {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
});

afterEach(() => {
  window.matchMedia = original;
  localStorage.clear();
});

function renderHome(viewData: ShellViewData | null, language: 'tr' | 'en' = 'tr') {
  render(
    <LanguageProvider initialLanguage={language}>
      <MemoryRouter>
        <ViewDataProvider value={viewData}>
          <AppShell>
            <HomePage />
          </AppShell>
        </ViewDataProvider>
      </MemoryRouter>
    </LanguageProvider>,
  );
  return screen.getByRole('main');
}

const sidebars = () => vi.fn().mockResolvedValue([]);

describe('CW-P63 home page', () => {
  it('CW-P63-A without a source it makes no zero-work claim and links open sections', async () => {
    const main = renderHome({
      navigation: {
        loadSidebars: sidebars(),
        loadReadable: vi.fn().mockResolvedValue(new Set(['PLT Tenant Settings'])),
      },
    });
    expect(await within(main).findByRole('link', { name: 'Genel ayarlar' })).toHaveAttribute(
      'href',
      '/settings',
    );
    expect(main).not.toHaveTextContent(ZERO_CLAIM);
    const list = within(main).getByRole('list', { name: 'Açabileceğiniz bölümler' });
    expect(within(list).getByRole('link', { name: 'Genel ayarlar' })).toBeVisible();
    expect(
      within(main).getByRole('heading', { level: 2, name: 'Açabileceğiniz bölümler' }),
    ).toBeVisible();
  });

  it('CW-P63-B while the access check waits it does not claim zero work', async () => {
    const main = renderHome({
      navigation: { loadSidebars: sidebars(), loadReadable: () => new Promise(() => undefined) },
    });
    await act(async () => undefined);
    expect(main).not.toHaveTextContent(ZERO_CLAIM);
    expect(within(main).getByRole('status')).toHaveTextContent(
      'Açabileceğiniz bölümler denetleniyor.',
    );
  });

  it('CW-P63-B after an access error it offers a retry and recovers', async () => {
    const user = userEvent.setup();
    const loadReadable = vi
      .fn()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue(new Set(['PLT Tenant Settings']));
    const main = renderHome({ navigation: { loadSidebars: sidebars(), loadReadable } });
    await vi.waitFor(() => expect(loadReadable).toHaveBeenCalledTimes(1));
    await act(async () => undefined);
    expect(main).not.toHaveTextContent(ZERO_CLAIM);
    const alert = within(main).getByRole('alert');
    expect(alert).toHaveTextContent('Açabileceğiniz bölümler denetlenemedi.');
    await user.click(within(alert).getByRole('button', { name: 'Yeniden dene' }));
    expect(await within(main).findByRole('link', { name: 'Genel ayarlar' })).toBeVisible();
    expect(within(main).queryByRole('alert')).toBeNull();
    expect(loadReadable).toHaveBeenCalledTimes(2);
  });

  it('CW-P63-C an account with readable work sees no false empty state', async () => {
    const main = renderHome(
      {
        navigation: {
          loadSidebars: sidebars(),
          loadReadable: vi.fn().mockResolvedValue(new Set(['PLT Tenant Settings'])),
        },
      },
      'en',
    );
    expect(await within(main).findByRole('link', { name: 'General settings' })).toBeVisible();
    expect(main).not.toHaveTextContent(ZERO_CLAIM);
    expect(
      within(main).getByRole('heading', { level: 2, name: 'Sections you can open' }),
    ).toBeVisible();
  });
});
