import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { lazy, Suspense } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LanguageProvider } from '@/app/locale';

import { AppShell } from './AppShell';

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
});

afterEach(() => {
  window.matchMedia = original;
  vi.unstubAllGlobals();
});

function renderShell(compact: boolean, language: 'tr' | 'en' = 'tr', loading = false) {
  window.matchMedia = (query: string) =>
    ({
      matches: compact,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }) as unknown as MediaQueryList;
  const Page = lazy(() => new Promise<never>(() => undefined));
  render(
    <LanguageProvider initialLanguage={language}>
      <MemoryRouter>
        <AppShell>
          {loading ? (
            <Suspense fallback={<p>Yükleniyor</p>}>
              <Page />
            </Suspense>
          ) : (
            <button type="button">İlk kontrol</button>
          )}
        </AppShell>
      </MemoryRouter>
    </LanguageProvider>,
  );
}

describe('içeriğe geç bağlantısı', () => {
  it.each([true, false])(
    'ilk Tab durağıdır ve odağı içeriğe taşır (telefon: %s)',
    async (phone) => {
      const user = userEvent.setup();
      renderShell(phone);
      const main = screen.getByRole('main');
      await user.tab();
      expect(screen.getByRole('link', { name: 'İçeriğe geç' })).toHaveFocus();
      await user.keyboard('{Enter}');
      expect(main).toHaveFocus();
      expect(window.location.hash).toBe('');
      await user.tab();
      expect(screen.getByRole('button', { name: 'İlk kontrol' })).toHaveFocus();
      // A click on the page text must not focus the content later.
      expect(main).not.toHaveAttribute('tabindex');
    },
  );

  it('İngilizce adı "Skip to content" olur', () => {
    renderShell(false, 'en');
    expect(screen.getByRole('link', { name: 'Skip to content' })).toBeInTheDocument();
  });

  it('sayfa yüklenirken de hedef vardır', async () => {
    const user = userEvent.setup();
    renderShell(false, 'tr', true);
    expect(screen.getByText('Yükleniyor')).toBeInTheDocument();
    await user.tab();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('pencere odağı kaybedince içerik odak hedefi kalır', async () => {
    const user = userEvent.setup();
    renderShell(false);
    await user.tab();
    await user.keyboard('{Enter}');
    const main = screen.getByRole('main');
    // The browser sends blur but keeps the active element when the user leaves the window.
    fireEvent.blur(main);
    expect(main).toHaveFocus();
    expect(main).toHaveAttribute('tabindex', '-1');
  });

  it('yeni sekmede açma tuşlarını tarayıcıya bırakır', () => {
    renderShell(false);
    const link = screen.getByRole('link', { name: 'İçeriğe geç' });
    expect(fireEvent.click(link, { ctrlKey: true })).toBe(true);
    expect(screen.getByRole('main')).not.toHaveFocus();
  });
});
