import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@ant-design/x', () => import('../testing/antdXMock'));

import { LanguageProvider } from '@/app/locale';
import { ThemeModeProvider } from '@/app/ThemeModeProvider';

import { useShellAccess } from '../access';
import type { AccountKind, ShellViewData } from '../view-data';
import { ViewDataProvider } from '../view-data';
import { AppShell } from './AppShell';

/** `OPERATOR_ACCESS` of `@/modules/registry`, written out so the test does not load the modules. */
const OPERATOR_ACCESS = 'operator:ops_billing';

const original = window.matchMedia;
const measurements = new Set<() => void>();
beforeEach(() => {
  // jsdom has no layout observer. Real strip measurements are covered in Playwright.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private measure: () => void) {}
      observe = () => measurements.add(this.measure);
      unobserve = vi.fn();
      disconnect = () => measurements.delete(this.measure);
    },
  );
});

/**
 * Measured width of the shell element. jsdom has no layout and reports 0.
 * Only the shell gets a width. Other elements keep 0, as in plain jsdom.
 * A width on every element changes other measurements, for example the sidebar's.
 */
function mockShellWidth(width: () => number) {
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
    return this.classList.contains('shell') ? width() : 0;
  });
}

/**
 * `compact` answers the phone query. With `width`, plain `(min-width: N px)` queries are answered
 * from that screen width. Without `width` they answer like `compact`.
 */
function mockCompact(compact: boolean, width?: number, shellWidth = width ?? 0) {
  mockShellWidth(() => shellWidth);
  window.matchMedia = (query: string) => {
    const min = /^\(min-width: (\d+)px\)$/.exec(query);
    return {
      matches: min && width !== undefined ? width >= Number(min[1]) : compact,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    } as MediaQueryList;
  };
}

/** A screen whose size can change while the shell is mounted. Returns the resize function. */
function mockResizable(first: { compact: boolean; width: number }) {
  let screenSize = first;
  mockShellWidth(() => screenSize.width);
  const listeners = new Set<() => void>();
  window.matchMedia = (query: string) => {
    const min = /^\(min-width: (\d+)px\)$/.exec(query);
    return {
      get matches() {
        return min ? screenSize.width >= Number(min[1]) : screenSize.compact;
      },
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
      dispatchEvent: () => false,
    } as unknown as MediaQueryList;
  };
  return (next: { compact: boolean; width: number }) => {
    screenSize = next;
    measurements.forEach((measure) => measure());
    listeners.forEach((listener) => listener());
  };
}

afterEach(() => {
  window.matchMedia = original;
  measurements.clear();
  localStorage.clear();
  vi.unstubAllGlobals();
});

function renderShell(viewData: ShellViewData | null = null, language: 'tr' | 'en' = 'tr') {
  render(
    <LanguageProvider initialLanguage={language}>
      <MemoryRouter>
        <ViewDataProvider value={viewData}>
          <AppShell>
            <p>İçerik</p>
          </AppShell>
        </ViewDataProvider>
      </MemoryRouter>
    </LanguageProvider>,
  );
}

describe('AppShell', () => {
  it('keeps the operator page and strip while the role is checked again', async () => {
    mockCompact(false);
    let answer: (allowed: boolean) => void = () => undefined;
    const loadOperatorAccess = vi
      .fn(() => new Promise<boolean>((resolve) => (answer = resolve)))
      .mockResolvedValueOnce(true);
    function PageGate() {
      const access = useShellAccess();
      const open = access?.readable.has(OPERATOR_ACCESS);
      return <button onClick={access?.refresh}>{`${access?.ready} ${open}`}</button>;
    }
    render(
      <MemoryRouter initialEntries={['/operator']}>
        <ViewDataProvider
          value={{ navigation: { loadSidebars: async () => [], loadOperatorAccess } }}
        >
          <AppShell>
            <PageGate />
          </AppShell>
        </ViewDataProvider>
      </MemoryRouter>,
    );
    // AI contract: a pending recheck keeps the known answer; only a real role loss closes the page.
    await userEvent.click(await screen.findByRole('button', { name: 'true true' }));
    expect(loadOperatorAccess).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: 'true true' })).toBeVisible();
    expect(screen.getByRole('note', { name: 'Operator mode' })).toBeVisible();
    act(() => answer(false));
    expect(await screen.findByRole('button', { name: 'true false' })).toBeVisible();
    expect(screen.queryByRole('note', { name: 'Operator mode' })).not.toBeInTheDocument();
  });

  it('reports a failed operator check apart from a refusal and checks again', async () => {
    mockCompact(false);
    const loadOperatorAccess = vi
      .fn(async () => true)
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));
    function PageGate() {
      const access = useShellAccess();
      const open = access?.readable.has(OPERATOR_ACCESS);
      return <button onClick={access?.retry}>{`${access?.operatorFailed} ${open}`}</button>;
    }
    render(
      <MemoryRouter initialEntries={['/operator']}>
        <ViewDataProvider
          value={{ navigation: { loadSidebars: async () => [], loadOperatorAccess } }}
        >
          <AppShell>
            <PageGate />
          </AppShell>
        </ViewDataProvider>
      </MemoryRouter>,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'true false' }));
    expect(await screen.findByRole('button', { name: 'false true' })).toBeVisible();
    expect(loadOperatorAccess).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['/administration/customization', true],
    ['/operator', false],
    ['/Operator', false],
    ['/%6fperator', false],
  ] as const)('only operator routes wait for the operator role at %s', async (path, ready) => {
    mockCompact(false);
    const loadOperatorAccess = vi.fn(() => new Promise<boolean>(() => undefined));
    const navigation = {
      loadSidebars: async () => [],
      loadReadable: async () => new Set(['Custom Field']),
      loadOperatorAccess,
    };
    // AI contract: tenant access resolves independently while the operator gate stays closed.
    function PageGate() {
      const access = useShellAccess();
      return access?.readable.has('Custom Field') ? <output>{String(access.ready)}</output> : null;
    }
    render(
      <LanguageProvider initialLanguage="en">
        <MemoryRouter initialEntries={[path]}>
          <ViewDataProvider value={{ navigation }}>
            <AppShell>
              <PageGate />
            </AppShell>
          </ViewDataProvider>
        </MemoryRouter>
      </LanguageProvider>,
    );
    expect(await screen.findByText(String(ready))).toBeInTheDocument();
    expect(loadOperatorAccess).toHaveBeenCalled();
  });

  it.each([
    ['example', undefined, 'Deneme'],
    ['example', false, 'Deneme'],
    ['live', false, 'Canlı'],
    ['live', true, 'Deneme'],
    ['live', undefined, 'Doğrulanıyor'],
  ] as const)('data mode %s with trial site %s is labelled %s', (mode, testSite, label) => {
    mockCompact(false);
    renderShell({ modules: { tenant: 'example.test', user: 'example', mode }, testSite });
    expect(screen.getByRole('banner', { name: 'Kimlik şeridi' })).toHaveTextContent(
      `Ortam${label}Kip`,
    );
  });
  it.each([true, false])('shows tenant, environment and command mode (compact: %s)', (compact) => {
    mockCompact(compact);
    renderShell({
      workspaces: { current: 'example', items: [{ id: 'example', name: 'Örnek Şirket' }] },
    });
    const identity = screen.getByRole('banner', { name: 'Kimlik şeridi' });
    expect(identity).toHaveTextContent('KiracıÖrnek Şirket');
    expect(identity).toHaveTextContent('OrtamDoğrulanıyor');
    expect(identity).toHaveTextContent('KipMenü');
  });

  it('updates the identity mode from the actual command selection', async () => {
    // The command field lives in the phone menu (mock-up AJA-880, AJA-4347).
    mockCompact(true);
    renderShell({ search: { search: async () => [] } });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Menüyü aç' }));
    await user.click(screen.getByText('Soru', { selector: '.ant-segmented-item-label' }));
    expect(screen.getByRole('banner', { name: 'Kimlik şeridi' })).toHaveTextContent('KipSoru');
  });

  it('renders only nonempty task headings and keeps permitted links keyboard reachable', async () => {
    mockCompact(false);
    renderShell({
      navigation: {
        loadSidebars: vi.fn().mockResolvedValue([]),
        loadReadable: vi.fn().mockResolvedValue(new Set(['PLT Tenant Settings'])),
      },
    });
    const navigation = screen.getByRole('navigation', { name: 'Ana gezinme' });
    expect(
      await within(navigation).findByRole('link', { name: 'Genel ayarlar' }),
    ).toBeInTheDocument();
    expect(
      within(navigation).getByRole('heading', { name: 'Bakmak ve onaylamak' }),
    ).toBeInTheDocument();
    expect(within(navigation).getByRole('heading', { name: 'Yönetim' })).toBeInTheDocument();
    const user = userEvent.setup();
    const menuLinks = within(navigation).getAllByRole('link');
    act(() => menuLinks[0]?.focus());
    for (const link of menuLinks.slice(1)) {
      await user.tab();
      expect(link).toHaveFocus();
    }
    for (const link of menuLinks.slice(0, -1).reverse()) {
      await user.tab({ shift: true });
      expect(link).toHaveFocus();
    }
  });

  it('writes the menu in the language of the account (AJA-3611)', async () => {
    mockCompact(false);
    renderShell(
      {
        navigation: {
          loadSidebars: vi.fn().mockResolvedValue([]),
          loadReadable: vi.fn().mockResolvedValue(new Set(['PLT Tenant Settings'])),
          loadAccountKind: vi.fn().mockResolvedValue('tenant'),
        },
      },
      'en',
    );
    const navigation = screen.getAllByRole('navigation')[0]!;
    expect(
      await within(navigation).findByRole('link', { name: 'General settings' }),
    ).toBeInTheDocument();
    expect(
      within(navigation).getByRole('heading', { name: 'Review and approve' }),
    ).toBeInTheDocument();
    expect(within(navigation).getByRole('heading', { name: 'Administration' })).toBeInTheDocument();
    expect(within(navigation).getByRole('link', { name: 'Pending' })).toBeInTheDocument();
    expect(within(navigation).getByRole('link', { name: 'General settings' })).toBeInTheDocument();
    for (const turkish of ['Bekleyenler', 'Yönetim', 'İnsan kaynakları', 'Genel ayarlar'])
      expect(within(navigation).queryByText(turkish)).not.toBeInTheDocument();
  });

  it('omits the people heading when every people page is denied', () => {
    mockCompact(false);
    renderShell();
    expect(screen.queryByRole('heading', { name: 'İnsan kaynakları' })).not.toBeInTheDocument();
  });
  it('menüde örnek grup, uydurma sayı ve örnek ajan yoktur (Ö2)', () => {
    mockCompact(false);
    renderShell();
    expect(screen.getByRole('link', { name: 'Bekleyenler' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Satış' })).not.toBeInTheDocument();
    expect(screen.queryByText('12')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'AI ajanları' })).not.toBeInTheDocument();
  });

  it('sunucunun sidebar verisinden liste grubu çizer (Ö2)', async () => {
    mockCompact(false);
    const loadSidebars = vi.fn().mockResolvedValue([
      {
        id: 'Satış',
        label: 'Satış',
        module: 'selling',
        links: [{ label: 'Teklifler', doctype: 'Quotation' }],
      },
    ]);
    renderShell({ navigation: { loadSidebars } });
    expect(await screen.findByRole('link', { name: 'Teklifler' })).toBeInTheDocument();
    expect(loadSidebars).toHaveBeenCalledWith(expect.any(AbortSignal), expect.any(Function));
  });

  it('hides workspace products in operator mode', async () => {
    mockCompact(false);
    const navigation = {
      loadSidebars: async () => [],
      loadProducts: async () => [{ id: 'mail' as const, path: '/mail' }],
      loadOperatorAccess: async () => true,
    };
    render(
      <LanguageProvider initialLanguage="tr">
        <MemoryRouter initialEntries={['/operator']}>
          <ViewDataProvider value={{ navigation }}>
            <AppShell>
              <p>İçerik</p>
            </AppShell>
          </ViewDataProvider>
        </MemoryRouter>
      </LanguageProvider>,
    );
    expect(await screen.findByRole('note', { name: 'Operatör kipi' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Posta' })).not.toBeInTheDocument();
  });

  it.each([true, false])('shows the products of the server (compact: %s)', async (compact) => {
    mockCompact(compact);
    const loadProducts = vi.fn().mockResolvedValue([{ id: 'mail', path: '/mail' }]);
    renderShell({ navigation: { loadSidebars: async () => [], loadProducts } });
    if (compact) await userEvent.setup().click(screen.getByRole('button', { name: 'Menüyü aç' }));
    expect(await screen.findByRole('link', { name: 'Posta' })).toHaveAttribute('href', '/mail');
    expect(loadProducts).toHaveBeenCalledWith(expect.any(AbortSignal));
  });

  it.each([
    ['an empty list', () => Promise.resolve([])],
    ['no answer', () => new Promise<never>(() => undefined)],
  ])('keeps the panel working without the product group on %s', async (_name, loadProducts) => {
    mockCompact(false);
    const loadReadable = async () => new Set(['PLT Tenant Settings']);
    renderShell({ navigation: { loadSidebars: async () => [], loadReadable, loadProducts } });
    expect(await screen.findByRole('link', { name: 'Genel ayarlar' })).toBeInTheDocument();
    expect(screen.getByText('İçerik')).toBeInTheDocument();
    expect(screen.queryByText('Ofis araçları')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  const headings = () =>
    within(screen.getByRole('navigation', { name: 'Ana gezinme' }))
      .getAllByRole('heading', { level: 2 })
      .map((heading) => heading.textContent);
  const settings = async () => new Set(['PLT Tenant Settings']);

  it('says that the first product list failed and offers a retry', async () => {
    mockCompact(false);
    const user = userEvent.setup();
    let answer: (items: { id: 'mail'; path: string }[]) => void = () => undefined;
    const loadProducts = vi
      .fn()
      .mockRejectedValueOnce(new Error('network'))
      .mockRejectedValueOnce(new Error('network'))
      .mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const loadSidebars = vi.fn().mockResolvedValue([]);
    renderShell({ navigation: { loadSidebars, loadReadable: settings, loadProducts } });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Ofis araçları yüklenemedi.');
    expect(await screen.findByRole('link', { name: 'Genel ayarlar' })).toBeInTheDocument();
    // The second failure keeps the message and the button.
    const retry = within(alert).getByRole('button', { name: 'Yeniden dene' });
    await user.click(retry);
    await waitFor(() => expect(loadProducts).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(alert).toHaveTextContent('Ofis araçları yüklenemedi.'));
    await user.click(retry);
    expect(alert).toHaveTextContent('Ofis araçları yükleniyor.');
    expect(retry).toHaveFocus();
    act(() => answer([{ id: 'mail', path: '/mail' }]));
    expect(await screen.findByRole('link', { name: 'Posta' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    // The button is gone. Focus goes to the page, not to the start of the document.
    expect(screen.getByRole('main')).toHaveFocus();
    // Only the product list is asked for again. The group that comes late goes to the end.
    expect(loadSidebars).toHaveBeenCalledTimes(1);
    expect(headings()).toEqual(['Bakmak ve onaylamak', 'Yönetim', 'Ofis araçları']);
  });

  it('keeps the old group without a message when a later request fails', async () => {
    mockCompact(false);
    const loadProducts = vi
      .fn()
      .mockResolvedValueOnce([{ id: 'mail', path: '/mail' }])
      .mockRejectedValue(new Error('network'));
    renderShell({ navigation: { loadSidebars: async () => [], loadProducts } });
    await screen.findByRole('link', { name: 'Posta' });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(loadProducts).toHaveBeenCalledTimes(2));
    expect(screen.getByRole('link', { name: 'Posta' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('puts the products before the administration group when they come in time', async () => {
    mockCompact(false);
    const loadProducts = async () => [{ id: 'mail' as const, path: '/mail' }];
    renderShell({
      navigation: { loadSidebars: async () => [], loadReadable: settings, loadProducts },
    });
    await screen.findByRole('link', { name: 'Genel ayarlar' });
    expect(headings()).toEqual(['Bakmak ve onaylamak', 'Ofis araçları', 'Yönetim']);
  });

  // G-94: After an app is activated or the role changes, the menu is fetched again.
  // The user comes back to the tab (for example from the app store). The menu follows the new server data.
  it('sekmeye dönünce menü yeniden çekilir; kurulu uygulama ve rol değişince menü değişir (G-94)', async () => {
    mockCompact(false);
    const sales = {
      id: 'Satış',
      label: 'Satış',
      module: 'selling',
      links: [{ label: 'Teklifler', doctype: 'Quotation' }],
    };
    const hr = {
      id: 'İK',
      label: 'İnsan kaynakları',
      module: 'hr',
      links: [{ label: 'Çalışanlar', doctype: 'Employee' }],
    };
    // First the role sees Sales. Then the HR app is installed and the role loses Sales.
    const loadSidebars = vi.fn().mockResolvedValueOnce([sales]).mockResolvedValue([hr]);
    const loadReadable = vi
      .fn()
      .mockResolvedValueOnce(new Set<string>())
      .mockResolvedValue(new Set(['PLT Tenant Settings']));
    renderShell({ navigation: { loadSidebars, loadReadable } });
    expect(await screen.findByRole('link', { name: 'Teklifler' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Genel ayarlar' })).not.toBeInTheDocument();

    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    visibility.mockReturnValue('hidden');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(loadSidebars).toHaveBeenCalledTimes(1);

    visibility.mockReturnValue('visible');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(await screen.findByRole('link', { name: 'Çalışanlar' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Teklifler' })).not.toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Genel ayarlar' })).toBeInTheDocument();
    expect(loadSidebars).toHaveBeenCalledTimes(2);
    expect(loadReadable).toHaveBeenCalledTimes(2);
  });

  // G-94: The user comes back to the tab while the network is down (for example after the laptop wakes up).
  // The failed refetch must not empty the menu or the permission set. The next return fetches again.
  it('sekmeye dönüşte istek düşerse eski menü ve eski izinler kalır; ağ gelince menü yenilenir (G-94)', async () => {
    mockCompact(false);
    const sales = {
      id: 'Satış',
      label: 'Satış',
      module: 'selling',
      links: [{ label: 'Teklifler', doctype: 'Quotation' }],
    };
    const hr = {
      id: 'İK',
      label: 'İnsan kaynakları',
      module: 'hr',
      links: [{ label: 'Çalışanlar', doctype: 'Employee' }],
    };
    const offline = new Error('ağ');
    const loadSidebars = vi
      .fn()
      .mockResolvedValueOnce([sales])
      .mockRejectedValueOnce(offline)
      .mockResolvedValue([hr]);
    const loadReadable = vi
      .fn()
      .mockResolvedValueOnce(new Set(['PLT Tenant Settings']))
      .mockRejectedValueOnce(offline)
      .mockResolvedValue(new Set<string>());
    const loadAccountKind = vi
      .fn()
      .mockResolvedValueOnce('tenant')
      .mockRejectedValueOnce(offline)
      .mockResolvedValue('tenant');
    renderShell({ navigation: { loadSidebars, loadReadable, loadAccountKind } });
    expect(await screen.findByRole('link', { name: 'Teklifler' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Genel ayarlar' })).toBeInTheDocument();

    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    visibility.mockReturnValue('visible');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await waitFor(() => expect(loadAccountKind).toHaveBeenCalledTimes(2));
    await act(async () => Promise.resolve());
    expect(screen.getByRole('link', { name: 'Teklifler' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Genel ayarlar' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(await screen.findByRole('link', { name: 'Çalışanlar' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Teklifler' })).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: 'Genel ayarlar' })).not.toBeInTheDocument(),
    );
    expect(loadSidebars).toHaveBeenCalledTimes(3);
  });

  it('menü yalnız sunucunun okumaya izin verdiği sayfaları gösterir (G-94)', async () => {
    mockCompact(false);
    const loadReadable = vi.fn().mockResolvedValue(new Set(['PLT Tenant Settings']));
    renderShell({ navigation: { loadSidebars: vi.fn().mockResolvedValue([]), loadReadable } });
    expect(await screen.findByRole('link', { name: 'Genel ayarlar' })).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Yapay zekâ sağlayıcıları' }),
    ).not.toBeInTheDocument();
    expect(loadReadable).toHaveBeenCalledWith(
      expect.arrayContaining(['PLT Tenant Settings', 'PLT AI API']),
      expect.any(AbortSignal),
    );
  });

  describe('bayi hesabı (AJA-945, G-169, G-170)', () => {
    const TENANT_READABLE = new Set([
      'PLT Tenant Settings',
      'PLT AI API',
      'PLT AI Account',
      'PLT AI Provider',
    ]);
    const navigationWith = (loadAccountKind: (signal: AbortSignal) => Promise<AccountKind>) => ({
      navigation: {
        loadSidebars: vi.fn().mockResolvedValue([]),
        loadReadable: vi.fn().mockResolvedValue(new Set<string>()),
        loadAccountKind,
      },
    });

    it('bayi hesabı "Müşteriler" grubunu görür, kiracı gruplarını görmez', async () => {
      mockCompact(false);
      renderShell(navigationWith(vi.fn().mockResolvedValue('reseller')));
      expect(await screen.findByRole('link', { name: 'Müşteriler' })).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Yönetim' })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Yapay zekâ işlemleri' })).not.toBeInTheDocument();
    });

    it('kiracı hesabının menüsü değişmez', async () => {
      mockCompact(false);
      const loadReadable = vi.fn().mockResolvedValue(TENANT_READABLE);
      renderShell({
        navigation: {
          loadSidebars: vi.fn().mockResolvedValue([]),
          loadReadable,
          loadAccountKind: vi.fn().mockResolvedValue('tenant'),
        },
      });
      expect(await screen.findByRole('link', { name: 'Genel ayarlar' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Yönetim' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Yapay zekâ işlemleri' })).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Müşteriler' })).not.toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('hesap türü anlaşılamazsa bayi sayılmaz ve hata görünür', async () => {
      mockCompact(false);
      renderShell(navigationWith(vi.fn().mockRejectedValue(new Error('500'))));
      expect(await screen.findByRole('alert')).toHaveTextContent('Hesap türü denetlenemedi');
      expect(screen.queryByRole('link', { name: 'Müşteriler' })).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Yönetim' })).toBeInTheDocument();
    });
  });

  it('yetki bilgisi gelmezse yetki isteyen sayfa menüde görünmez (G-94)', async () => {
    mockCompact(false);
    const loadReadable = vi.fn().mockRejectedValue(new Error('ağ'));
    renderShell({ navigation: { loadSidebars: vi.fn().mockResolvedValue([]), loadReadable } });
    await act(async () => Promise.resolve());
    expect(screen.getByRole('link', { name: 'Hesap' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Genel ayarlar' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Yapay zekâ sağlayıcıları' }),
    ).not.toBeInTheDocument();
  });

  it('veri bağlantısı yoksa yetki isteyen sayfa menüde görünmez (G-94)', () => {
    mockCompact(false);
    renderShell();
    expect(screen.getByRole('link', { name: 'Hesap' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Genel ayarlar' })).not.toBeInTheDocument();
  });

  it('geniş ekranda sidebar görünür, menü düğmesi yoktur', () => {
    mockCompact(false);
    renderShell();
    expect(screen.getByRole('navigation', { name: 'Ana gezinme' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Menüyü aç' })).not.toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveTextContent('İçerik');
  });

  it('telefonda sidebar çekmecedir; açılır ve Escape ile kapanır', async () => {
    mockCompact(true);
    renderShell();
    const user = userEvent.setup();
    const menu = screen.getByRole('button', { name: 'Menüyü aç' });
    const drawer = screen.getByRole('dialog', { hidden: true, name: 'Menü' });
    expect(drawer).toHaveAttribute('data-open', 'false');

    await user.click(menu);
    expect(drawer).toHaveAttribute('data-open', 'true');
    expect(drawer).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByRole('main')).toHaveAttribute('inert');

    await user.keyboard('{Escape}');
    expect(drawer).toHaveAttribute('data-open', 'false');
    expect(menu).toHaveFocus();
  });

  it('telefonda sayfa bağlantısına dokununca çekmece kapanır', async () => {
    mockCompact(true);
    renderShell();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Menüyü aç' }));
    const drawer = screen.getByRole('dialog', { name: 'Menü' });
    await user.click(within(drawer).getByRole('link', { name: 'Bekleyenler' }));
    expect(screen.getByRole('dialog', { hidden: true, name: 'Menü' })).toHaveAttribute(
      'data-open',
      'false',
    );
  });

  it('yardımcı panel geniş ekranda sağ sütundur; tıklamayla açılır, Escape kapatır', async () => {
    mockCompact(false, 1440);
    renderShell();
    const user = userEvent.setup();
    const trigger = screen.getByRole('button', { name: 'Asistan' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('complementary', { name: 'Asistan' })).not.toBeInTheDocument();

    await user.click(trigger);
    const panel = screen.getByRole('complementary', { name: 'Asistan' });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('main')).not.toHaveAttribute('inert');
    expect(within(panel).getByRole('button', { name: 'Asistanı kapat' })).toHaveFocus();
    expect(document.body).not.toHaveAttribute('data-focus-dim');

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('complementary', { name: 'Asistan' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  // AJA-4341: at 768 px the sidebar and the panel left only 48 px for the page.
  it('yardımcı panel tablette sayfanın üstüne açılır, sayfa daralmaz; kapanınca odak döner', async () => {
    mockCompact(false, 768);
    renderShell();
    const user = userEvent.setup();
    const trigger = screen.getByRole('button', { name: 'Asistan' });
    await user.click(trigger);
    const panel = screen.getByRole('dialog', { name: 'Asistan' });
    expect(panel).toHaveAttribute('aria-modal', 'true');
    expect(panel).toHaveAttribute('data-mode', 'overlay');
    expect(document.querySelector('.shell')).toHaveAttribute('data-assist-mode', 'overlay');
    expect(screen.getByRole('main')).toHaveAttribute('inert');
    expect(document.getElementById('shell-drawer')).toHaveAttribute('inert');
    expect(within(panel).getByRole('button', { name: 'Asistanı kapat' })).toHaveFocus();
    expect(document.body).not.toHaveAttribute('data-focus-dim');

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Asistan' })).not.toBeInTheDocument();
    expect(screen.getByRole('main')).not.toHaveAttribute('inert');
    expect(document.getElementById('shell-drawer')).not.toHaveAttribute('inert');
    expect(trigger).toHaveFocus();
  });

  // AJA-5235: on a tablet the panel also slides out when it closes. Semantics change at once.
  it('tablette panel kapanırken kayarak çıkar; hemen etkileşim dışı kalır ve odak döner', async () => {
    mockCompact(false, 768);
    renderShell();
    const user = userEvent.setup();
    const trigger = screen.getByRole('button', { name: 'Asistan' });
    await user.click(trigger);
    const panel = screen.getByRole('dialog', { name: 'Asistan' });

    await user.keyboard('{Escape}');
    // The closing panel is still drawn, but it is already out of the accessibility tree and takes no input.
    expect(panel).toBeInTheDocument();
    expect(panel).not.toHaveAttribute('hidden');
    expect(panel).toHaveAttribute('data-open', 'false');
    expect(panel).toHaveAttribute('inert');
    expect(panel).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('dialog', { name: 'Asistan' })).not.toBeInTheDocument();
    expect(screen.getByRole('main')).not.toHaveAttribute('inert');
    expect(trigger).toHaveFocus();
    // The panel is hidden when the closing motion ends.
    await waitFor(() => expect(panel).toHaveAttribute('hidden'), { timeout: 2000 });
    expect(panel).not.toHaveAttribute('inert');
  });

  it('hareketi azalt açıkken tablet paneli hemen gizlenir', async () => {
    mockCompact(false, 768);
    const answer = window.matchMedia;
    window.matchMedia = (query: string) => {
      const list = answer(query);
      return query.includes('prefers-reduced-motion') ? { ...list, matches: true } : list;
    };
    renderShell();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Asistan' }));
    const panel = screen.getByRole('dialog', { name: 'Asistan' });
    await user.keyboard('{Escape}');
    expect(panel).toHaveAttribute('hidden');
    expect(panel).not.toHaveAttribute('inert');
  });

  it.each([
    [1304, 'overlay'],
    [1318, 'overlay'],
    [1319, 'dock'],
  ] as const)('%i px ekranda 15 px kaydırma çubuğuyla panel %s olur', (width, mode) => {
    mockCompact(false, width, width - 15);
    renderShell();
    expect(document.querySelector('.shell')).toHaveAttribute('data-assist-mode', mode);
  });

  // AJA-4568: the docked panel becomes a dialog on a narrower screen. Focus must not stay on the inert page.
  it.each([
    ['tablet', { compact: false, width: 1024 }],
    ['telefon', { compact: true, width: 390 }],
  ])(
    'sabit panel %s genişliğinde iletişim kutusuna dönünce dışarıdaki odak panele taşınır',
    async (_name, narrow) => {
      const resize = mockResizable({ compact: false, width: 1440 });
      renderShell();
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Asistan' }));
      const outside = screen.getByRole('link', { name: 'Bekleyenler' });
      act(() => outside.focus());
      expect(outside).toHaveFocus();

      act(() => resize(narrow));
      const dialog = screen.getByRole('dialog', { name: 'Asistan' });
      expect(within(dialog).getByRole('button', { name: 'Asistanı kapat' })).toHaveFocus();
    },
  );

  it('panel iletişim kutusundan sabit sütuna dönünce odak yerinde kalır', async () => {
    const resize = mockResizable({ compact: false, width: 1024 });
    renderShell();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Asistan' }));

    act(() => resize({ compact: false, width: 1440 }));
    const outside = screen.getByRole('link', { name: 'Bekleyenler' });
    act(() => outside.focus());
    expect(screen.getByRole('complementary', { name: 'Asistan' })).toBeInTheDocument();
    expect(outside).toHaveFocus();
  });

  it('yardımcı panel telefonda tam boy iletişim kutusudur; kapanınca odak döner', async () => {
    mockCompact(true);
    renderShell();
    const user = userEvent.setup();
    const trigger = screen.getByRole('button', { name: 'Asistan' });
    await user.click(trigger);
    const sheet = screen.getByRole('dialog', { name: 'Asistan' });
    expect(sheet).toHaveAttribute('aria-modal', 'true');
    expect(sheet).toHaveAttribute('data-open', 'true');
    expect(screen.getByRole('main')).toHaveAttribute('inert');
    expect(document.body).not.toHaveAttribute('data-focus-dim');

    await user.click(within(sheet).getByRole('button', { name: 'Asistanı kapat' }));
    expect(sheet).toHaveAttribute('data-open', 'false');
    expect(trigger).toHaveFocus();
  });

  it('fare üstüne gelince panel açılmaz', async () => {
    mockCompact(false);
    renderShell();
    const trigger = screen.getByRole('button', { name: 'Asistan' });
    await userEvent.setup().hover(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('rail tercihi saklanır', async () => {
    mockCompact(false);
    renderShell();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Dar görünüme geç' }));
    expect(localStorage.getItem('atonota.shell.sidebar')).toBe('rail');
    act(() => undefined);
  });
});

/**
 * MVP audit: no sample data remains in the panel (23 November 2026).
 * Workspace, quick actions and AI credit come only from server data.
 */
describe('AppShell örnek veri yok', () => {
  const sidebars = [
    {
      id: 'Satış',
      label: 'Satış',
      module: 'selling',
      links: [
        { label: 'Teklifler', doctype: 'Quotation' },
        { label: 'Siparişler', doctype: 'Sales Order' },
      ],
    },
  ];

  it('çalışma alanı verisi yoksa örnek şirket görünmez', () => {
    mockCompact(false);
    renderShell({});
    expect(screen.queryByText(/Örnek Şirket/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Çalışma alanı/ })).not.toBeInTheDocument();
  });

  it('tek çalışma alanı açılır liste olmadan sade görünür', () => {
    mockCompact(false);
    renderShell({
      workspaces: { items: [{ id: 'site', name: 'site.example.test' }], current: 'site' },
    });
    expect(document.querySelector('.shell-ws')).toHaveTextContent('site.example.test');
    expect(screen.getByRole('banner', { name: 'Kimlik şeridi' })).toHaveTextContent(
      'site.example.test',
    );
    expect(screen.queryByRole('button', { name: /site\.example\.test/ })).not.toBeInTheDocument();
    expect(document.querySelector('[aria-haspopup="menu"]')).toBeNull();
  });

  it('birden çok çalışma alanı varsa seçici açılır liste olur', async () => {
    mockCompact(false);
    renderShell({
      workspaces: {
        items: [
          { id: 'a', name: 'birinci.example.test' },
          { id: 'b', name: 'ikinci.example.test' },
        ],
        current: 'a',
      },
    });
    const button = screen.getByRole('button', { name: /birinci\.example\.test/ });
    await userEvent.setup().click(button);
    expect(
      await screen.findByRole('menuitem', { name: /ikinci\.example\.test/ }),
    ).toBeInTheDocument();
  });

  it('sunucu menüsü yoksa hızlı eylem görünmez, örnek öneri görünmez', () => {
    mockCompact(false);
    renderShell({});
    expect(screen.queryByRole('group', { name: 'Hızlı eylemler' })).not.toBeInTheDocument();
    expect(screen.queryByText('Günün özeti')).not.toBeInTheDocument();
  });

  it('hızlı eylemler sunucunun izin süzgecinden geçmiş sayfalarından gelir', async () => {
    // Quick actions sit below the command field of the phone menu (AJA-4347).
    mockCompact(true);
    renderShell({ navigation: { loadSidebars: vi.fn().mockResolvedValue(sidebars) } });
    const group = await screen.findByRole('group', { name: 'Hızlı eylemler', hidden: true });
    const chips = Array.from(group.querySelectorAll('button')).map((b) => b.textContent);
    expect(chips).toEqual(['Teklifler', 'Siparişler']);
  });

  it('kredi ucu yoksa sayaç görünmez', () => {
    mockCompact(false);
    renderShell({});
    expect(screen.queryByText('AI kredisi')).not.toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /Kredinin/ })).not.toBeInTheDocument();
  });

  it('kredi ucu boş yanıt verirse sayaç görünmez', async () => {
    mockCompact(false);
    const load = vi.fn().mockResolvedValue(null);
    renderShell({ credit: { load } });
    await act(async () => Promise.resolve());
    expect(load).toHaveBeenCalledWith(expect.any(AbortSignal));
    expect(screen.queryByText('AI kredisi')).not.toBeInTheDocument();
  });

  it('kredi ucundan gelen sayıyı gösterir', async () => {
    mockCompact(false);
    renderShell({ credit: { load: vi.fn().mockResolvedValue({ used: 250, total: 1000 }) } });
    expect(await screen.findByText('AI kredisi')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Kredinin yüzde 25 kısmı kullanıldı' })).toBeVisible();
  });
});

function renderDraft(viewData: ShellViewData | null, path = '/asistan', page = <p>İçerik</p>) {
  render(
    <ThemeModeProvider initialChoice="light">
      <LanguageProvider initialLanguage="tr">
        <MemoryRouter initialEntries={[path]}>
          <ViewDataProvider value={viewData}>
            <AppShell>{page}</AppShell>
          </ViewDataProvider>
        </MemoryRouter>
      </LanguageProvider>
    </ThemeModeProvider>,
  );
}

describe('AppShell: home page draft (AJA-4347)', () => {
  beforeEach(() => mockCompact(false));
  afterEach(() => document.documentElement.removeAttribute('data-theme'));

  it('has no command field at the top of the wide sidebar', () => {
    renderDraft(null);
    const aside = screen.getByRole('complementary');
    expect(within(aside).queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('switches between light and dark from the top bar', async () => {
    renderDraft(null);
    const user = userEvent.setup();
    const bar = screen.getByRole('banner', { name: 'Kimlik şeridi' });
    const button = within(bar).getByRole('button', { name: 'Koyu tema' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    await user.click(button);
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    await user.click(button);
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
  });
});
