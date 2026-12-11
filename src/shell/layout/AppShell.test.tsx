import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@ant-design/x', () => import('../testing/antdXMock'));

import type { HomeSummary } from '@/api';
import { LanguageProvider } from '@/app/locale';
import { ThemeModeProvider } from '@/app/ThemeModeProvider';

import HomePage from '../pages/HomePage';
import { routes } from '../paths';

import type { AccountKind, ShellHomeData, ShellViewData } from '../view-data';
import { ViewDataProvider } from '../view-data';
import { AppShell } from './AppShell';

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
  it.each([
    ['example', 'Deneme'],
    ['live', 'Canlı'],
  ] as const)('labels the supplied %s environment', (mode, label) => {
    mockCompact(false);
    renderShell({ modules: { tenant: 'example.test', user: 'example', mode } });
    expect(screen.getByRole('banner', { name: 'Kimlik şeridi' })).toHaveTextContent(label);
  });
  it.each([true, false])('shows tenant, environment and command mode (compact: %s)', (compact) => {
    mockCompact(compact);
    renderShell({
      workspaces: { current: 'example', items: [{ id: 'example', name: 'Örnek Şirket' }] },
    });
    const identity = screen.getByRole('banner', { name: 'Kimlik şeridi' });
    expect(identity).toHaveTextContent('KiracıÖrnek Şirket');
    expect(identity).toHaveTextContent('OrtamDoğrulanıyor');
    expect(identity).toHaveTextContent('KipSor');
  });

  it('updates the identity mode from the actual command selection', async () => {
    // The command field lives in the phone menu (mock-up AJA-880, AJA-4347).
    mockCompact(true);
    renderShell();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Menüyü aç' }));
    await user.click(screen.getByText('Ara', { selector: '.ant-segmented-item-label' }));
    expect(screen.getByRole('banner', { name: 'Kimlik şeridi' })).toHaveTextContent('KipAra');
  });

  it('renders only nonempty task headings and keeps permitted links keyboard reachable', async () => {
    mockCompact(false);
    renderShell({
      navigation: {
        loadSidebars: vi.fn().mockResolvedValue([]),
        loadReadable: vi.fn().mockResolvedValue(new Set(['Leave Application'])),
      },
    });
    const navigation = screen.getByRole('navigation', { name: 'Ana gezinme' });
    expect(
      await within(navigation).findByRole('heading', { name: 'İnsan kaynakları' }),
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
          loadReadable: vi.fn().mockResolvedValue(new Set(['Leave Application'])),
          loadAccountKind: vi.fn().mockResolvedValue('tenant'),
        },
      },
      'en',
    );
    const navigation = screen.getAllByRole('navigation')[0]!;
    expect(
      await within(navigation).findByRole('heading', { name: 'Human resources' }),
    ).toBeInTheDocument();
    expect(
      within(navigation).getByRole('heading', { name: 'Review and approve' }),
    ).toBeInTheDocument();
    expect(within(navigation).getByRole('heading', { name: 'Administration' })).toBeInTheDocument();
    expect(within(navigation).getByRole('link', { name: 'Pending' })).toBeInTheDocument();
    expect(within(navigation).getByRole('link', { name: 'Leave requests' })).toBeInTheDocument();
    for (const turkish of ['Bekleyenler', 'Yönetim', 'İnsan kaynakları', 'İzin talepleri'])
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
    expect(loadSidebars).toHaveBeenCalledWith(expect.any(AbortSignal));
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
      .mockResolvedValue(new Set(['Leave Application']));
    renderShell({ navigation: { loadSidebars, loadReadable } });
    expect(await screen.findByRole('link', { name: 'Teklifler' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'İzin talepleri' })).not.toBeInTheDocument();

    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    visibility.mockReturnValue('hidden');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(loadSidebars).toHaveBeenCalledTimes(1);

    visibility.mockReturnValue('visible');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(await screen.findByRole('link', { name: 'Çalışanlar' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Teklifler' })).not.toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'İzin talepleri' })).toBeInTheDocument();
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
      .mockResolvedValueOnce(new Set(['Leave Application']))
      .mockRejectedValueOnce(offline)
      .mockResolvedValue(new Set<string>());
    const loadAccountKind = vi
      .fn()
      .mockResolvedValueOnce('tenant')
      .mockRejectedValueOnce(offline)
      .mockResolvedValue('tenant');
    renderShell({ navigation: { loadSidebars, loadReadable, loadAccountKind } });
    expect(await screen.findByRole('link', { name: 'Teklifler' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'İzin talepleri' })).toBeInTheDocument();

    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    visibility.mockReturnValue('visible');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await waitFor(() => expect(loadAccountKind).toHaveBeenCalledTimes(2));
    await act(async () => Promise.resolve());
    expect(screen.getByRole('link', { name: 'Teklifler' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'İzin talepleri' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(await screen.findByRole('link', { name: 'Çalışanlar' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Teklifler' })).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: 'İzin talepleri' })).not.toBeInTheDocument(),
    );
    expect(loadSidebars).toHaveBeenCalledTimes(3);
  });

  it('menü yalnız sunucunun okumaya izin verdiği sayfaları gösterir (G-94)', async () => {
    mockCompact(false);
    const loadReadable = vi.fn().mockResolvedValue(new Set(['Leave Application']));
    renderShell({ navigation: { loadSidebars: vi.fn().mockResolvedValue([]), loadReadable } });
    expect(await screen.findByRole('link', { name: 'İzin talepleri' })).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Yapay zekâ sağlayıcıları' }),
    ).not.toBeInTheDocument();
    expect(loadReadable).toHaveBeenCalledWith(
      expect.arrayContaining(['Leave Application', 'PLT AI API']),
      expect.any(AbortSignal),
    );
  });

  describe('bayi hesabı (AJA-945, G-169, G-170)', () => {
    const TENANT_READABLE = new Set([
      'Leave Application',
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
      expect(await screen.findByRole('link', { name: 'İzin talepleri' })).toBeInTheDocument();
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
    expect(screen.queryByRole('link', { name: 'İzin talepleri' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Yapay zekâ sağlayıcıları' }),
    ).not.toBeInTheDocument();
  });

  it('veri bağlantısı yoksa yetki isteyen sayfa menüde görünmez (G-94)', () => {
    mockCompact(false);
    renderShell();
    expect(screen.getByRole('link', { name: 'Hesap' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'İzin talepleri' })).not.toBeInTheDocument();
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

// Home page draft gaps (AJA-4347, mock-up AJA-880 screen 2).
function summary(pending: number): HomeSummary {
  return {
    pending_approvals: Array.from({ length: pending }, (_, i) => ({
      name: `ORNEK-IZIN-000${i + 1}`,
      version: `v${i + 1}`,
      employee_name: `Örnek Kişi ${i + 1}`,
      leave_type: 'Örnek Yıllık İzin',
      from_date: '2026-12-08',
      to_date: '2026-12-12',
      total_leave_days: 5,
      leave_balance: 11,
    })),
    problems: [],
    recent_changes: [],
    counts: { pending_approvals: pending, on_leave_today: 0, opened_this_month: 0, problems: 0 },
  };
}

function fakeHome(pending: number): ShellHomeData {
  return {
    load: vi.fn(() => Promise.resolve(summary(pending))),
    approve: vi.fn(() => Promise.resolve()),
    reject: vi.fn(() => Promise.resolve()),
  };
}

const leaveNavigation = {
  loadSidebars: vi.fn().mockResolvedValue([]),
  loadReadable: vi.fn().mockResolvedValue(new Set(['Leave Application'])),
};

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

const menu = () => screen.getByRole('navigation', { name: 'Ana gezinme' });

describe('AppShell: home page draft (AJA-4347)', () => {
  beforeEach(() => mockCompact(false));
  afterEach(() => document.documentElement.removeAttribute('data-theme'));

  it('names the home link "Bekleyenler" and shows the pending count beside it', async () => {
    renderDraft({ home: fakeHome(2) });
    const link = await within(menu()).findByRole('link', { name: 'Bekleyenler: 2 bekleyen iş' });
    expect(link).toHaveAttribute('href', '/');
    expect(within(link).getByText('2')).toHaveClass('shell-badge');
  });

  it('hides the badge when nothing is pending', async () => {
    const home = fakeHome(0);
    renderDraft({ home });
    await waitFor(() => expect(home.load).toHaveBeenCalled());
    const link = within(menu()).getByRole('link', { name: 'Bekleyenler' });
    expect(link.querySelector('.shell-badge')).toBeNull();
  });

  it('follows the decisions made on the home page', async () => {
    const home = fakeHome(1);
    renderDraft({ home }, '/', <HomePage />);
    await within(menu()).findByRole('link', { name: 'Bekleyenler: 1 bekleyen iş' });
    // The home page loads the summary itself. The shell does not load it a second time.
    expect(home.load).toHaveBeenCalledTimes(1);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Onayla' }));
    await waitFor(() =>
      expect(within(menu()).getByRole('link', { name: 'Bekleyenler' })).toBeInTheDocument(),
    );
    expect(menu().querySelector('.shell-badge')).toBeNull();
  });

  it('lists "Yeni izin talebi" under human resources', async () => {
    renderDraft({ navigation: leaveNavigation });
    const link = await within(menu()).findByRole('link', { name: 'Yeni izin talebi' });
    expect(link).toHaveAttribute('href', routes.newLeave());
    // The link starts a task. It is not the current page, even on the leave list.
    expect(link).not.toHaveAttribute('aria-current');
  });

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
