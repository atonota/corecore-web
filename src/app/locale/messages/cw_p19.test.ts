import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { Root } from '@/app/Root';
import {
  formatMessage,
  readBootTerms,
  useLanguage,
  useMessage,
  useSetLanguage,
} from '@/app/locale';
import { applyTenantTerms, catalogVersion } from '@/app/locale/messages';
import { CRITICAL_MESSAGES, criticalKeys } from '@/app/locale/messages/critical';
import { createPlatformSession, type PlatformSession } from '@/auth';
import { SAMPLE_CSRF_TOKEN, sampleBootstrap } from '@/mocks/fixtures';
import { mockState, resetMockState } from '@/mocks/handlers';
import { mockServer } from '@/mocks/node';
import CustomersPage from '@/modules/customers/Page';
import { ModuleProvider } from '@/modules/runtime';
import { buildShellNav, groupNavigation, navFromSidebars } from '@/shell/nav';
import { createShellModuleEnvironment } from '@/shell/view-data/modules';

const SITE = 'https://kiraci.example.test';
const CATALOG_PATH = '*/api/method/platform_core.api.shell.get_message_catalog';
const BOOTSTRAP_PATH = '*/api/method/platform_core.api.shell.get_bootstrap';

function createTestSession(pathname = '/') {
  return createPlatformSession({
    env: { VITE_SITE_URL: SITE },
    origin: SITE,
    document,
    navigate: vi.fn(),
    currentPath: () => pathname,
    csrfToken: SAMPLE_CSRF_TOKEN,
  });
}

/** Displays real catalog messages through `useMessage()` inside `Root`. */
function CatalogProbe() {
  const m = useMessage();
  const language = useLanguage();
  const setLanguage = useSetLanguage();
  return createElement(
    'section',
    { 'aria-label': 'Catalog probe' },
    createElement('h1', { 'data-testid': 'probe-title' }, m('localeDemo.title')),
    createElement('p', { 'data-testid': 'probe-amount' }, m('localeDemo.amount')),
    createElement('p', { 'data-testid': 'probe-due' }, m('localeDemo.due')),
    createElement('p', { 'data-testid': 'probe-lang' }, language),
    createElement(
      'button',
      {
        type: 'button',
        onClick: () => setLanguage('tr-CY'),
      },
      'Switch variant',
    ),
  );
}

/**
 * Renders both the shell navigation (built from `createShellViewData` + `groupNavigation`)
 * and the `CustomersPage` module inside `Root`, exercising product call sites end to end.
 */
function ShellAndCustomersProbe({ session }: { session: PlatformSession }) {
  const language = useLanguage();
  const m = useMessage();
  const sections = groupNavigation(
    buildShellNav(
      navFromSidebars([
        {
          id: 'selling',
          label: 'Customer Management',
          module: 'selling',
          links: [{ label: 'Customer', doctype: 'Customer' }],
        },
      ]),
      new Set(['Reseller Customer Link', 'Customer']),
    ),
    language,
  );
  const navLabels = sections.flatMap((section) => section.children.map((leaf) => leaf.label));
  const moduleEnv = createShellModuleEnvironment({
    api: session.api,
    tenant: session.config.siteUrl,
    user: sampleBootstrap.user.name,
    locale: language,
    mode: 'example',
  });

  return createElement(
    MemoryRouter,
    null,
    createElement(
      'nav',
      { 'aria-label': 'Shell navigation probe' },
      ...navLabels.map((label, index) =>
        createElement('a', { key: `${index}-${label}`, href: '#nav' }, label),
      ),
    ),
    createElement('p', { 'data-testid': 'catalog-layered' }, m('localeDemo.title')),
    createElement(ModuleProvider, { value: moduleEnv, children: createElement(CustomersPage) }),
  );
}

beforeAll(() => mockServer.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  cleanup();
  mockServer.resetHandlers();
  resetMockState();
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.restoreAllMocks();
});
afterAll(() => mockServer.close());

describe('CW-P19: versioned message catalogs, chunk splitting and tenant terms', () => {
  it('CW-P19-A: loads server tr-TR catalog fix, compares ETag, invalidates old version and updates without page reload', async () => {
    let version = '1';
    let etag = '"catalog-tr-v1"';
    let messages: Record<string, string> = {
      'localeDemo.title': 'Güncel teklif özeti v1',
      'localeDemo.amount': 'Güncel tutar v1',
    };
    const seenIfNoneMatch: (string | null)[] = [];
    const requestedLocales: string[] = [];

    mockServer.use(
      http.get(CATALOG_PATH, ({ request }) => {
        const url = new URL(request.url);
        const locale = url.searchParams.get('locale') ?? '';
        requestedLocales.push(locale);
        const ifNoneMatch = request.headers.get('If-None-Match');
        seenIfNoneMatch.push(ifNoneMatch);
        if (ifNoneMatch === etag) {
          return new HttpResponse(null, { status: 304, headers: { ETag: etag } });
        }
        return HttpResponse.json(
          { message: { locale, version, messages } },
          { headers: { ETag: etag } },
        );
      }),
    );

    render(
      createElement(
        Root,
        { session: createTestSession(), engines: false },
        createElement(CatalogProbe),
      ),
    );

    // Server version 1 overrides bundled tr-TR text while untouched keys stay on bundled tr-TR.
    await waitFor(() =>
      expect(screen.getByTestId('probe-title')).toHaveTextContent('Güncel teklif özeti v1'),
    );
    expect(screen.getByTestId('probe-amount')).toHaveTextContent('Güncel tutar v1');
    expect(screen.getByTestId('probe-due')).toHaveTextContent('Son gün');
    expect(requestedLocales).toEqual(['tr-TR']);
    expect(catalogVersion('tr-TR')).toBe('1');

    // Revalidating when version is unchanged compares ETag via If-None-Match and receives 304.
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(seenIfNoneMatch).toContain('"catalog-tr-v1"'));
    expect(screen.getByTestId('probe-title')).toHaveTextContent('Güncel teklif özeti v1');

    // Server bumps catalog version to 2 and drops the `localeDemo.amount` override.
    version = '2';
    etag = '"catalog-tr-v2"';
    messages = {
      'localeDemo.title': 'Güncel teklif özeti v2',
    };

    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    // Without reloading the page, the new text appears and the removed v1 override falls back to bundled tr-TR.
    await waitFor(() =>
      expect(screen.getByTestId('probe-title')).toHaveTextContent('Güncel teklif özeti v2'),
    );
    expect(screen.getByTestId('probe-amount')).toHaveTextContent('Tutar');
    expect(catalogVersion('tr-TR')).toBe('2');
  });

  it('CW-P19-B: applies tenant Customer -> Patient term override across shell, module and layered catalog', async () => {
    mockState.roles = ['Website User', 'Reseller Admin'];
    mockServer.use(
      http.get(BOOTSTRAP_PATH, () =>
        HttpResponse.json({
          message: {
            ...sampleBootstrap,
            message_catalog: true,
            user: {
              ...sampleBootstrap.user,
              language: 'en',
              roles: ['Website User', 'Reseller Admin'],
            },
            terms: {
              language: 'en',
              version: 'a'.repeat(64),
              overrides: [{ source_text: 'Customer', context: null, translated_text: 'Patient' }],
            },
          },
        }),
      ),
      http.get(CATALOG_PATH, ({ request }) => {
        const locale = new URL(request.url).searchParams.get('locale') ?? 'en-GB';
        return HttpResponse.json(
          {
            message: {
              locale,
              version: '1',
              messages: {
                // Middle layer (server bundle) introduces "Customer"; top layer (tenant term) turns it into "Patient".
                'localeDemo.title': 'Customer summary',
              },
            },
          },
          { headers: { ETag: '"en-v1"' } },
        );
      }),
    );

    const testSession = createTestSession('/customers');
    render(
      createElement(
        Root,
        { session: testSession, engines: false, dataMode: 'example' },
        createElement(ShellAndCustomersProbe, { session: testSession }),
      ),
    );

    // Top layer (tenant terms) overrides middle layer (server bundle) which overrides bottom layer (bundled).
    await waitFor(() =>
      expect(screen.getByTestId('catalog-layered')).toHaveTextContent('Patient summary'),
    );

    // Shell navigation shows "Patients" and "Patient" instead of "Customers" and "Customer".
    const shellNav = screen.getByRole('navigation', { name: 'Shell navigation probe' });
    expect(shellNav).toHaveTextContent('Patients');
    expect(shellNav).toHaveTextContent('Patient');
    expect(shellNav).not.toHaveTextContent('Customer');

    // Customers module page shows "Patients", "New patient request", "Linked patients" and "Patient site".
    expect(await screen.findByRole('heading', { level: 1, name: 'Patients' })).toBeVisible();
    expect(await screen.findByRole('button', { name: 'New patient request' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Linked patients' })).toBeVisible();
    expect(await screen.findAllByText('Patient site')).not.toHaveLength(0);
  });

  it('CW-P19-B (tr-TR): applies CC-P304 Turkish tenant term override (Customer -> Hasta) in Turkish UI', async () => {
    mockState.roles = ['Website User', 'Reseller Admin'];
    mockServer.use(
      http.get(BOOTSTRAP_PATH, () =>
        HttpResponse.json({
          message: {
            ...sampleBootstrap,
            message_catalog: true,
            user: {
              ...sampleBootstrap.user,
              language: 'tr',
              roles: ['Website User', 'Reseller Admin'],
            },
            terms: {
              language: 'tr',
              version: 'b'.repeat(64),
              overrides: [{ source_text: 'Customer', context: null, translated_text: 'Hasta' }],
            },
          },
        }),
      ),
      http.get(CATALOG_PATH, ({ request }) => {
        const locale = new URL(request.url).searchParams.get('locale') ?? 'tr-TR';
        return HttpResponse.json(
          { message: { locale, version: '1', messages: {} } },
          { headers: { ETag: '"tr-empty-v1"' } },
        );
      }),
    );

    const trSession = createTestSession('/customers');
    render(
      createElement(
        Root,
        { session: trSession, engines: false, dataMode: 'example' },
        createElement(ShellAndCustomersProbe, { session: trSession }),
      ),
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'Hastalar' })).toBeVisible();
    expect(await screen.findByRole('button', { name: 'Yeni hasta isteği' })).toBeVisible();
    const shellNav = screen.getByRole('navigation', { name: 'Shell navigation probe' });
    expect(shellNav).toHaveTextContent('Hastalar');
  });

  // `terms.language` is the language of the user's profile. The panel no longer offers German.
  it.each(['pl', 'pl-PL'])('keeps %s tenant terms out of the English screen', async (language) => {
    mockState.roles = ['Website User', 'Reseller Admin'];
    mockServer.use(
      http.get(BOOTSTRAP_PATH, () =>
        HttpResponse.json({
          message: {
            ...sampleBootstrap,
            message_catalog: true,
            user: {
              ...sampleBootstrap.user,
              language,
              roles: ['Website User', 'Reseller Admin'],
            },
            terms: {
              language,
              version: 'd'.repeat(64),
              overrides: [{ source_text: 'Customer', context: null, translated_text: 'Kunde' }],
            },
          },
        }),
      ),
      http.get(CATALOG_PATH, () =>
        HttpResponse.json({
          message: {
            locale: 'en-GB',
            version: '1',
            messages: { 'localeDemo.title': 'Customer yearly view' },
          },
        }),
      ),
    );

    const session = createTestSession('/customers');
    render(
      createElement(
        Root,
        { session, engines: false, dataMode: 'example' },
        createElement(ShellAndCustomersProbe, { session }),
      ),
    );

    // The catalogue is requested only after the terms are set. So its text shows that they arrived.
    await waitFor(() =>
      expect(screen.getByTestId('catalog-layered')).toHaveTextContent('yearly view'),
    );
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Customers');
    expect(document.body).not.toHaveTextContent('Kunde');
  });

  it('CW-P19-C: falls back to bundled catalog, never shows blank text and logs an error when server bundle is corrupt', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let corruptMode: 'bad_json' | 'bad_entries' = 'bad_json';

    mockServer.use(
      http.get(CATALOG_PATH, () => {
        if (corruptMode === 'bad_json') {
          return new HttpResponse('{corrupt-json', {
            status: 200,
            headers: { 'Content-Type': 'application/json', ETag: '"corrupt-1"' },
          });
        }
        return HttpResponse.json(
          {
            message: {
              locale: 'tr-TR',
              version: '2',
              messages: {
                'localeDemo.title': 'Bozuk { kapanmayan',
                'localeDemo.amount': '   ',
              },
            },
          },
          { headers: { ETag: '"corrupt-2"' } },
        );
      }),
    );

    render(
      createElement(
        Root,
        { session: createTestSession(), engines: false },
        createElement(CatalogProbe),
      ),
    );

    await waitFor(() => expect(errorSpy).toHaveBeenCalled());
    // Bundled Turkish text is shown; never blank.
    expect(screen.getByTestId('probe-title')).toHaveTextContent('Teklif özeti');
    expect(screen.getByTestId('probe-amount')).toHaveTextContent('Tutar');

    // Second corrupt payload: invalid ICU syntax and whitespace-only string.
    errorSpy.mockClear();
    corruptMode = 'bad_entries';
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await waitFor(() => expect(errorSpy).toHaveBeenCalled());
    expect(screen.getByTestId('probe-title')).toHaveTextContent('Teklif özeti');
    expect(screen.getByTestId('probe-amount')).toHaveTextContent('Tutar');
  });

  it('loads each language catalog in its own dynamic chunk and supports variant inheritance', async () => {
    const indexSource = readFileSync(join(import.meta.dirname, 'index.ts'), 'utf8');
    // `messages/index.ts` must not statically bundle `./en-GB` or `./tr` values into the entry chunk.
    expect(indexSource).not.toMatch(/^import\s+\{[^}]*\benGB\b[^}]*\}\s+from\s+['"]\.\/en-GB['"]/m);
    expect(indexSource).not.toMatch(/^import\s+\{[^}]*\btr\b[^}]*\}\s+from\s+['"]\.\/tr['"]/m);
    expect(indexSource).toMatch(/import\(\s*['"]\.\/en-GB['"]\s*\)/);
    expect(indexSource).toMatch(/import\(\s*['"]\.\/tr['"]\s*\)/);

    // Regional variant (`tr-CY`) inherits parent `tr-TR` catalog before falling back to `en-GB`.
    mockServer.use(
      http.get(CATALOG_PATH, ({ request }) => {
        const locale = new URL(request.url).searchParams.get('locale') ?? 'tr-TR';
        return HttpResponse.json(
          {
            message: {
              locale,
              version: '1',
              messages:
                locale === 'tr-TR' ? { 'localeDemo.title': 'Üst varyant teklif özeti' } : {},
            },
          },
          { headers: { ETag: `"${locale}-v1"` } },
        );
      }),
    );

    render(
      createElement(
        Root,
        { session: createTestSession(), engines: false },
        createElement(CatalogProbe),
      ),
    );

    await waitFor(() =>
      expect(screen.getByTestId('probe-title')).toHaveTextContent('Üst varyant teklif özeti'),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Switch variant' }));
    expect(screen.getByTestId('probe-title')).toHaveTextContent('Üst varyant teklif özeti');
    expect(screen.getByTestId('probe-amount')).toHaveTextContent('Tutar');
  });

  it('protects ICU variable placeholders, user data values and critical message keys from tenant term overrides', () => {
    const terms = readBootTerms({
      terms: {
        language: 'en',
        version: 'c'.repeat(64),
        overrides: [{ source_text: 'Customer', context: null, translated_text: 'Patient' }],
      },
    });
    expect(terms).not.toBeNull();

    // Literal template text transforms `Customer` -> `Patient`, while `{customer}` binds untouched and user data stays intact.
    const rendered = formatMessage(
      'en-GB',
      'Customer record for {customer} ({count, plural, one {# customer} other {# customers}})',
      { customer: 'Customer Holdings Ltd', count: 2 },
      (part) => applyTenantTerms(part, { terms, intl: 'en-GB' }),
    );
    expect(rendered).toBe('Patient record for Customer Holdings Ltd (2 patients)');

    // Critical areas remain recognized by the critical-key guard.
    expect(
      criticalKeys(
        ['auth.signIn.failed', 'payment.card.declined', 'localeDemo.title'],
        CRITICAL_MESSAGES,
      ),
    ).toEqual(['auth.signIn.failed', 'payment.card.declined']);
  });
});
