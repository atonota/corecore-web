import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/app/locale';
import { type ShellAccess, ShellAccessContext } from '../access';
import * as navigation from '../nav';
import HomePage from './HomePage';

vi.mock('../nav', { spy: true });
afterEach(() => void vi.mocked(navigation.moduleAllowed).mockReset());

it('ana sayfa yalnız yetkili modüllere bağlantı verir', () => {
  render(
    <MemoryRouter>
      <ShellAccessContext.Provider
        value={{ ready: true, readable: new Set(['PLT Tenant Settings']) }}
      >
        <LanguageProvider initialLanguage="tr">
          <HomePage />
        </LanguageProvider>
      </ShellAccessContext.Provider>
    </MemoryRouter>,
  );
  expect(screen.queryByText('Bekleyen işiniz yok.')).toBeNull();
  expect(screen.getByRole('heading', { level: 2, name: 'Açabileceğiniz bölümler' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Genel ayarlar' })).toHaveAttribute('href', '/settings');
  expect(screen.queryByRole('link', { name: 'Marka' })).toBeNull();
});

const renderHome = (access: ShellAccess) =>
  render(
    <MemoryRouter basename="/panel" initialEntries={['/panel/']}>
      <ShellAccessContext.Provider value={access}>
        <LanguageProvider initialLanguage="tr">
          <HomePage />
        </LanguageProvider>
      </ShellAccessContext.Provider>
    </MemoryRouter>,
  );

it('lists the open products after the sections, as links outside the panel', () => {
  renderHome({
    ready: true,
    readable: new Set(['PLT Tenant Settings']),
    products: [
      { id: 'mail', path: '/mail' },
      { id: 'draw', path: '/drive/recent?type=drawing' },
    ],
  });
  const links = screen.getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')]);
  expect(links.slice(-2)).toEqual([
    ['Posta', '/mail'],
    ['Çizimler', '/drive/recent?type=drawing'],
  ]);
  expect(links).toContainEqual(['Genel ayarlar', '/panel/settings']);
  expect(screen.queryByRole('link', { name: 'Takvim' })).toBeNull();
});

it('claims an empty panel only when the product list is known', () => {
  // Some sections are open to everyone. Here the account has none.
  vi.mocked(navigation.moduleAllowed).mockReturnValue(false);
  const none = 'Size henüz açık bir bölüm yok. Erişim için yöneticinize başvurun.';
  const access = { ready: true, readable: new Set<string>() };
  const { unmount } = renderHome({ ...access, products: null });
  expect(screen.queryByText(none)).toBeNull();
  unmount();
  renderHome({ ...access, products: [] });
  expect(screen.getByText(none)).toBeVisible();
});
