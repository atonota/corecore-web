// CW-P37: operator mode and the read-only Customer 360 page.
// Press contract: `contracts/openapi/press_tr.openapi.yaml` (`press_tr.api.ops.search_customers`,
// `press_tr.api.ops.customer_overview`, both with `billingOperatorSession`).
// The Press server is the contract-shaped fake server in `src/mocks/press-ops.ts`.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ApiClient, DocumentRequest, DocumentResponse } from '@/api';
import { ApiError } from '@/api';
import { LanguageProvider } from '@/app/locale';
import { createShellViewData } from '@/app/view-data';
import {
  answerPressOps,
  OPS_METHODS,
  sampleOperatorCustomers,
  SESSION_OPERATOR_ROLE,
} from '@/mocks/press-ops';
import { AppShell } from '@/shell/layout/AppShell';
import { ShellAccessContext, useShellAccess, type ShellAccess } from '@/shell/access';
import { buildShellNav, moduleAllowed, requiredDocTypes } from '@/shell/nav';
import { operatorNav } from '@/shell/operator-mode';
import { ModuleBoundary } from '@/shell/pages/ModuleBoundary';
import { ViewDataProvider, type ShellViewData } from '@/shell/view-data';

import { createModuleClient } from '../client';
import { isOperator, OPERATOR_ROLE } from '../operator/model';
import OperatorPage from '../operator/Page';
import { moduleRegistrations, OPERATOR_ACCESS } from '../registry';
import { ModuleProvider, type ModuleEnvironment } from '../runtime';

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** A stand-in for the shared API client. Press answers with the fake operator server. */
function fakeApi(roles: readonly string[] = [SESSION_OPERATOR_ROLE]) {
  const requestDocument = vi.fn(async (request: DocumentRequest): Promise<DocumentResponse> => {
    const method = request.path.replace('/api/method/', '');
    const answer = answerPressOps(method, request.body, roles);
    if (answer.status === 200) return { ok: true, status: 200, etag: undefined, body: answer.body };
    return {
      ok: false,
      error: new ApiError({
        kind: answer.status === 404 ? 'not_found' : 'forbidden',
        status: answer.status,
      }),
      body: answer.body,
    };
  });
  return { api: { requestDocument } as unknown as ApiClient, requestDocument };
}

function env(client: NonNullable<ModuleEnvironment['client']>): ModuleEnvironment {
  return { tenant: 'example-site', user: 'example-user', mode: 'live', locale: 'en', client };
}

/** Stands in for the browser back button. */
function HistoryBack() {
  const navigate = useNavigate();
  return <button onClick={() => navigate(-1)}>history-back</button>;
}

function renderPage(environment: ModuleEnvironment, path = '/operator', language = 'en' as const) {
  return render(
    <LanguageProvider initialLanguage={language as 'en' | 'tr'}>
      <MemoryRouter initialEntries={[path]}>
        <ModuleProvider value={environment}>
          <Routes>
            <Route path="/operator" element={<OperatorPage />} />
          </Routes>
          <HistoryBack />
        </ModuleProvider>
      </MemoryRouter>
    </LanguageProvider>,
  );
}

function liveEnv(roles?: readonly string[]) {
  const { api, requestDocument } = fakeApi(roles);
  vi.stubEnv('VITE_OPERATOR_LIVE', 'on');
  const client = createModuleClient(api);
  return { environment: env(client), requestDocument };
}

describe('CW-P37 operatör kipi kaydı', () => {
  it('operatör sayfası /operator yolunda kayıtlıdır ve operatör yetkisi ister', () => {
    const operator = moduleRegistrations.find((m) => m.id === 'operator');
    expect(operator?.path).toBe('/operator');
    expect(operator?.requires).toEqual([OPERATOR_ACCESS]);
    // The permission is not a DocType. The menu does not ask the definition endpoint about it.
    expect(requiredDocTypes).not.toContain(OPERATOR_ACCESS);
  });

  it('operatör rolü panel oturumunun rolüdür', () => {
    expect(OPERATOR_ROLE).toBe(SESSION_OPERATOR_ROLE);
    expect(isOperator(['Website User', OPERATOR_ROLE])).toBe(true);
    expect(isOperator(['Tenant Admin', 'System Manager'])).toBe(false);
    expect(isOperator(undefined)).toBe(false);
  });

  it('canlı ayar varsayılan olarak kapalıdır', () => {
    vi.stubEnv('VITE_OPERATOR_LIVE', undefined);
    const { api, requestDocument } = fakeApi();
    expect(createModuleClient(api, { billing: undefined })).not.toHaveProperty('operator');
    expect(requestDocument).not.toHaveBeenCalled();
  });

  it('kapalı ayarda kayıtlı rota yalnız bağlantı uyarısını yükler', async () => {
    vi.stubEnv('VITE_OPERATOR_LIVE', 'off');
    const page = await moduleRegistrations.find((entry) => entry.id === 'operator')!.load();
    expect(page.default).toBe((await import('../operator/Disconnected')).default);
  });

  it('kapalı ayarı istemci seçenekleriyle aşmaz', () => {
    vi.stubEnv('VITE_OPERATOR_LIVE', 'off');
    const { api } = fakeApi();
    expect(createModuleClient(api, { operator: true })).not.toHaveProperty('operator');
  });

  it('ayar kapalıyken sayfa bilgi metni gösterir ve Press’e istek gitmez', async () => {
    const { api, requestDocument } = fakeApi();
    renderPage(env(createModuleClient(api, { billing: undefined })));
    expect(
      await screen.findByText(
        'Operator data is not connected yet. The panel sends no request to the site manager.',
      ),
    ).toBeInTheDocument();
    expect(requestDocument).not.toHaveBeenCalled();
  });
});

describe('CW-P37-A operatör rolü olmayan kişi', () => {
  it('menüde operatör bağlantısını görmez, sayfa kapısı kapalıdır', () => {
    const tenant = new Set(requiredDocTypes);
    expect(buildShellNav([], tenant).some((e) => e.kind === 'link' && e.to === '/operator')).toBe(
      false,
    );
    expect(moduleAllowed('/operator', tenant)).toBe(false);
    const operator = new Set([...requiredDocTypes, OPERATOR_ACCESS]);
    expect(buildShellNav([], operator).some((e) => e.kind === 'link' && e.to === '/operator')).toBe(
      true,
    );
    expect(moduleAllowed('/operator', operator)).toBe(true);
  });

  it('/operator adresinde sayfa açılmaz ve operatör ucuna istek gitmez', async () => {
    const { environment, requestDocument } = liveEnv(['Tenant Admin']);
    const access: ShellAccess = { ready: true, readable: new Set(requiredDocTypes) };
    render(
      <LanguageProvider initialLanguage="en">
        <MemoryRouter initialEntries={['/operator']}>
          <ViewDataProvider value={{ modules: environment } as ShellViewData}>
            <ShellAccessContext.Provider value={access}>
              <ModuleBoundary page={OperatorPage} path="/operator" />
            </ShellAccessContext.Provider>
          </ViewDataProvider>
        </MemoryRouter>
      </LanguageProvider>,
    );
    expect(await screen.findByText(/You do not have permission to open this page/)).toBeVisible();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(requestDocument).not.toHaveBeenCalled();
  });

  it('yetki denetimi düşerse sayfa kapalı kalır, ayrı hata ve Yeniden dene görünür', async () => {
    const { environment, requestDocument } = liveEnv();
    const retry = vi.fn();
    const access: ShellAccess = {
      ready: true,
      readable: new Set(requiredDocTypes),
      operatorFailed: true,
      retry,
    };
    render(
      <LanguageProvider initialLanguage="en">
        <MemoryRouter initialEntries={['/operator']}>
          <ViewDataProvider value={{ modules: environment } as ShellViewData}>
            <ShellAccessContext.Provider value={access}>
              <ModuleBoundary page={OperatorPage} path="/operator" />
            </ShellAccessContext.Provider>
          </ViewDataProvider>
        </MemoryRouter>
      </LanguageProvider>,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We could not check your permission for this page.',
    );
    expect(screen.queryByText(/You do not have permission/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(requestDocument).not.toHaveBeenCalled();
  });

  it('yenilemede ağ hatası sayfayı korur, rol kaldırılınca sayfa kapanır', async () => {
    const { environment } = liveEnv();
    const loadOperatorAccess = vi
      .fn(async () => false)
      .mockResolvedValueOnce(true)
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const navigation = { loadSidebars: async () => [], loadOperatorAccess };
    function Refresh() {
      return <button onClick={useShellAccess()?.refresh}>Refresh</button>;
    }
    render(
      <LanguageProvider initialLanguage="en">
        <MemoryRouter initialEntries={['/operator']}>
          <ViewDataProvider value={{ modules: environment, navigation }}>
            <AppShell>
              <Refresh />
              <ModuleBoundary page={OperatorPage} path="/operator" />
            </AppShell>
          </ViewDataProvider>
        </MemoryRouter>
      </LanguageProvider>,
    );
    const box = await screen.findByRole('searchbox', { name: 'Team name' });
    fireEvent.change(box, { target: { value: 'örnek' } });
    const refresh = screen.getByText('Refresh');
    fireEvent.click(refresh);
    await waitFor(() => expect(loadOperatorAccess).toHaveBeenCalledTimes(2));
    expect(screen.getByRole('note', { name: 'Operator mode' })).toBeVisible();
    expect(screen.getByRole('searchbox', { name: 'Team name' })).toHaveValue('örnek');
    fireEvent.click(refresh);
    await screen.findByText(/You do not have permission to open this page/);
    expect(screen.queryByRole('note', { name: 'Operator mode' })).toBeNull();
    expect(screen.queryByRole('searchbox', { name: 'Team name' })).toBeNull();
  });

  it('sunucu da operatör olmayanı reddeder', () => {
    expect(answerPressOps(OPS_METHODS.search, { query: 'ex' }, ['Tenant Admin']).status).toBe(403);
  });
});

describe('CW-P37 operatör rolü açılış verisinden gelir', () => {
  function boot(roles: string[]) {
    return vi.fn(async () => ({ user: { roles }, sidebars: [], installed_apps: [] }));
  }

  it('yalnız operatör rolü kipi açar, menü isteği paylaşılır', async () => {
    const getBootstrap = boot(['Website User', OPERATOR_ROLE]);
    const nav = createShellViewData({ getBootstrap } as never, undefined, {
      billing: undefined,
    }).navigation!;
    const signal = new AbortController().signal;
    await Promise.all([nav.loadSidebars(signal), nav.loadOperatorAccess!(signal)]);
    expect(await nav.loadOperatorAccess!(signal)).toBe(true);
    // The operator check reuses the menu's boot reply. No operator endpoint is called.
    expect(getBootstrap).toHaveBeenCalledTimes(1);
    const tenant = createShellViewData(
      { getBootstrap: boot(['Tenant Admin']) } as never,
      undefined,
      {
        billing: undefined,
      },
    ).navigation!;
    expect(await tenant.loadOperatorAccess!(signal)).toBe(false);
  });
});

describe('CW-P37 operatör kipinde menü', () => {
  it('kip açıkken yalnız operatör sayfaları görünür', () => {
    const readable = new Set([...requiredDocTypes, OPERATOR_ACCESS]);
    const nav = buildShellNav([], readable);
    expect(nav.some((e) => e.kind === 'link' && e.to === '/account')).toBe(true);
    const links = operatorNav(nav).flatMap((e) => (e.kind === 'link' ? [e.to] : []));
    expect(links).toEqual(['/operator']);
  });
});

describe('CW-P37-B operatör bir müşteri açar', () => {
  it.each([
    'q=example&start=10001',
    'q=example&start=-1',
    'q=example&start=1.5',
    'q=' + 'a'.repeat(141),
    'q=𐐀',
  ])('adresteki geçersiz aramayı göndermez (%s)', async (params) => {
    const { environment, requestDocument } = liveEnv();
    renderPage(environment, '/operator?' + params);
    await screen.findByRole('searchbox');
    expect(requestDocument).not.toHaveBeenCalled();
  });

  it.each([{ start: 10001 }, { start: 1.5 }, { limit: 1.5 }, { query: '𐐀' }])(
    'sahte sunucu sözleşme dışı aramayı reddeder (%j)',
    (input) => {
      expect(
        answerPressOps(OPS_METHODS.search, { query: 'ex', ...input }, [SESSION_OPERATOR_ROLE])
          .status,
      ).toBe(417);
    },
  );

  it('arama sonucu takım adını ve site sayısını gösterir', async () => {
    const { environment, requestDocument } = liveEnv();
    renderPage(environment);
    fireEvent.change(await screen.findByRole('searchbox', { name: 'Team name' }), {
      target: { value: 'örnek' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    const results = await screen.findByRole('list', { name: 'Search results' });
    const first = within(results).getByRole('link', { name: /Örnek Yazılım A\.Ş\./ });
    expect(first).toHaveTextContent('2 sites');
    expect(within(results).getByRole('link', { name: /Örnek Lojistik/ })).toHaveTextContent(
      '1 site',
    );
    expect(requestDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'POST',
        path: `/api/method/${OPS_METHODS.search}`,
        body: { query: 'örnek', start: 0, limit: 20 },
      }),
    );
  });

  it('beş bölüm görünür, yazma düğmesi yoktur', async () => {
    const { environment, requestDocument } = liveEnv();
    renderPage(environment, '/operator?customer=team-ornek-yazilim');
    const page = await screen.findByRole('region', { name: 'Customer 360' });
    for (const name of [
      'Team',
      'Sites',
      'Subscription and modules',
      'Collection',
      'Support records',
    ]) {
      expect(await within(page).findByRole('region', { name })).toBeVisible();
    }
    const team = within(page).getByRole('region', { name: 'Team' });
    expect(within(team).getByText('Örnek Yazılım A.Ş.')).toBeVisible();
    const collection = within(page).getByRole('region', { name: 'Collection' });
    expect(within(collection).getByText('Overdue')).toBeVisible();
    const modules = within(page).getByRole('region', { name: 'Subscription and modules' });
    expect(within(modules).getAllByText('plan-business').length).toBeGreaterThan(0);
    // Only read actions: open a site row, go back to the search. No write button.
    const buttons = within(page)
      .queryAllByRole('button')
      .map((b) => b.getAttribute('aria-label') ?? b.textContent ?? '');
    expect(buttons.every((name) => /^(Details: |site-|shop-)/.test(name))).toBe(true);
    // Write actions of the collection work. Anchored, so a site status such as Suspended is not matched.
    for (const write of [/^credit/i, /^refund/i, /^suspend/i, /^pay/i, /^save/i, /^delete/i]) {
      expect(within(page).queryByRole('button', { name: write })).not.toBeInTheDocument();
    }
    const methods = requestDocument.mock.calls.map(([r]) => r.path);
    expect(methods).toEqual([`/api/method/${OPS_METHODS.overview}`]);
  });

  it('başka takımın yanıtını seçilen müşterinin sayfasında göstermez', async () => {
    const { environment, requestDocument } = liveEnv();
    requestDocument.mockResolvedValueOnce({
      ok: true,
      status: 200,
      etag: undefined,
      body: { message: sampleOperatorCustomers['team-ornek-yazilim'] },
    });
    renderPage(environment, '/operator?customer=team-ornek-lojistik');
    expect(await screen.findByText('The server response could not be verified.')).toBeVisible();
    expect(screen.queryByText('Örnek Yazılım A.Ş.')).not.toBeInTheDocument();
  });

  it('sözleşme sınırını aşan takım adını sunucuya göndermez', async () => {
    const { environment, requestDocument } = liveEnv();
    renderPage(environment, '/operator?customer=' + 'a'.repeat(141));
    expect(await screen.findByText('This customer was not found.')).toBeVisible();
    expect(requestDocument).not.toHaveBeenCalled();
  });

  it('olmayan müşteri için bulunamadı metni görünür', async () => {
    const { environment } = liveEnv();
    renderPage(environment, '/operator?customer=team-none');
    expect(await screen.findByText('This customer was not found.')).toBeVisible();
  });
});

describe('CW-P37 sunucu değerleri ve gezinme', () => {
  it('bilinen durum ve dönem değerlerini katalogdan çevirir', async () => {
    const { environment } = liveEnv();
    renderPage(environment, '/operator?customer=team-ornek-yazilim', 'tr' as never);
    const sites = await screen.findByRole('list', { name: 'Siteler' });
    expect(within(sites).getByRole('button', { name: /site-a/ })).toHaveTextContent('Çalışıyor');
    expect(within(sites).getByRole('button', { name: /site-b/ })).toHaveTextContent('Durduruldu');
    const page = screen.getByRole('region', { name: 'Müşteri 360' });
    expect(within(page).getByText('Aylık')).toBeVisible();
    expect(within(page).getByText('Onaylandı')).toBeVisible();
    expect(within(page).getByText('Pazar yeri uygulaması')).toBeVisible();
    for (const raw of ['Marketplace App', 'Active', 'Suspended', 'Monthly', 'Approved']) {
      expect(within(page).queryByText(raw)).not.toBeInTheDocument();
    }
  });

  it.each(['', '&q=zzzz', '&q=lojistik'])(
    'doğrudan açılan takıma dönüş sonucu yoksa arama odaklanır %s',
    async (query) => {
      const { environment } = liveEnv();
      renderPage(environment, '/operator?customer=team-ornek-yazilim' + query);
      fireEvent.click(await screen.findByRole('link', { name: 'Back to the search' }));
      const box = await screen.findByRole('searchbox', { name: 'Team name' });
      await waitFor(() => expect(box).toHaveFocus());
      fireEvent.change(box, { target: { value: 'örnek' } });
      fireEvent.click(screen.getByRole('button', { name: 'Search' }));
      await screen.findByRole('link', { name: /Örnek Yazılım/ });
      expect(box).toHaveFocus();
    },
  );

  it('müşteri açılınca odak başlığa, geri dönünce arama sonucuna gider', async () => {
    const { environment } = liveEnv();
    renderPage(environment, '/operator?q=örnek');
    const results = await screen.findByRole('list', { name: 'Search results' });
    fireEvent.click(within(results).getByRole('link', { name: /Örnek Lojistik/ }));
    await screen.findByRole('region', { name: 'Team' });
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Customer 360' })).toHaveFocus(),
    );
    fireEvent.click(screen.getByRole('link', { name: 'Back to the search' }));
    const back = await screen.findByRole('list', { name: 'Search results' });
    await waitFor(() =>
      expect(within(back).getByRole('link', { name: /Örnek Lojistik/ })).toHaveFocus(),
    );
  });

  it('tarayıcıda geri gidince arama kutusu adresteki aramayla eşitlenir', async () => {
    const { environment } = liveEnv();
    renderPage(environment);
    const box = await screen.findByRole('searchbox', { name: 'Team name' });
    for (const value of ['örnek', 'lojistik']) {
      fireEvent.change(box, { target: { value } });
      fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    }
    fireEvent.click(screen.getByRole('button', { name: 'history-back' }));
    await waitFor(() => expect(box).toHaveValue('örnek'));
    fireEvent.click(screen.getByRole('button', { name: 'history-back' }));
    await waitFor(() => expect(box).toHaveValue(''));
  });
});

describe('CW-P37-C telefonda site satırı', () => {
  it('site satırına dokununca alttan pencere açılır ve bütün alanları gösterir', async () => {
    const { environment } = liveEnv();
    renderPage(environment, '/operator?customer=team-ornek-yazilim');
    const sites = await screen.findByRole('list', { name: 'Sites' });
    const row = within(sites).getByRole('button', { name: /site-a\.example\.test/ });
    fireEvent.click(row);
    const sheet = await screen.findByRole('dialog', { name: 'Site site-a.example.test' });
    expect(sheet).toHaveClass('atonota-sheet');
    expect(within(sheet).getByText('Plan')).toBeVisible();
    expect(within(sheet).getByText('crm, helpdesk')).toBeVisible();
    fireEvent.keyDown(sheet, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(row).toHaveFocus();
  });
});
