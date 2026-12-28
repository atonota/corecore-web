// G-97 customisation client (AJA-2534). Written before the code.
// The client never writes to `Property Setter` via generic REST; writes go through server endpoints.
// The contract lives in the backend repository at `contracts/platform_core-customization.openapi.yaml`.
import { describe, expect, it, vi } from 'vitest';

import { ApiError, type ApiClient } from '@/api';
import { SAMPLE_CSRF_TOKEN } from '@/mocks/fixtures';
import { resetMockState } from '@/mocks/handlers';
import { mockServer } from '@/mocks/node';
import { applyMockScenario } from '@/mocks/scenarios';

import { createCustomizationClient } from './client';

type DocumentRequest = Parameters<ApiClient['requestDocument']>[0];

const METHOD = '/api/method/platform_core.api.customization.';

function fakeApi(reply: (request: DocumentRequest) => unknown) {
  const requests: DocumentRequest[] = [];
  const listed: unknown[][] = [];
  const api = {
    requestDocument: vi.fn(async (request: DocumentRequest) => {
      requests.push(request);
      const value = reply(request);
      if (value instanceof ApiError) return { ok: false as const, error: value, body: undefined };
      return { ok: true as const, status: 200, etag: undefined, body: { message: value } };
    }),
    listDocuments: vi.fn(async (...args: unknown[]) => {
      listed.push(args);
      return { data: [{ fieldname: 'custom_numara' }], hasNextPage: false };
    }),
  } as unknown as Pick<ApiClient, 'requestDocument' | 'listDocuments'>;
  return { api, requests, listed };
}

describe('alan özellikleri sunucu uçlarından geçer (kabul ölçütü 1)', () => {
  it('ad değişikliği set_field_property ucuna gider', async () => {
    const { api, requests } = fakeApi(() => ({
      doctype: 'Örnek Kayıt',
      fieldname: 'aciklama',
      property: 'label',
      value: 'Not',
    }));
    await createCustomizationClient(api).setFieldProperty(
      { doctype: 'Örnek Kayıt', fieldname: 'aciklama', property: 'label', value: 'Not' },
      {},
    );
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      method: 'POST',
      path: `${METHOD}set_field_property`,
      body: {
        doctype: 'Örnek Kayıt',
        fieldname: 'aciklama',
        property: 'label',
        property_value: 'Not',
      },
    });
  });

  it('gizleme de aynı uca 0 ya da 1 değeriyle gider', async () => {
    const { api, requests } = fakeApi(() => ({}));
    await createCustomizationClient(api).setFieldProperty(
      { doctype: 'Örnek Kayıt', fieldname: 'aciklama', property: 'hidden', value: true },
      {},
    );
    expect(requests[0]?.body).toEqual({
      doctype: 'Örnek Kayıt',
      fieldname: 'aciklama',
      property: 'hidden',
      property_value: 1,
    });
  });

  it('istemci hiçbir isteği Property Setter kayıt yoluna göndermez', async () => {
    const { api, requests } = fakeApi(() => ({}));
    const client = createCustomizationClient(api);
    await client.setFieldProperty(
      { doctype: 'Örnek Kayıt', fieldname: 'aciklama', property: 'hidden', value: false },
      {},
    );
    await client.removeFieldProperty(
      { doctype: 'Örnek Kayıt', fieldname: 'aciklama', property: 'label' },
      {},
    );
    for (const request of requests) {
      expect(request.path).not.toMatch(/Property(%20| )Setter/);
      expect(request.path.startsWith(METHOD)).toBe(true);
    }
  });

  it('başka özellik için istek sunucuya gitmez', async () => {
    const { api, requests } = fakeApi(() => ({}));
    await expect(
      createCustomizationClient(api).setFieldProperty(
        {
          doctype: 'Employee',
          fieldname: 'date_of_birth',
          property: 'permlevel' as 'label',
          value: '0',
        },
        {},
      ),
    ).rejects.toThrow();
    expect(requests).toEqual([]);
  });

  it('sunucunun 403 yanıtı yetki hatası olarak döner (kabul ölçütü 2)', async () => {
    const { api } = fakeApi(() => new ApiError({ kind: 'forbidden', status: 403 }));
    await expect(
      createCustomizationClient(api).setFieldProperty(
        { doctype: 'Örnek Kayıt', fieldname: 'title', property: 'hidden', value: true },
        {},
      ),
    ).rejects.toMatchObject({ kind: 'forbidden' });
  });

  it('alan durumu list_field_properties ucundan okunur', async () => {
    const { api, requests } = fakeApi(() => ({
      doctype: 'Örnek Kayıt',
      properties: [{ fieldname: 'aciklama', property: 'label', value: 'Not', locked: false }],
      fields: [
        {
          fieldname: 'title',
          label: 'Örnek başlık',
          fieldtype: 'Data',
          system: true,
          hidden_locked: true,
        },
      ],
    }));
    const state = await createCustomizationClient(api).listFieldProperties('Örnek Kayıt', {});
    expect(requests[0]).toMatchObject({
      method: 'GET',
      path: `${METHOD}list_field_properties`,
      query: { doctype: 'Örnek Kayıt' },
    });
    expect(state.fields.get('title')).toEqual({ system: true, hiddenLocked: true });
    expect(state.properties).toEqual([
      { fieldname: 'aciklama', property: 'label', value: 'Not', locked: false },
    ]);
  });
  it.each([
    [
      'alanın gizleme kilidi',
      { fields: [{ fieldname: 'custom_numara', system: false }], properties: [] },
    ],
    [
      'alanın sistem bilgisi',
      { fields: [{ fieldname: 'custom_numara', hidden_locked: false }], properties: [] },
    ],
    [
      'ad kaydının kilidi',
      {
        fields: [],
        properties: [{ fieldname: 'custom_numara', property: 'label', value: 'Numara' }],
      },
    ],
  ])('%s eksikse yanıt geçersiz sayılır', async (_name, body) => {
    // Missing lock flags are never treated as unlocked (ProPR finding, PR 33).
    const { api } = fakeApi(() => ({ doctype: 'Örnek Kayıt', ...body }));
    await expect(
      createCustomizationClient(api).listFieldProperties('Örnek Kayıt', {}),
    ).rejects.toBeTruthy();
  });

  it('menü sayfasının kilidi eksikse yanıt geçersiz sayılır', async () => {
    const { api } = fakeApi(() => ({
      workspaces: [{ name: 'HR', title: 'İnsan kaynakları', hidden: 0, sequence_id: 2 }],
    }));
    await expect(createCustomizationClient(api).listWorkspaces({})).rejects.toBeTruthy();
  });

  it('kilit bilgisi eksik yanıt geçersiz sayılır', async () => {
    // Without `properties`, the client could mistake a locked field for editable (ProPR finding, PR 33).
    const { api } = fakeApi(() => ({ doctype: 'Örnek Kayıt', fields: [] }));
    await expect(
      createCustomizationClient(api).listFieldProperties('Örnek Kayıt', {}),
    ).rejects.toBeTruthy();
  });

  it('kayıt bağdaştırıcısı seçili dili hata iletilerine taşır', async () => {
    const { api } = fakeApi(() => new ApiError({ kind: 'forbidden', status: 403 }));
    const enAdapter = createCustomizationClient(api).createAdapter('en');
    await expect(
      enAdapter.saveRecord({ doctype: 'Custom Field', data: { label: 'Extra' } }),
    ).rejects.toThrow(/do not have permission/i);
  });
});

describe('kiracının eklediği alanlar', () => {
  it('uygulamanın kurduğu alan sayılmaz (is_system_generated 0)', async () => {
    const { api, listed } = fakeApi(() => ({}));
    const names = await createCustomizationClient(api).listCustomFieldnames('Örnek Kayıt', {});
    expect(listed[0]?.[0]).toBe('Custom Field');
    expect(listed[0]?.[1]).toMatchObject({
      filters: { dt: 'Örnek Kayıt', is_system_generated: 0 },
    });
    expect([...names]).toEqual(['custom_numara']);
  });
});

/** Paged mock list that slices by `start` and `limit` like the server. */
function pagedApi(names: string[], field: 'name' | 'fieldname') {
  const queries: { start?: number; limit?: number; orderBy?: string }[] = [];
  const api = {
    requestDocument: vi.fn(),
    listDocuments: vi.fn(async (_doctype: string, query: (typeof queries)[number]) => {
      queries.push(query);
      const start = query.start ?? 0;
      const limit = query.limit ?? 20;
      return {
        data: names.slice(start, start + limit).map((value) => ({ [field]: value })),
        hasNextPage: start + limit < names.length,
      };
    }),
  } as unknown as Pick<ApiClient, 'requestDocument' | 'listDocuments'>;
  return { api, queries };
}

describe('listeler ilk 100 kayıtta durmaz (ProPR bulgusu, AJA-2492)', () => {
  const many = (prefix: string, count: number) =>
    Array.from({ length: count }, (_, index) => `${prefix}_${String(index + 1).padStart(3, '0')}`);

  it('101. belge türü de listeye girer', async () => {
    const { api, queries } = pagedApi(many('Tur', 101), 'name');
    const names = await createCustomizationClient(api).listDocTypes({});
    expect(names).toHaveLength(101);
    expect(names.at(-1)).toBe('Tur_101');
    expect(queries.map((query) => query.start ?? 0)).toEqual([0, 100]);
  });

  it('101. özel alan sistem alanı sayılmaz', async () => {
    const { api, queries } = pagedApi(many('custom', 250), 'fieldname');
    const names = await createCustomizationClient(api).listCustomFieldnames('Örnek Kayıt', {});
    expect(names.size).toBe(250);
    expect(names.has('custom_101')).toBe(true);
    expect(queries.map((query) => query.start ?? 0)).toEqual([0, 100, 200]);
    // Use a deterministic sort order so rows cannot shift between pages.
    expect(queries.every((query) => query.orderBy === 'name asc')).toBe(true);
  });

  it('tek sayfalık listede ikinci istek gitmez', async () => {
    const { api, queries } = pagedApi(many('Tur', 3), 'name');
    await createCustomizationClient(api).listDocTypes({});
    expect(queries).toHaveLength(1);
  });

  it('sunucu boş sayfa için "devamı var" derse okuma durur', async () => {
    const listDocuments = vi.fn(async () => ({ data: [], hasNextPage: true }));
    const api = { requestDocument: vi.fn(), listDocuments } as unknown as Pick<
      ApiClient,
      'requestDocument' | 'listDocuments'
    >;
    await expect(createCustomizationClient(api).listDocTypes({})).resolves.toEqual([]);
    expect(listDocuments).toHaveBeenCalledTimes(1);
  });
});

describe('kenar menüsü sunucu uçlarından geçer (kabul ölçütü 3)', () => {
  const row = {
    name: 'HR',
    title: 'İnsan kaynakları',
    module: 'HR',
    hidden: 1,
    sequence_id: 2,
    locked: 0,
  };

  it('liste list_workspaces ucundan okunur', async () => {
    const { api, requests } = fakeApi(() => ({ workspaces: [row] }));
    const rows = await createCustomizationClient(api).listWorkspaces({});
    expect(requests[0]).toMatchObject({ method: 'GET', path: `${METHOD}list_workspaces` });
    expect(rows).toEqual([
      { name: 'HR', title: 'İnsan kaynakları', hidden: true, sequence: 2, locked: false },
    ]);
  });

  it('kayıt yalnız gizlilik ve sıra değerini gönderir', async () => {
    const { api, requests } = fakeApi(() => row);
    await createCustomizationClient(api).setWorkspaceLayout(
      'HR',
      { hidden: false, sequence: 5 },
      {},
    );
    expect(requests[0]).toMatchObject({
      method: 'POST',
      path: `${METHOD}set_workspace_layout`,
      body: { workspace: 'HR', hidden: 0, sequence_id: 5 },
    });
    expect(Object.keys(requests[0]?.body as object).sort()).toEqual(
      ['hidden', 'sequence_id', 'workspace'].sort(),
    );
  });

  it('sıfırlama reset_workspace_layout ucuna gider', async () => {
    const { api, requests } = fakeApi(() => row);
    await createCustomizationClient(api).resetWorkspaceLayout('HR', {});
    expect(requests[0]).toMatchObject({
      method: 'POST',
      path: `${METHOD}reset_workspace_layout`,
      body: { workspace: 'HR' },
    });
  });

  it('istemci Workspace kayıt yoluna yazmaz', async () => {
    const { api, requests } = fakeApi(() => row);
    await createCustomizationClient(api).setWorkspaceLayout('HR', { hidden: true }, {});
    expect(requests.every((request) => !request.path.startsWith('/api/resource/'))).toBe(true);
  });
});

describe('sahte sunucu Custom Field uçlarında yönetici yetkisini denetler (SZ-12)', () => {
  it('Custom Field okuma yetkisi olmayan rol liste ve oluşturma uçlarından 403 alır', async () => {
    mockServer.listen({ onUnhandledFrame: 'error' });
    try {
      applyMockScenario('rol-tenant-admin-assistant');
      const listRes = await fetch('https://kiraci.example.test/api/v2/document/Custom%20Field');
      expect(listRes.status).toBe(403);
      const createRes = await fetch('https://kiraci.example.test/api/resource/Custom%20Field', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Frappe-CSRF-Token': SAMPLE_CSRF_TOKEN,
        },
        body: JSON.stringify({ dt: 'Örnek Kayıt', label: 'Ek', fieldtype: 'Data' }),
      });
      expect(createRes.status).toBe(403);
    } finally {
      mockServer.resetHandlers();
      resetMockState();
      mockServer.close();
    }
  });
});
