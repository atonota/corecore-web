import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import {
  SAMPLE_CSRF_TOKEN,
  SAMPLE_IDP_URL,
  SAMPLE_PRESS_URL,
  sampleInstallations,
} from '@/mocks/fixtures';
import { mockState, resetMockState } from '@/mocks/handlers';
import { mockServer } from '@/mocks/node';

import { createApiClient } from './client';
import type { ApiConfig } from './config';
import { createCsrfStore } from './csrf';
import { pressAccountDeletionUrl, readSiteManagerConfig } from './press';

const SITE = 'https://kiraci.example.test';

const config: ApiConfig = {
  siteUrl: SITE,
  credentials: 'same-origin',
  timeoutMs: 1_000,
  modelTimeoutMs: 2_000,
  idpUrl: SAMPLE_IDP_URL,
  idpRealm: 'platform',
  aiRoute: 'ornek-rota',
  csrfMetaName: 'csrf-token',
};

function api() {
  return createApiClient({ config, csrf: createCsrfStore(SAMPLE_CSRF_TOKEN) });
}

const requests: { method: string; url: URL; csrf: string | null }[] = [];
beforeAll(() => {
  mockServer.listen({ onUnhandledFrame: 'error' });
  mockServer.events.on('request:start', ({ request }) => {
    requests.push({
      method: request.method,
      url: new URL(request.url),
      csrf: request.headers.get('X-Frappe-CSRF-Token'),
    });
  });
});
afterEach(() => {
  // The panel calls no Press endpoint in any test. Press is reached only through a full-page redirect.
  expect(requests.filter((item) => item.url.origin === SAMPLE_PRESS_URL)).toEqual([]);
  mockServer.resetHandlers();
  resetMockState();
  requests.length = 0;
});
afterAll(() => mockServer.close());

describe('erişim açıklaması', () => {
  it('izin kararını ve nedenini okur', async () => {
    const result = await api().explainPermission({ doctype: 'Örnek Kayıt', name: 'ORNEK-0001' });
    expect(result).toMatchObject({ allowed: true, reason: 'allowed', ptype: 'read' });
    expect(requests.at(-1)?.url.pathname).toBe(
      '/api/method/platform_core.api.access.explain_permission',
    );
  });

  it('başka kaydın reddini tek nedenle döner', async () => {
    const result = await api().explainPermission({
      doctype: 'Örnek Kayıt',
      name: 'BASKASI',
      ptype: 'write',
    });
    expect(result).toMatchObject({ allowed: false, reason: 'not_permitted_or_missing', rules: [] });
  });

  it('başka kullanıcıyı sormak yetki reddidir', async () => {
    await expect(
      api().explainPermission({
        doctype: 'Örnek Kayıt',
        name: 'ORNEK-0001',
        user: 'baska@example.test',
      }),
    ).rejects.toMatchObject({ kind: 'forbidden' });
  });

  it('erişim özetini okur', async () => {
    const summary = await api().getAccessSummary('Örnek Kayıt');
    expect(summary).toMatchObject({ governed: true, operations: { read: ['own', 'team'] } });
  });

  it('bilinmeyen kapsam taşıyan özeti reddeder', async () => {
    mockServer.use(
      http.get('*/api/method/platform_core.api.access.get_access_summary', () =>
        HttpResponse.json({
          message: {
            doctype: 'Örnek Kayıt',
            governed: true,
            operations: {
              read: ['herkes'],
              write: [],
              create: [],
              delete: [],
              submit: [],
              cancel: [],
            },
          },
        }),
      ),
    );
    await expect(api().getAccessSummary('Örnek Kayıt')).rejects.toMatchObject({
      kind: 'invalid_response',
    });
  });
});

describe('cihaz kurulumları (oturumlar)', () => {
  it('kurulumları sayfa sayfa okur', async () => {
    const first = await api().listInstallations();
    expect(first.installations).toHaveLength(2);
    expect(first.nextAfter).toBe(sampleInstallations[1]?.installation_id);
    const sent = requests.at(-1);
    expect(sent?.url.pathname).toBe(
      '/api/method/platform_core.api.mobile_pwa.v1_list_installations',
    );
    expect(sent?.csrf).toBe(SAMPLE_CSRF_TOKEN);

    const second = await api().listInstallations(first.nextAfter ?? undefined);
    expect(second.installations.map((item) => item.installation_id)).toEqual([
      sampleInstallations[2]?.installation_id,
    ]);
    expect(second.nextAfter).toBeNull();
  });

  it('kurulumu iptal eder', async () => {
    const id = sampleInstallations[0]?.installation_id ?? '';
    await expect(api().revokeInstallation(id)).resolves.toEqual({ revoked: 1 });
    const page = await api().listInstallations();
    expect(page.installations.find((item) => item.installation_id === id)?.revoked).toBe(true);
  });

  it('kimliği UUID olmayan kurulum için istek göndermez', async () => {
    await expect(api().revokeInstallation('ORNEK')).rejects.toMatchObject({
      kind: 'invalid_request',
    });
    expect(requests).toHaveLength(0);
  });

  it('bilinmeyen kurulum not_found verir', async () => {
    await expect(
      api().revokeInstallation('99999999-0000-4000-8000-000000000001'),
    ).rejects.toMatchObject({ kind: 'not_found' });
  });

  it('PWA oturumu yoksa session_expired verir', async () => {
    mockState.signedIn = false;
    await expect(api().listInstallations()).rejects.toMatchObject({
      kind: 'session_expired',
      code: 'pwa_session_required',
    });
  });

  it('UUID olmayan sayfa anahtarı için istek göndermez', async () => {
    await expect(api().listInstallations('ORNEK')).rejects.toMatchObject({
      kind: 'invalid_request',
      code: 'invalid_uuid',
    });
    expect(requests).toHaveLength(0);
  });

  describe('sahte sunucu PWA isteğini sözleşmeye göre denetler', () => {
    const path = `${SITE}/api/method/platform_core.api.mobile_pwa.v1_list_installations`;
    const validHeaders = {
      'Content-Type': 'application/json',
      Origin: SITE,
      'X-Frappe-CSRF-Token': SAMPLE_CSRF_TOKEN,
      'X-Mobile-App-Version': '0.1.0',
      'X-Mobile-Contract-Version': '1',
    };

    async function send(headers: Record<string, string>, body: unknown = {}) {
      const response = await fetch(path, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });
      return { status: response.status, body: (await response.json()) as { code?: string } };
    }

    it('geçerli istek 200 alır', async () => {
      expect((await send(validHeaders)).status).toBe(200);
    });

    it('sürüm başlığı eksikse reddeder', async () => {
      const { 'X-Mobile-App-Version': _omit, ...headers } = validHeaders;
      expect(await send(headers)).toMatchObject({
        status: 400,
        body: { code: 'invalid_client_version' },
      });
    });

    it('sözleşme sürümü başlığı eksikse reddeder', async () => {
      const { 'X-Mobile-Contract-Version': _omit, ...headers } = validHeaders;
      expect(await send(headers)).toMatchObject({
        status: 400,
        body: { code: 'unsupported_contract_version' },
      });
    });

    it('farklı kökten gelen isteği reddeder', async () => {
      expect(await send({ ...validHeaders, Origin: 'https://kotu.example.test' })).toMatchObject({
        status: 403,
        body: { code: 'pwa_request_forbidden' },
      });
    });

    it('UUID olmayan sayfa anahtarını reddeder', async () => {
      expect(await send(validHeaders, { after: 'ORNEK' })).toMatchObject({
        status: 400,
        body: { code: 'invalid_uuid' },
      });
    });

    it('bilinmeyen gövde alanını reddeder', async () => {
      expect(await send(validHeaders, { sonraki: 'x' })).toMatchObject({
        status: 400,
        body: { code: 'invalid_request' },
      });
    });
  });

  it('bozuk kurulum kaydını reddeder', async () => {
    mockServer.use(
      http.post('*/api/method/platform_core.api.mobile_pwa.v1_list_installations', () =>
        HttpResponse.json({
          server_time: 1,
          message: {
            installations: [{ installation_id: 'x', scope: 'masaustu', revoked: false }],
            next_after: null,
          },
        }),
      ),
    );
    await expect(api().listInstallations()).rejects.toMatchObject({ kind: 'invalid_response' });
  });
});

describe('Press hesap silme sayfası', () => {
  it('Press ayarı yoksa adres yoktur', () => {
    expect(readSiteManagerConfig({})).toBeUndefined();
  });

  it('adres Press kökü ve /account-deletion yoludur', () => {
    const pressConfig = readSiteManagerConfig({ VITE_SITE_MANAGER_URL: `${SAMPLE_PRESS_URL}/` });
    expect(pressConfig).toEqual({ siteManagerUrl: SAMPLE_PRESS_URL });
    if (!pressConfig) return;
    expect(pressAccountDeletionUrl(pressConfig)).toBe(`${SAMPLE_PRESS_URL}/account-deletion`);
  });

  it.each([
    ['düz HTTP', 'http://press.example.test'],
    ['yol taşıyan kök', 'https://press.example.test/baska'],
    ['sorgu taşıyan kök', 'https://press.example.test/?x=1'],
    ['kullanıcı bilgisi taşıyan kök', 'https://kisi@press.example.test'],
    ['adres olmayan değer', 'press'],
    ['başka protokol', 'javascript:alert(1)'],
  ])('%s kabul edilmez', (_label, value) => {
    expect(() => readSiteManagerConfig({ VITE_SITE_MANAGER_URL: value })).toThrow(
      /VITE_SITE_MANAGER_URL/,
    );
  });

  it('yerel geliştirmede HTTP localhost kabul edilir', () => {
    expect(
      readSiteManagerConfig({ VITE_SITE_MANAGER_URL: 'http://localhost:8001', DEV: true }),
    ).toEqual({
      siteManagerUrl: 'http://localhost:8001',
    });
  });

  it('üretimde HTTP localhost kabul edilmez', () => {
    expect(() =>
      readSiteManagerConfig({ VITE_SITE_MANAGER_URL: 'http://localhost:8001', DEV: false }),
    ).toThrow(/VITE_SITE_MANAGER_URL/);
    expect(() => readSiteManagerConfig({ VITE_SITE_MANAGER_URL: 'http://localhost:8001' })).toThrow(
      /VITE_SITE_MANAGER_URL/,
    );
  });

  it('panel istemcisinde Press adresine giden metot yoktur', () => {
    const client = api() as Record<string, unknown>;
    expect(Object.keys(client).some((key) => /press|deletion/i.test(key))).toBe(false);
  });
});
