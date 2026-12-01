// Reseller customer list: the old list response and the new paged response (AJA-4598).
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { SAMPLE_CSRF_TOKEN } from '@/mocks/fixtures';
import { resetMockState } from '@/mocks/handlers';
import { mockServer } from '@/mocks/node';

import { createApiClient } from './client';
import type { ApiConfig } from './config';
import { createCsrfStore } from './csrf';
import { createResellerClient } from './reseller-client';

const SITE = 'https://kiraci.example.test';
const LIST_URL = `${SITE}/api/method/platform_core.api.reseller.list_customers`;

const config: ApiConfig = {
  siteUrl: SITE,
  credentials: 'same-origin',
  timeoutMs: 1_000,
  modelTimeoutMs: 2_000,
  keycloakUrl: 'https://kimlik.example.test',
  keycloakRealm: 'platform',
  aiRoute: 'ornek-rota',
  csrfMetaName: 'csrf-token',
};

const client = () =>
  createResellerClient(createApiClient({ config, csrf: createCsrfStore(SAMPLE_CSRF_TOKEN) }));

const customer = (index: number) => ({
  customer_tenant: `musteri-${String(index).padStart(4, '0')}.example.test`,
});
const customers = (from: number, count: number) =>
  Array.from({ length: count }, (_, i) => customer(from + i));

const page = (items: unknown, extra: Record<string, unknown> = {}) => ({
  items,
  has_more: false,
  offset: 0,
  page_size: 50,
  ...extra,
});

/** Answers the n-th list request with the n-th message. Returns the query strings of the requests. */
function serve(...messages: unknown[]) {
  const queries: Record<string, string>[] = [];
  mockServer.use(
    http.get(LIST_URL, ({ request }) => {
      queries.push(Object.fromEntries(new URL(request.url).searchParams));
      const index = Math.min(queries.length, messages.length) - 1;
      return HttpResponse.json({ message: messages[index] });
    }),
  );
  return queries;
}

/** A server with `total` customers that pages like the backend does. */
function servePaged(total: number, pageSize = 100) {
  let requests = 0;
  mockServer.use(
    http.get(LIST_URL, ({ request }) => {
      requests += 1;
      const offset = Number(new URL(request.url).searchParams.get('offset') ?? 0);
      const items = customers(offset, Math.max(0, Math.min(pageSize, total - offset)));
      return HttpResponse.json({
        message: page(items, {
          has_more: offset + items.length < total,
          offset,
          page_size: pageSize,
        }),
      });
    }),
  );
  return () => requests;
}

const invalid = { kind: 'invalid_response' };

beforeAll(() => mockServer.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  mockServer.resetHandlers();
  resetMockState();
});
afterAll(() => mockServer.close());

describe('bayi müşteri listesi: eski liste cevabı', () => {
  it('listeyi tek istekle okur', async () => {
    const queries = serve(customers(0, 2));
    await expect(client().listCustomers()).resolves.toEqual(customers(0, 2));
    expect(queries).toEqual([{}]);
  });

  it('yinelenen müşteriyi ve 500 üstü listeyi reddeder', async () => {
    serve([customer(1), customer(1)]);
    await expect(client().listCustomers()).rejects.toMatchObject(invalid);
    serve(customers(0, 501));
    await expect(client().listCustomers()).rejects.toMatchObject(invalid);
  });
});

describe('bayi müşteri listesi: sayfalı cevap', () => {
  it('tek sayfalı nesneyi okur', async () => {
    const queries = serve(page(customers(0, 2)));
    await expect(client().listCustomers()).resolves.toEqual(customers(0, 2));
    expect(queries).toEqual([{}]);
  });

  it('boş tek sayfayı boş liste olarak döner', async () => {
    serve(page([]));
    await expect(client().listCustomers()).resolves.toEqual([]);
  });

  it('bütün sayfaları sırayla ister ve bütün müşterileri sırayla döner', async () => {
    const queries = serve(
      page(customers(0, 2), { has_more: true, page_size: 2 }),
      page(customers(2, 2), { has_more: true, offset: 2, page_size: 2 }),
      page(customers(4, 1), { offset: 4, page_size: 2 }),
    );
    await expect(client().listCustomers()).resolves.toEqual(customers(0, 5));
    expect(queries).toEqual([{}, { offset: '2', page_size: '2' }, { offset: '4', page_size: '2' }]);
  });

  it('tam 500 müşteriyi kabul eder', async () => {
    const requests = servePaged(500);
    await expect(client().listCustomers()).resolves.toHaveLength(500);
    expect(requests()).toBe(5);
  });

  it('500 müşteriden sonra devam eden listeyi yeni istek göndermeden reddeder', async () => {
    const requests = servePaged(501);
    await expect(client().listCustomers()).rejects.toMatchObject(invalid);
    expect(requests()).toBe(5);
  });

  it('son sayfa toplamı 500 üstüne çıkarırsa reddeder', async () => {
    servePaged(520, 80);
    await expect(client().listCustomers()).rejects.toMatchObject(invalid);
  });

  it('sayfalar arasında yinelenen müşteriyi reddeder', async () => {
    serve(
      page(customers(0, 2), { has_more: true, page_size: 2 }),
      page([customer(1), customer(2)], { offset: 2, page_size: 2 }),
    );
    await expect(client().listCustomers()).rejects.toMatchObject(invalid);
  });

  it('has_more doğru ama items boşsa döngüyü keser', async () => {
    const queries = serve(page([], { has_more: true }));
    await expect(client().listCustomers()).rejects.toMatchObject(invalid);
    expect(queries).toHaveLength(1);
  });

  it('istenenden farklı offset dönen sayfayı reddeder', async () => {
    const queries = serve(
      page(customers(0, 2), { has_more: true, page_size: 2 }),
      page(customers(2, 2), { has_more: true, offset: 0, page_size: 2 }),
    );
    await expect(client().listCustomers()).rejects.toMatchObject(invalid);
    expect(queries).toHaveLength(2);
  });

  it('sonraki sayfa eski liste biçiminde gelirse reddeder', async () => {
    serve(page(customers(0, 2), { has_more: true, page_size: 2 }), customers(2, 2));
    await expect(client().listCustomers()).rejects.toMatchObject(invalid);
  });

  it.each([
    ['items yok', { has_more: false, offset: 0, page_size: 50 }],
    ['items liste değil', page('musteri')],
    ['bozuk satır', page([{ customer_tenant: '' }])],
    ['has_more yok', { items: [], offset: 0, page_size: 50 }],
    ['has_more metin', page([], { has_more: 'false' })],
    ['offset metin', page([], { offset: '0' })],
    ['ilk offset sıfır değil', page(customers(0, 1), { offset: 50 })],
    ['page_size yok', { items: [], has_more: false, offset: 0 }],
    ['page_size sıfır', page([], { page_size: 0 })],
    ['page_size kesirli', page([], { page_size: 1.5 })],
    ['page_size 100 üstü', page([], { page_size: 101 })],
    ['items page_size üstü', page(customers(0, 3), { page_size: 2 })],
    ['boş cevap', null],
  ])('bozuk nesneyi reddeder: %s', async (_name, message) => {
    serve(message);
    await expect(client().listCustomers()).rejects.toMatchObject(invalid);
  });

  it('doğrulama hatalarında gerçek HTTP durumunu korur', async () => {
    const reply = (message: unknown) =>
      mockServer.use(http.get(LIST_URL, () => HttpResponse.json({ message }, { status: 206 })));
    reply(page(customers(0, 1), { offset: 50 }));
    await expect(client().listCustomers()).rejects.toMatchObject({ ...invalid, status: 206 });

    // The 500th customer arrives and the server still has more rows.
    mockServer.use(
      http.get(LIST_URL, ({ request }) => {
        const offset = Number(new URL(request.url).searchParams.get('offset') ?? 0);
        return HttpResponse.json(
          {
            message: page(customers(offset, 100), { has_more: true, offset, page_size: 100 }),
          },
          { status: 206 },
        );
      }),
    );
    await expect(client().listCustomers()).rejects.toMatchObject({ ...invalid, status: 206 });
  });

  it('sonraki sayfadaki sunucu hatasını iletir', async () => {
    let requests = 0;
    mockServer.use(
      http.get(LIST_URL, () => {
        requests += 1;
        return requests === 1
          ? HttpResponse.json({ message: page(customers(0, 1), { has_more: true, page_size: 1 }) })
          : HttpResponse.json({ exc_type: 'PermissionError' }, { status: 403 });
      }),
    );
    await expect(client().listCustomers()).rejects.toMatchObject({ kind: 'forbidden' });
  });

  it('iptal isteği sonraki sayfa isteğine de uygulanır', async () => {
    const controller = new AbortController();
    let requests = 0;
    mockServer.use(
      http.get(LIST_URL, async () => {
        requests += 1;
        if (requests === 1) {
          return HttpResponse.json({
            message: page(customers(0, 1), { has_more: true, page_size: 1 }),
          });
        }
        // The second page is in flight: abort it and answer late.
        controller.abort();
        await new Promise((resolve) => setTimeout(resolve, 20));
        return HttpResponse.json({ message: page(customers(1, 1), { offset: 1, page_size: 1 }) });
      }),
    );
    await expect(client().listCustomers({ signal: controller.signal })).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(requests).toBe(2);
  });
});
