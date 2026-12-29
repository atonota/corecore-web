import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { LanguageProvider } from '@/app/locale';

import { FocusDimProvider } from '../focus-dim';
import { routeNav } from '../nav';
import { PRODUCT_IDS, type ShellProduct } from '../products';
import { Sidebar } from './Sidebar';

const all: ShellProduct[] = PRODUCT_IDS.map((id) => ({ id, path: `/${id}` }));

function setup(products: ShellProduct[], language: 'tr' | 'en' = 'tr') {
  const onNavigate = vi.fn();
  // Like the live panel, the router runs under `/panel`.
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: (
          <Sidebar
            variant="solid"
            onVariantChange={vi.fn()}
            nav={routeNav}
            agents={[]}
            products={products}
            onNavigate={onNavigate}
            compact
            grouped
          />
        ),
      },
    ],
    { basename: '/panel', initialEntries: ['/panel/'] },
  );
  render(
    <LanguageProvider initialLanguage={language}>
      <FocusDimProvider>
        <RouterProvider router={router} />
      </FocusDimProvider>
    </LanguageProvider>,
  );
  return { router, onNavigate };
}

describe('Sidebar products', () => {
  it.each([
    [
      'tr',
      'Ofis araçları',
      [
        'Posta',
        'Takvim',
        'Dosyalar',
        'Belgeler',
        'Tablolar',
        'Sunumlar',
        'Çizimler',
        'Görüntülü görüşme',
      ],
    ],
    [
      'en',
      'Office tools',
      ['Mail', 'Calendar', 'Drive', 'Writer', 'Sheets', 'Slides', 'Draw', 'Meet'],
    ],
  ] as const)('names the group and the products in %s', (language, title, names) => {
    setup(all, language);
    const list = screen.getByRole('list', { name: title });
    const links = within(list).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(names);
    expect(document.body).not.toHaveTextContent(/frappe|suite/i);
  });

  it('puts the group between the review and the administration groups', () => {
    setup(all);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Bakmak ve onaylamak',
      'Ofis araçları',
      'Yönetim',
    ]);
  });

  it('draws no group without a product', () => {
    setup([]);
    expect(screen.queryByText('Ofis araçları')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bekleyenler' })).toBeInTheDocument();
  });

  it('leaves the click to the browser: no panel prefix and no router navigation', async () => {
    const { router, onNavigate } = setup(all);
    const link = screen.getByRole('link', { name: 'Posta' });
    expect(link).toHaveAttribute('href', '/mail');
    expect(link).not.toHaveAttribute('aria-current');
    let prevented: boolean | undefined;
    const spy = (event: MouseEvent) => {
      prevented = event.defaultPrevented;
      // jsdom cannot load a page.
      event.preventDefault();
    };
    window.addEventListener('click', spy);
    await userEvent.setup().click(link);
    window.removeEventListener('click', spy);
    expect(prevented).toBe(false);
    expect(router.state.location.pathname).toBe('/panel/');
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });
});
