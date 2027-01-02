import { render, screen } from '@testing-library/react';
import { createElement, Suspense } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ApiError, type TranslationReportRequest } from '@/api';
import { sampleDocTypeMeta as sampleMeta } from '@/mocks/fixtures';
import { navFromSidebars } from '@/shell/nav';

vi.mock('./RecordRoute', () => ({
  default: (props: { api: unknown; doctype: string; name: string }) =>
    createElement('p', null, `${props.doctype}|${props.name}|${String(props.api === recordApi)}`),
}));

const recordApi = { listDocuments: vi.fn(), getDocType: vi.fn(), requestDocument: vi.fn() };

import {
  createShellViewData,
  doctypeFromSlug,
  loadShellAccount,
  loadUserLocale,
  moduleSlug,
  saveUserLanguage,
} from './view-data';

it('CW-P20: bildirim yardım sözleşmesinin ucuna gider; ret hatası forma döner', async () => {
  const report = {
    source_text: 'On',
    language: 'tr-TR',
    suggestion: 'Açık',
    context: 'controls.switch.status.on|2|/',
  } satisfies TranslationReportRequest;
  const reportTranslation = vi
    .fn()
    .mockResolvedValueOnce({ name: 'PTR-00001', status: 'Open', created: false });
  const help = createShellViewData({ reportTranslation } as never).help!;
  const signal = new AbortController().signal;
  await expect(help.reportTranslation!(report, signal)).resolves.toEqual({ created: false });
  expect(reportTranslation).toHaveBeenCalledWith(report, { signal });
  const error = new ApiError({ kind: 'forbidden', status: 403 });
  reportTranslation.mockRejectedValueOnce(error);
  await expect(help.reportTranslation!(report, signal)).rejects.toBe(error);
});

it('CW-P20: biçim tercihleri ve çeviri izinleri aynı oturumda okunur', async () => {
  const getBootstrap = vi.fn().mockResolvedValue({
    user: { name: 'test', language: 'en' },
    formatting: { time_zone: 'UTC', currency: 'GBP' },
    locale: { language_tag: 'en-GB', formatting_preferences: { fw: 'sun' } },
    missing_key_report: true,
  });
  expect(await loadUserLocale({ getBootstrap }, 'test')).toMatchObject({
    preferences: { firstDay: 'sun' },
    missingKeyReport: true,
  });
});

describe('doctypeFromSlug', () => {
  it('adres parçasını DocType adına çevirir', () => {
    expect(doctypeFromSlug('sales-invoice')).toBe('Sales Invoice');
    expect(doctypeFromSlug('user')).toBe('User');
    expect(doctypeFromSlug('Leave%20Application')).toBe('Leave Application');
  });
});

describe('createShellViewData', () => {
  it('kayıt rotasını kayıt görünümüne bağlar', () => {
    const data = createShellViewData({ listDocuments: vi.fn(), getDocType: vi.fn() } as never);
    expect(data.record?.Component).toBeDefined();
  });

  it('kayıt rotasına oturumun ortak API istemcisini verir (inceleme 2, Ö3)', async () => {
    const data = createShellViewData(recordApi as never);
    const Record = data.record?.Component;
    if (!Record) throw new Error('kayıt bağlantısı yok');
    render(
      createElement(
        Suspense,
        { fallback: null },
        createElement(Record, { module: 'ornek', doctype: 'örnek-kayıt', name: 'ORNEK-0001' }),
      ),
    );
    expect(await screen.findByText('örnek-kayıt|ORNEK-0001|true')).toBeInTheDocument();
  });

  it('liste isteğini API v2 sorgusuna çevirir', async () => {
    const listDocuments = vi.fn().mockResolvedValue({ data: [{ name: 'A' }], hasNextPage: true });
    const data = createShellViewData({ listDocuments, getDocType: vi.fn() } as never);
    const signal = new AbortController().signal;
    const page = await data.collection?.source.list(
      {
        doctype: 'User',
        fields: ['name', 'full_name'],
        filters: [['enabled', '=', '1']],
        order_by: 'modified desc',
        limit_start: 20,
        limit_page_length: 20,
      },
      signal,
    );
    expect(listDocuments).toHaveBeenCalledWith(
      'User',
      {
        fields: ['name', 'full_name'],
        filters: [['enabled', '=', '1']],
        orderBy: 'modified desc',
        start: 20,
        limit: 20,
      },
      { signal },
    );
    expect(page).toEqual({ data: [{ name: 'A' }], hasNextPage: true });
  });

  it('liste başlığı DocType adını gösterir, "Kayıtlar" yazmaz', async () => {
    const getDocType = vi.fn().mockResolvedValue({ status: 'fresh', meta: sampleMeta });
    const data = createShellViewData({ listDocuments: vi.fn(), getDocType } as never);
    const definition = await data.collection?.loadDefinition(
      { module: 'ornek', doctype: encodeURIComponent('örnek-kayıt') },
      new AbortController().signal,
    );
    expect(definition?.label).toBe('Örnek Kayıt');
  });

  it('tanım gelmeden de sayfa başlığını adresten verir', () => {
    const data = createShellViewData({ listDocuments: vi.fn(), getDocType: vi.fn() } as never);
    expect(data.collection?.title?.({ module: 'satis', doctype: 'teklif' })).toBe('Teklif');
    expect(data.collection?.title?.({ module: 'm', doctype: 'sales-invoice' })).toBe(
      'Sales Invoice',
    );
  });

  it('tanımı sunucunun DocType bilgisinden kurar', async () => {
    const getDocType = vi.fn().mockResolvedValue({ status: 'not_modified' });
    const data = createShellViewData({ listDocuments: vi.fn(), getDocType } as never);
    await expect(
      data.collection?.loadDefinition(
        { module: 'core', doctype: 'user' },
        new AbortController().signal,
      ),
    ).rejects.toThrow();
    expect(getDocType).toHaveBeenCalledWith('User', undefined, expect.objectContaining({}));
  });
});

describe('kayıtlı görünüm (G-70)', () => {
  it('kişinin görünümlerini sunucudan okur', async () => {
    const requestDocument = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      body: {
        message: {
          views: [{ id: 'v1', label: 'Açıklar', query: { filter: 'status', value: 'Open' } }],
        },
      },
    });
    const data = createShellViewData({ requestDocument } as never);
    const signal = new AbortController().signal;
    const views = await data.collection?.loadSavedViews?.('ToDo', signal);
    expect(requestDocument).toHaveBeenCalledWith({
      method: 'GET',
      path: '/api/method/platform_core.api.list_view.get_saved_views',
      query: { doctype: 'ToDo' },
      signal,
    });
    expect(views).toEqual([
      { id: 'v1', label: 'Açıklar', query: { filter: 'status', value: 'Open' } },
    ]);
  });
});

describe('görünüm kaydetme (CW-P168)', () => {
  it('görünümü tek yazımla adlandırır ve yanıtı ortak okuyucuyla okur', async () => {
    const stored = { id: 'v1', label: 'Açıklar', query: { filter: 'status', value: 'Open' } };
    // `group` is not a part of the contract. The shared reader drops it.
    const sent = { ...stored, query: { ...stored.query, group: 'x' } };
    const requestDocument = vi
      .fn()
      .mockResolvedValue({ ok: true, status: 200, body: { message: { views: [sent] } } });
    const data = createShellViewData({ requestDocument } as never);
    const signal = new AbortController().signal;
    const view = { label: '  Açıklar ', query: { filter: 'status', value: 'Open' } };
    const views = await data.collection?.saveSavedView?.('ToDo', view, signal);
    expect(requestDocument).toHaveBeenCalledTimes(1);
    expect(requestDocument).toHaveBeenCalledWith({
      method: 'POST',
      path: '/api/method/platform_core.api.list_view.save_saved_view',
      body: { doctype: 'ToDo', view: { label: 'Açıklar', query: view.query } },
      signal,
    });
    expect(views).toEqual([stored]);
  });
});

describe('menü verisi (navigation)', () => {
  const sidebar = (name: string, data: Record<string, unknown>) => ({ name, data });

  it('açılış verisindeki sidebar satırlarından yalnız DocType bağlantılarını alır', async () => {
    const getBootstrap = vi.fn().mockResolvedValue({
      sidebars: [
        sidebar('Satış', {
          label: 'Satış',
          module: 'Selling',
          items: [
            { label: 'Teklifler', link_type: 'DocType', link_to: 'Quotation' },
            { label: 'Rapor', link_type: 'Report', link_to: 'Sales Register' },
            { label: 'Gizli', link_type: 'DocType', link_to: 'Customer', hidden: 1 },
            { label: null, link_type: 'DocType', link_to: 'Sales Order' },
            // A name that cannot be converted back from the URL is left out of the menu: clicking it would open another type.
            { label: 'Fiyat', link_type: 'DocType', link_to: 'Item-Price' },
            { label: 'Ayraç', type: 'Section Break' },
          ],
        }),
        sidebar('Boş', { label: 'Boş', items: [{ link_type: 'Workspace', link_to: 'Boş' }] }),
      ],
    });
    const data = createShellViewData({
      listDocuments: vi.fn(),
      getDocType: vi.fn(),
      getBootstrap,
    } as never);
    const signal = new AbortController().signal;
    await expect(data.navigation?.loadSidebars(signal)).resolves.toEqual([
      {
        id: 'Satış',
        label: 'Satış',
        module: 'selling',
        links: [
          { label: 'Teklifler', doctype: 'Quotation' },
          { label: 'Sales Order', doctype: 'Sales Order' },
        ],
      },
    ]);
    expect(getBootstrap).toHaveBeenCalledWith({ signal });
  });

  // G-132: The module name is lowercased independently of locale. The Turkish rule would turn "I" into a dotless i (U+0131).
  it('"I" ile başlayan modül adını "i" ile başlayan adrese çevirir', () => {
    expect(moduleSlug('Integrations')).toBe('integrations');
    expect(moduleSlug('Item Info')).toBe('item-info');
    expect(moduleSlug('Selling')).toBe('selling');
  });

  it('Entegrasyonlar grubunun adresinde noktasız ı yoktur, görünen ad değişmez', async () => {
    const getBootstrap = vi.fn().mockResolvedValue({
      sidebars: [
        sidebar('Integrations', {
          label: 'Entegrasyonlar',
          module: 'Integrations',
          items: [{ label: 'Bağlı Uyulamalar', link_type: 'DocType', link_to: 'Connected App' }],
        }),
      ],
    });
    const data = createShellViewData({ getBootstrap } as never);
    const sidebars = await data.navigation?.loadSidebars(new AbortController().signal);
    expect(sidebars).toEqual([
      {
        id: 'Integrations',
        label: 'Entegrasyonlar',
        module: 'integrations',
        links: [{ label: 'Bağlı Uyulamalar', doctype: 'Connected App' }],
      },
    ]);
    const [group] = navFromSidebars(sidebars ?? []);
    expect(group?.label).toBe('Entegrasyonlar');
    expect(group?.children[0]?.label).toBe('Bağlı Uyulamalar');
    expect(group?.children[0]?.to).toBe('/integrations/Connected%20App');
    expect(group?.children[0]?.to).not.toMatch(/%C4%B1|ı/);
  });

  // G-94: The menu follows the installed apps. A sidebar of an app that is not installed does not enter the menu.
  it('kurulu olmayan uygulamanın grubunu menüye almaz, uygulama kurulunca grup gelir (G-94)', async () => {
    const sidebars = [
      sidebar('Satış', {
        app: 'erpnext',
        module: 'Selling',
        items: [{ label: 'Teklifler', link_type: 'DocType', link_to: 'Quotation' }],
      }),
      sidebar('İK', {
        app: 'hrms',
        module: 'HR',
        items: [{ label: 'İzinler', link_type: 'DocType', link_to: 'Leave Application' }],
      }),
    ];
    const load = async (installed_apps: string[]) => {
      const getBootstrap = vi.fn().mockResolvedValue({ installed_apps, sidebars });
      const data = createShellViewData({ getBootstrap } as never);
      const groups = await data.navigation?.loadSidebars(new AbortController().signal);
      return (groups ?? []).map((g) => g.id);
    };
    await expect(load(['frappe', 'erpnext'])).resolves.toEqual(['Satış']);
    await expect(load(['frappe', 'erpnext', 'hrms'])).resolves.toEqual(['Satış', 'İK']);
  });

  it('uygulama adı olmayan grup kurulu uygulama listesinden etkilenmez (G-94)', async () => {
    const getBootstrap = vi.fn().mockResolvedValue({
      installed_apps: ['frappe'],
      sidebars: [
        sidebar('Ayarlar', {
          module: 'Setup',
          items: [{ label: 'Kullanıcılar', link_type: 'DocType', link_to: 'User' }],
        }),
      ],
    });
    const data = createShellViewData({ getBootstrap } as never);
    const groups = await data.navigation?.loadSidebars(new AbortController().signal);
    expect(groups?.map((g) => g.id)).toEqual(['Ayarlar']);
  });

  it('sahte sunucunun açılış verisinde sidebar yoksa menüye grup eklemez', async () => {
    const getBootstrap = vi.fn().mockResolvedValue({ sidebars: [] });
    const data = createShellViewData({ getBootstrap } as never);
    await expect(data.navigation?.loadSidebars(new AbortController().signal)).resolves.toEqual([]);
  });

  it('sunucu isteği reddederse (403) uydurma grup göstermez', async () => {
    const getBootstrap = vi
      .fn()
      .mockRejectedValue(new ApiError({ kind: 'forbidden', status: 403 }));
    const data = createShellViewData({ getBootstrap } as never);
    await expect(data.navigation?.loadSidebars(new AbortController().signal)).resolves.toEqual([]);
  });
});

describe('display names outside the menu (`doctype_names`)', () => {
  const namesOf = async (bootstrap: object) => {
    const data = createShellViewData({
      getBootstrap: vi.fn().mockResolvedValue({ sidebars: [], ...bootstrap }),
    } as never);
    const onTypeNames = vi.fn();
    await data.navigation?.loadSidebars(new AbortController().signal, onTypeNames);
    expect(onTypeNames).toHaveBeenCalledTimes(1);
    return onTypeNames.mock.calls[0]?.[0] as unknown;
  };

  it('passes the server names on', async () => {
    await expect(namesOf({ doctype_names: { 'PLT Quota': ' Kota ' } })).resolves.toEqual({
      'PLT Quota': 'Kota',
    });
  });

  it.each([
    ['missing', {}],
    ['null', { doctype_names: null }],
    ['a list', { doctype_names: ['Kota'] }],
    ['a text', { doctype_names: 'Kota' }],
    ['a map without texts', { doctype_names: { A: 1, B: null, C: '', D: { x: 'y' } } }],
  ])('reads no name when the field is %s', async (_case, bootstrap) => {
    await expect(namesOf(bootstrap)).resolves.toEqual({});
  });

  it('keeps the name of a link that the menu drops', async () => {
    const items = [{ label: 'Müşteri', link_type: 'DocType', link_to: 'Customer', hidden: 1 }];
    await expect(
      namesOf({ sidebars: [{ name: 'Satış', data: { module: 'Selling', items } }] }),
    ).resolves.toEqual({ Customer: 'Müşteri' });
  });

  it('reports no names when the server refuses the request', async () => {
    const getBootstrap = vi
      .fn()
      .mockRejectedValue(new ApiError({ kind: 'forbidden', status: 403 }));
    const onTypeNames = vi.fn();
    await createShellViewData({ getBootstrap } as never).navigation?.loadSidebars(
      new AbortController().signal,
      onTypeNames,
    );
    expect(onTypeNames).toHaveBeenCalledWith(null);
  });
});

// G-94: Only an explicit refusal from the server is an answer. Any other failure is not.
// The shell must be able to tell such a failure apart from an empty menu or an empty permission set.
// Example: a 500 or a 429 reply says nothing about what the user may open.
describe('başarısız istek boş yanıt sayılmaz (G-94)', () => {
  const failures = [
    ['network', 0],
    ['timeout', 0],
    ['unavailable', 503],
    ['unknown', 500],
    ['rate_limited', 429],
    ['session_expired', 401],
    ['invalid_response', 200],
  ] as const;

  it.each(failures)(
    'menü isteği "%s" (%i) hatasıyla düşerse hata iletilir',
    async (kind, status) => {
      const error = new ApiError({ kind, status });
      const data = createShellViewData({ getBootstrap: vi.fn().mockRejectedValue(error) } as never);
      await expect(data.navigation?.loadSidebars(new AbortController().signal)).rejects.toBe(error);
    },
  );

  it('menü isteği bilinmeyen bir hatayla düşerse hata iletilir', async () => {
    const error = new Error('beklenmeyen');
    const data = createShellViewData({ getBootstrap: vi.fn().mockRejectedValue(error) } as never);
    await expect(data.navigation?.loadSidebars(new AbortController().signal)).rejects.toBe(error);
  });

  it.each(failures)(
    'yetki sorgusu "%s" (%i) hatasıyla düşerse hata iletilir, izin kümesi boş dönmez',
    async (kind, status) => {
      const error = new ApiError({ kind, status });
      const getDocType = vi.fn((doctype: string) =>
        doctype === 'Leave Application'
          ? Promise.resolve({ status: 'fresh', meta: sampleMeta })
          : Promise.reject(error),
      );
      const data = createShellViewData({ getDocType } as never);
      await expect(
        data.navigation?.loadReadable?.(
          ['Leave Application', 'PLT AI API'],
          new AbortController().signal,
        ),
      ).rejects.toBe(error);
    },
  );

  it('yetki sorgusu ağ hatasıyla düşerse hata iletilir, izin kümesi boş dönmez', async () => {
    const error = new ApiError({ kind: 'network', status: 0 });
    const getDocType = vi.fn((doctype: string) =>
      doctype === 'Leave Application'
        ? Promise.resolve({ status: 'fresh', meta: sampleMeta })
        : Promise.reject(error),
    );
    const data = createShellViewData({ getDocType } as never);
    await expect(
      data.navigation?.loadReadable?.(
        ['Leave Application', 'PLT AI API'],
        new AbortController().signal,
      ),
    ).rejects.toBe(error);
  });

  it('yetki sorgusu 403 dönerse tür okunamaz sayılır, hata iletilmez', async () => {
    const getDocType = vi.fn().mockRejectedValue(new ApiError({ kind: 'forbidden', status: 403 }));
    const data = createShellViewData({ getDocType } as never);
    await expect(
      data.navigation?.loadReadable?.(['PLT AI API'], new AbortController().signal),
    ).resolves.toEqual(new Set());
  });
});

describe('menü yetkisi (G-94)', () => {
  it('sunucunun okumaya izin verdiği DocType adlarını döner', async () => {
    const getDocType = vi.fn((doctype: string) =>
      doctype === 'Leave Application'
        ? Promise.resolve({ status: 'fresh', meta: sampleMeta })
        : Promise.reject(new ApiError({ kind: 'forbidden', status: 403 })),
    );
    const data = createShellViewData({ getDocType } as never);
    const signal = new AbortController().signal;
    const readable = await data.navigation?.loadReadable?.(
      ['Leave Application', 'PLT AI API'],
      signal,
    );
    expect(readable).toEqual(new Set(['Leave Application']));
    expect(getDocType).toHaveBeenCalledWith('Leave Application', undefined, { signal });
    expect(getDocType).toHaveBeenCalledWith('PLT AI API', undefined, { signal });
  });

  it('tür sunucuda yoksa (404) okunabilir sayılmaz', async () => {
    const getDocType = vi.fn().mockRejectedValue(new ApiError({ kind: 'not_found', status: 404 }));
    const data = createShellViewData({ getDocType } as never);
    await expect(
      data.navigation?.loadReadable?.(['Leave Application'], new AbortController().signal),
    ).resolves.toEqual(new Set());
  });
});

describe('bayi hesabını tanıma (AJA-945, G-169, G-170)', () => {
  const PATH = '/api/method/platform_core.api.reseller.list_customers';
  const kindWith = (requestDocument: (...args: never[]) => unknown) =>
    createShellViewData({ requestDocument } as never).navigation?.loadAccountKind?.(
      new AbortController().signal,
    );

  it('müşteri listesi ucu 200 dönerse hesap bayi hesabıdır', async () => {
    const requestDocument = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      etag: undefined,
      body: { message: [{ customer_tenant: 'musteri-a.example.test' }] },
    });
    await expect(kindWith(requestDocument)).resolves.toBe('reseller');
    expect(requestDocument).toHaveBeenCalledWith(
      expect.objectContaining({ method: 'GET', path: PATH, signal: expect.any(AbortSignal) }),
    );
  });

  it('boş müşteri listesi de bayi hesabı sayılır', async () => {
    const requestDocument = vi
      .fn()
      .mockResolvedValue({ ok: true, status: 200, etag: undefined, body: { message: [] } });
    await expect(kindWith(requestDocument)).resolves.toBe('reseller');
  });

  it('uç 403 dönerse hesap bayi hesabı değildir', async () => {
    const error = new ApiError({ kind: 'forbidden', status: 403 });
    const requestDocument = vi.fn().mockResolvedValue({ ok: false, error, body: undefined });
    await expect(kindWith(requestDocument)).resolves.toBe('tenant');
  });

  it('başka bir hata gelirse karar verilmez ve hata iletilir', async () => {
    const error = new ApiError({ kind: 'unavailable', status: 500 });
    const requestDocument = vi.fn().mockResolvedValue({ ok: false, error, body: undefined });
    await expect(kindWith(requestDocument)).rejects.toBe(error);
  });

  it('ağ hatası da karar vermez', async () => {
    const requestDocument = vi.fn().mockRejectedValue(new Error('ağ'));
    await expect(kindWith(requestDocument)).rejects.toThrow('ağ');
  });
});

describe('saveUserLanguage: dil seçimi profile yazılır (AJA-1772)', () => {
  it('seçilen dil kullanıcı kaydına hedef durum olarak yazılır', async () => {
    const requestDocument = vi
      .fn()
      .mockResolvedValue({ ok: true, status: 200, etag: undefined, body: { data: {} } });
    const signal = new AbortController().signal;
    await saveUserLanguage({ requestDocument }, 'kisi@example.test', 'tr-TR', signal);
    expect(requestDocument).toHaveBeenCalledTimes(1);
    expect(requestDocument).toHaveBeenCalledWith({
      method: 'PUT',
      path: '/api/v2/document/User/kisi%40example.test',
      body: { language: 'tr-TR' },
      signal,
    });
  });

  it('sunucu reddederse hata iletilir', async () => {
    const error = new ApiError({ kind: 'forbidden', status: 403 });
    const requestDocument = vi.fn().mockResolvedValue({ ok: false, error, body: undefined });
    await expect(
      saveUserLanguage(
        { requestDocument },
        'kisi@example.test',
        'tr-TR',
        new AbortController().signal,
      ),
    ).rejects.toBe(error);
  });
});

describe('loadShellAccount', () => {
  it('görünen adı açılış verisinden alır', async () => {
    const getBootstrap = vi
      .fn()
      .mockResolvedValue({ user: { name: 'a@example.test', full_name: 'Ada Kaya' } });
    await expect(loadShellAccount({ getBootstrap } as never, 'a@example.test')).resolves.toEqual({
      user: 'a@example.test',
      fullName: 'Ada Kaya',
    });
  });

  it('açılış verisi başka kullanıcıya aitse adı kullanmaz', async () => {
    const getBootstrap = vi
      .fn()
      .mockResolvedValue({ user: { name: 'b@example.test', full_name: 'Başka' } });
    await expect(loadShellAccount({ getBootstrap } as never, 'a@example.test')).resolves.toEqual({
      user: 'a@example.test',
    });
  });

  it('istek başarısızsa yalnız kullanıcı kimliğini döner', async () => {
    const getBootstrap = vi.fn().mockRejectedValue(new Error('ağ'));
    await expect(loadShellAccount({ getBootstrap } as never, 'a@example.test')).resolves.toEqual({
      user: 'a@example.test',
    });
  });
});

/** MVP audit: the workspace switcher shows the session's site, not a sample company. */
describe('workspaceFromSite', () => {
  it('site adresinin alan adını tek çalışma alanı yapar', async () => {
    const { workspaceFromSite } = await import('./view-data');
    expect(workspaceFromSite('https://acme.example.test')).toEqual({
      items: [{ id: 'acme.example.test', name: 'acme.example.test' }],
      current: 'acme.example.test',
    });
  });

  it('adres çözülemezse veri vermez; seçici yalnız logoyu gösterir', async () => {
    const { workspaceFromSite } = await import('./view-data');
    expect(workspaceFromSite('')).toBeUndefined();
    expect(workspaceFromSite('bozuk adres')).toBeUndefined();
  });
});

describe('createShellViewData yardım bağlantısı (G-138)', () => {
  const links = { tour_url: '/tur', doc_url: null, support_url: 'https://d.example.test/' };
  const fieldAnswer = (source: string) => ({
    doctype: 'Örnek Kayıt',
    fieldname: 'title',
    source,
    topic: null,
    title: null,
    content: source === 'none' || source === 'unavailable' ? null : 'Metin.',
    message: null,
    actions: [],
    ...links,
  });

  it('alan yardımını istemciye iletir ve metni ile bağlantıları döner', async () => {
    const getFieldHelp = vi.fn(async () => fieldAnswer('tenant'));
    const data = createShellViewData({ getFieldHelp } as never);
    const signal = new AbortController().signal;
    await expect(
      data.help?.loadField({ doctype: 'Örnek Kayıt', fieldname: 'title' }, signal),
    ).resolves.toEqual({ title: null, content: 'Metin.', ...links });
    expect(getFieldHelp).toHaveBeenCalledWith(
      { doctype: 'Örnek Kayıt', fieldname: 'title' },
      { signal },
    );
  });

  it('alan okunamıyorsa (unavailable) null döner', async () => {
    const data = createShellViewData({
      getFieldHelp: vi.fn(async () => fieldAnswer('unavailable')),
    } as never);
    await expect(
      data.help?.loadField({ doctype: 'X', fieldname: 'y' }, new AbortController().signal),
    ).resolves.toBeNull();
  });

  // AJA-6426: with no help (none) the server returns the "request help" action. The panel shows this action.
  it('yardım yoksa (none) metinsiz yanıt ve "yardım iste" işlemi döner', async () => {
    const data = createShellViewData({
      getFieldHelp: vi.fn(async () => ({
        ...fieldAnswer('none'),
        message: 'No help is available for this field.',
        actions: ['request_help'],
        tour_url: null,
        doc_url: null,
        support_url: null,
      })),
    } as never);
    await expect(
      data.help?.loadField({ doctype: 'X', fieldname: 'y' }, new AbortController().signal),
    ).resolves.toEqual({
      title: null,
      content: null,
      tour_url: null,
      doc_url: null,
      support_url: null,
      requestHelp: true,
    });
  });

  it('bileşen yardımını component_id ile okur; yoksa null döner', async () => {
    const getComponentHelp = vi
      .fn()
      .mockResolvedValueOnce({
        component_id: 'record-form',
        source: 'app',
        topic: 'HT-1',
        title: 'Kayıt formu',
        content: 'Metin.',
        message: null,
        actions: [],
        ...links,
      })
      .mockResolvedValueOnce(null);
    const data = createShellViewData({ getComponentHelp } as never);
    const signal = new AbortController().signal;
    await expect(data.help?.loadComponent('record-form', signal)).resolves.toEqual({
      title: 'Kayıt formu',
      content: 'Metin.',
      ...links,
    });
    expect(getComponentHelp).toHaveBeenCalledWith('record-form', { signal });
    await expect(data.help?.loadComponent('yok', signal)).resolves.toBeNull();
  });
});

describe('loadUserLocale ülke çözümlemesi (CW-P18)', () => {
  const baseBootstrap = {
    formatting: {
      currency: 'TRY',
      number_format: '#.###,##',
      rounding_method: "Banker's Rounding",
      time_zone: 'Europe/Istanbul',
      date_format: 'dd.mm.yyyy',
      time_format: 'HH:mm',
      first_day_of_the_week: 'Monday',
      tzdb_version: null,
    },
    installed_apps: ['frappe'],
    languages: [
      { code: 'en', name: 'English' },
      { code: 'tr', name: 'Türkçe' },
    ],
    meta_hash: 'b'.repeat(64),
    perm_version: 'c'.repeat(64),
    sidebars: [],
    terms: { language: 'en', overrides: [], version: 'f'.repeat(64) },
    user: {
      full_name: 'Örnek Kişi',
      language: 'en-GB',
      name: 'kisi@example.test',
      roles: ['Employee'],
    },
    workspaces: [],
  };

  it('arayüz dili en-GB olsa da country_code değerini kullanıcı ya da şirket ülkesinden okur', async () => {
    const withBillingCountry = vi.fn().mockResolvedValue({
      ...baseBootstrap,
      locale: {
        language_tag: 'en-GB',
        language: 'en',
        region: 'GB',
        time_zone: 'Europe/Istanbul',
        transaction_currency: 'TRY',
        billing_country: 'TR',
        measurement_system: 'metric',
        selected_market: 'TR',
        open_markets: ['TR'],
      },
    });
    const localeFromCompany = await loadUserLocale(
      { getBootstrap: withBillingCountry } as never,
      'kisi@example.test',
    );
    expect(localeFromCompany?.region).toBe('GB');
    expect(localeFromCompany?.country_code).toBe('TR');

    const withUserAndCompany = vi.fn().mockResolvedValue({
      ...baseBootstrap,
      user: { ...baseBootstrap.user, country: 'Türkiye' },
      company: { country: 'Germany' },
      locale: {
        language_tag: 'en-GB',
        language: 'en',
        region: 'GB',
        time_zone: 'Europe/Istanbul',
        transaction_currency: 'TRY',
        billing_country: 'DE',
        measurement_system: 'metric',
        selected_market: 'TR',
        open_markets: ['TR'],
      },
    });
    const localeFromUser = await loadUserLocale(
      { getBootstrap: withUserAndCompany } as never,
      'kisi@example.test',
    );
    expect(localeFromUser?.country_code).toBe('TR');
  });

  it('kullanıcı ve şirket ülkesi yoksa en-GB dil bölgesini ülke kodu olarak uydurmaz', async () => {
    const withoutCountry = vi.fn().mockResolvedValue({
      ...baseBootstrap,
      locale: {
        language_tag: 'en-GB',
        language: 'en',
        region: 'GB',
        time_zone: 'Europe/London',
        transaction_currency: 'GBP',
        billing_country: null,
        measurement_system: 'metric',
        selected_market: 'TR',
        open_markets: ['TR'],
      },
    });
    const loaded = await loadUserLocale(
      { getBootstrap: withoutCountry } as never,
      'kisi@example.test',
    );
    expect(loaded?.region).toBe('GB');
    expect(loaded?.country_code).toBeNull();
  });
});

describe('products of the workspace (navigation.loadProducts)', () => {
  const signal = new AbortController().signal;
  const load = (requestDocument: unknown) =>
    createShellViewData({ requestDocument } as never).navigation?.loadProducts?.(signal);

  it('asks the module endpoint and keeps only safe, known products', async () => {
    const requestDocument = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      body: {
        message: [
          { id: 'mail', title: 'Mail', path: '/mail' },
          { id: 'drive', title: 'Drive', path: '//evil.example' },
          { id: 'other', title: 'Other', path: '/other' },
        ],
      },
    });
    await expect(load(requestDocument)).resolves.toEqual([{ id: 'mail', path: '/mail' }]);
    expect(requestDocument).toHaveBeenCalledWith({
      method: 'POST',
      path: '/api/method/platform_core.api.app_modules.call',
      body: { module: 'suite_modules', action: 'list_products', params: {} },
      signal,
    });
  });

  it('reads a 403 reply as no product', async () => {
    const error = new ApiError({ kind: 'forbidden', status: 403 });
    await expect(load(vi.fn().mockResolvedValue({ ok: false, error }))).resolves.toEqual([]);
  });

  it('passes any other failure on', async () => {
    const error = new ApiError({ kind: 'unavailable', status: 500 });
    await expect(load(vi.fn().mockResolvedValue({ ok: false, error }))).rejects.toBe(error);
    await expect(load(vi.fn().mockRejectedValue(new Error('network')))).rejects.toThrow('network');
  });
});

describe('display names of the roles (`role_names`)', () => {
  const rolesOf = async (bootstrap: object) => {
    const data = createShellViewData({
      getBootstrap: vi.fn().mockResolvedValue({ sidebars: [], ...bootstrap }),
    } as never);
    const onTypeNames = vi.fn();
    await data.navigation?.loadSidebars(new AbortController().signal, onTypeNames);
    return onTypeNames.mock.calls[0]?.[1] as unknown;
  };

  it('passes the server names on', async () => {
    await expect(rolesOf({ role_names: { 'PLT AI Manager': ' AI Manager ' } })).resolves.toEqual({
      'PLT AI Manager': 'AI Manager',
    });
  });

  it.each([{}, { role_names: null }, { role_names: ['A'] }, { role_names: { A: 1 } }])(
    'reads no name from %j',
    async (bootstrap) => {
      await expect(rolesOf(bootstrap)).resolves.toEqual({});
    },
  );
});
