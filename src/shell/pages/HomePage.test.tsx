import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it } from 'vitest';
import { LanguageProvider } from '@/app/locale';
import { ShellAccessContext } from '../access';
import HomePage from './HomePage';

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
