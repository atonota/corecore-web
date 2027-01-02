// CW-P184: the ready-block catalogue of a Workspace comes from the shared SDK (`listDocuments`).
// Two tenant sites and two roles check that each user sees only the blocks Frappe permits.
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { SAMPLE_CSRF_TOKEN, SAMPLE_IDP_URL } from '@/mocks/fixtures';
import { mockServer } from '@/mocks/node';

import { createApiClient, createCsrfStore, createWorkspaceBlockClient } from './index';
import type { ApiConfig } from './index';

const TENANT_A = 'https://kiraci-a.example.test';
const TENANT_B = 'https://kiraci-b.example.test';

type Role = 'Workspace Manager' | 'Sales User';
type Rows = Record<string, Record<string, string>[] | 'forbidden'>;

// What Frappe returns per tenant and role after its own permission checks.
const SERVER: Record<string, Record<Role, Rows | 'forbidden'>> = {
  [new URL(TENANT_A).host]: {
    'Workspace Manager': {
      'Dashboard Chart': [{ name: 'a-sales-trend', chart_name: 'Satış eğilimi' }],
      'Number Card': [{ name: 'a-open-orders', label: 'Açık siparişler' }],
      'Custom HTML Block': [{ name: 'a-welcome' }],
    },
    'Sales User': {
      'Dashboard Chart': [{ name: 'a-sales-trend', chart_name: 'Satış eğilimi' }],
      'Number Card': [],
      'Custom HTML Block': 'forbidden',
    },
  },
  [new URL(TENANT_B).host]: {
    'Workspace Manager': {
      'Dashboard Chart': [{ name: 'b-stock-level', chart_name: 'Stok düzeyi' }],
      'Number Card': [{ name: 'b-late-invoices', label: 'Geciken faturalar' }],
      'Custom HTML Block': [],
    },
    'Sales User': 'forbidden',
  },
};

let role: Role = 'Workspace Manager';
const seen: URL[] = [];

function client(siteUrl: string) {
  const config: ApiConfig = {
    siteUrl,
    credentials: 'same-origin',
    timeoutMs: 1_000,
    modelTimeoutMs: 2_000,
    idpUrl: SAMPLE_IDP_URL,
    idpRealm: 'platform',
    aiRoute: 'ornek-rota',
    csrfMetaName: 'csrf-token',
  };
  return createWorkspaceBlockClient(
    createApiClient({ config, csrf: createCsrfStore(SAMPLE_CSRF_TOKEN) }),
  );
}

const forbidden = () =>
  HttpResponse.json({ errors: [{ type: 'PermissionError' }] }, { status: 403 });

beforeAll(() => mockServer.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  mockServer.resetHandlers();
  seen.length = 0;
  role = 'Workspace Manager';
});
afterAll(() => mockServer.close());

function serveTenants() {
  mockServer.use(
    http.get('*/api/v2/document/:doctype', ({ request, params }) => {
      const url = new URL(request.url);
      seen.push(url);
      const byRole = SERVER[url.host]?.[role];
      if (byRole === undefined || byRole === 'forbidden') return forbidden();
      const rows = byRole[String(params.doctype)];
      if (rows === undefined || rows === 'forbidden') return forbidden();
      return HttpResponse.json({ data: rows, has_next_page: false });
    }),
    http.get('*/api/method/frappe.auth.get_logged_user', () =>
      HttpResponse.json({ message: 'ornek@example.test' }),
    ),
  );
}

describe('createWorkspaceBlockClient.listPermitted (CW-P184)', () => {
  it('reads past ten pages and discards a source denied on a later page', async () => {
    serveTenants();
    mockServer.use(
      http.get('*/api/v2/document/:doctype', ({ request, params }) => {
        const start = Number(new URL(request.url).searchParams.get('start'));
        if (params.doctype === 'Number Card' && start > 0) return forbidden();
        if (params.doctype === 'Custom HTML Block')
          return HttpResponse.json({ data: [], has_next_page: false });
        const data = Array.from({ length: start < 1000 ? 100 : 1 }, (_, i) => ({
          name: String(start + i).padStart(4, '0'),
        }));
        return HttpResponse.json({ data, has_next_page: start < 1000 });
      }),
    );
    const blocks = await client(TENANT_A).listPermitted();
    expect(blocks).toHaveLength(1001);
    expect(blocks.every((block, i) => block.kind === 'chart' && Number(block.name) === i)).toBe(
      true,
    );
  });

  it.each([{ data: [] }, { data: [{ name: 'same' }] }])(
    'rejects non-progressing pages %#',
    async ({ data }) => {
      mockServer.use(
        http.get('*/api/v2/document/:doctype', () =>
          HttpResponse.json({ data, has_next_page: true }),
        ),
      );
      await expect(client(TENANT_A).listPermitted()).rejects.toMatchObject({
        kind: 'invalid_response',
      });
    },
  );

  it('lists every permitted ready block of each tenant and never reads the other tenant', async () => {
    serveTenants();

    const a = await client(TENANT_A).listPermitted();
    expect(a).toEqual([
      { kind: 'chart', name: 'a-sales-trend', label: 'Satış eğilimi' },
      { kind: 'number_card', name: 'a-open-orders', label: 'Açık siparişler' },
      { kind: 'custom_block', name: 'a-welcome', label: 'a-welcome' },
    ]);
    expect(new Set(seen.map((url) => url.host))).toEqual(new Set([new URL(TENANT_A).host]));
    expect(seen.map((url) => decodeURIComponent(url.pathname))).toEqual([
      '/api/v2/document/Dashboard Chart',
      '/api/v2/document/Number Card',
      '/api/v2/document/Custom HTML Block',
    ]);

    seen.length = 0;
    const b = await client(TENANT_B).listPermitted();
    expect(b.map((block) => block.name)).toEqual(['b-stock-level', 'b-late-invoices']);
    expect(new Set(seen.map((url) => url.host))).toEqual(new Set([new URL(TENANT_B).host]));
  });

  it('drops the blocks a limited role may not read and keeps the server error otherwise', async () => {
    serveTenants();
    role = 'Sales User';

    await expect(client(TENANT_A).listPermitted()).resolves.toEqual([
      { kind: 'chart', name: 'a-sales-trend', label: 'Satış eğilimi' },
    ]);
    await expect(client(TENANT_B).listPermitted()).resolves.toEqual([]);

    mockServer.use(
      http.get('*/api/v2/document/:doctype', () =>
        HttpResponse.json({ exc_type: 'Exception' }, { status: 500 }),
      ),
    );
    await expect(client(TENANT_A).listPermitted()).rejects.toMatchObject({ name: 'ApiError' });
  });
});
