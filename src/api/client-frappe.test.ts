// @vitest-environment node
// The upload test parses the multipart body. jsdom File objects do not survive undici FormData parsing.
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { SAMPLE_CSRF_TOKEN, SAMPLE_IDP_URL } from '@/mocks/fixtures';
import { resetMockState } from '@/mocks/handlers';
import { mockServer } from '@/mocks/node';

import { createApiClient } from './client';
import type { ApiConfig } from './config';
import { createCsrfStore } from './csrf';

const SITE = 'https://kiraci.example.test';
const CSRF_PATH = `${SITE}/api/method/platform_core.api.auth.get_csrf_token`;
const UPLOAD_PATH = `${SITE}/api/method/upload_file`;
const FRESH = 'yeni-belirtec';

const config: ApiConfig = {
  siteUrl: SITE,
  credentials: 'same-origin',
  timeoutMs: 1_000,
  modelTimeoutMs: 2_000,
  idpUrl: SAMPLE_IDP_URL,
  idpRealm: 'platform',
  aiRoute: '',
  csrfMetaName: 'csrf-token',
};

function setup(token = SAMPLE_CSRF_TOKEN) {
  const csrf = createCsrfStore(token);
  return { api: createApiClient({ config, csrf }), csrf };
}

const csrfError = () => HttpResponse.json({ exc_type: 'CSRFTokenError' }, { status: 400 });

beforeAll(() => mockServer.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  mockServer.resetHandlers();
  resetMockState();
});
afterAll(() => mockServer.close());

describe('CSRFTokenError sonrası yenileme (G-68)', () => {
  it('belirteci yeniler ve yazan isteği bir kez yeniden dener', async () => {
    const tokens: (string | null)[] = [];
    let refreshes = 0;
    mockServer.use(
      http.get(CSRF_PATH, () => {
        refreshes += 1;
        return HttpResponse.json({ message: { csrf_token: FRESH } });
      }),
      http.post(`${SITE}/api/resource/ToDo`, ({ request }) => {
        const token = request.headers.get('X-Frappe-CSRF-Token');
        tokens.push(token);
        return token === FRESH ? HttpResponse.json({ data: { name: 'TD-1' } }) : csrfError();
      }),
    );
    const { api, csrf } = setup('eski-belirtec');

    const result = await api.requestDocument({
      method: 'POST',
      path: '/api/resource/ToDo',
      body: { description: 'x' },
    });

    expect(result).toMatchObject({ ok: true, body: { data: { name: 'TD-1' } } });
    expect(tokens).toEqual(['eski-belirtec', FRESH]);
    expect(refreshes).toBe(1);
    expect(csrf.get()).toBe(FRESH);
  });

  it('yenilemeden sonra da reddedilirse döngüye girmez ve csrf hatası verir', async () => {
    let posts = 0;
    mockServer.use(
      http.get(CSRF_PATH, () => HttpResponse.json({ message: { csrf_token: FRESH } })),
      http.post(`${SITE}/api/resource/ToDo`, () => {
        posts += 1;
        return csrfError();
      }),
    );
    const { api } = setup('eski-belirtec');

    const result = await api.requestDocument({
      method: 'POST',
      path: '/api/resource/ToDo',
      body: {},
    });

    expect(result).toMatchObject({ ok: false, error: { kind: 'csrf' } });
    expect(posts).toBe(2);
  });

  it('yenileme ucu başarısızsa ilk csrf hatasını verir', async () => {
    mockServer.use(
      http.get(CSRF_PATH, () => HttpResponse.json({ exc_type: 'Exception' }, { status: 500 })),
      http.post(`${SITE}/api/resource/ToDo`, () => csrfError()),
    );
    const { api, csrf } = setup('eski-belirtec');

    const result = await api.requestDocument({
      method: 'POST',
      path: '/api/resource/ToDo',
      body: {},
    });

    expect(result).toMatchObject({ ok: false, error: { kind: 'csrf' } });
    expect(csrf.get()).toBe('eski-belirtec');
  });
});

describe('dosya yükleme: upload_file (G-68)', () => {
  it('dosyayı çok parçalı form ile ve CSRF başlığıyla yükler', async () => {
    let seen: { token: string | null; fields: Record<string, string>; file?: File } | undefined;
    mockServer.use(
      http.post(UPLOAD_PATH, async ({ request }) => {
        const form = await request.formData();
        const fields: Record<string, string> = {};
        let file: File | undefined;
        form.forEach((value, key) => {
          if (typeof value === 'string') fields[key] = value;
          else file = value;
        });
        seen = {
          token: request.headers.get('X-Frappe-CSRF-Token'),
          fields,
          ...(file ? { file } : {}),
        };
        return HttpResponse.json({
          message: {
            name: 'f-1',
            file_name: 'ozet.csv',
            file_url: '/private/files/ozet.csv',
            is_private: 1,
          },
        });
      }),
    );
    const { api } = setup();
    const file = new File(['a,b\n1,2\n'], 'ozet.csv', { type: 'text/csv' });

    const result = await api.uploadFile({
      file,
      isPrivate: true,
      doctype: 'Data Import',
      docname: 'DI-1',
      fieldname: 'import_file',
    });

    expect(result).toEqual({
      name: 'f-1',
      file_name: 'ozet.csv',
      file_url: '/private/files/ozet.csv',
      is_private: 1,
    });
    expect(seen?.token).toBe(SAMPLE_CSRF_TOKEN);
    expect(seen?.fields).toEqual({
      is_private: '1',
      doctype: 'Data Import',
      docname: 'DI-1',
      fieldname: 'import_file',
    });
    expect(seen?.file?.name).toBe('ozet.csv');
    expect(await seen?.file?.text()).toBe('a,b\n1,2\n');
  });

  it('yükleme CSRFTokenError alırsa belirteci yenileyip bir kez yeniden dener', async () => {
    const tokens: (string | null)[] = [];
    mockServer.use(
      http.get(CSRF_PATH, () => HttpResponse.json({ message: { csrf_token: FRESH } })),
      http.post(UPLOAD_PATH, ({ request }) => {
        const token = request.headers.get('X-Frappe-CSRF-Token');
        tokens.push(token);
        return token === FRESH
          ? HttpResponse.json({ message: { name: 'f-2', file_url: '/files/a.txt' } })
          : csrfError();
      }),
    );
    const { api } = setup('eski-belirtec');

    const result = await api.uploadFile({ file: new File(['x'], 'a.txt') });

    expect(result).toMatchObject({ name: 'f-2', file_url: '/files/a.txt' });
    expect(tokens).toEqual(['eski-belirtec', FRESH]);
  });

  it('doğrulama hatasını ortak hata türüne çevirir', async () => {
    mockServer.use(
      http.post(UPLOAD_PATH, () =>
        HttpResponse.json({ exc_type: 'ValidationError' }, { status: 417 }),
      ),
    );
    const { api } = setup();

    await expect(api.uploadFile({ file: new File(['x'], 'a.exe') })).rejects.toMatchObject({
      kind: 'invalid_request',
      code: 'ValidationError',
    });
  });

  it('şemaya uymayan yanıtı reddeder', async () => {
    mockServer.use(http.post(UPLOAD_PATH, () => HttpResponse.json({ message: { name: 1 } })));
    const { api } = setup();

    await expect(api.uploadFile({ file: new File(['x'], 'a.txt') })).rejects.toMatchObject({
      kind: 'invalid_response',
    });
  });
});
