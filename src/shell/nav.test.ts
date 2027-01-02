import { describe, expect, it } from 'vitest';

import { moduleRegistrations } from '@/modules';

import {
  buildShellNav,
  moduleAllowed,
  navFromSidebars,
  permittedNav,
  quickActionsFrom,
  requiredDocTypes,
  routeNav,
} from './nav';
import { routes } from './paths';
import type { NavEntry } from './sampleData';

const labels = (entries: NavEntry[]) => entries.map((e) => e.label);

describe('kabuk menüsü (Ö2)', () => {
  it('rota kaydındaki parametresiz sayfaları ve modül kayıtlarını gösterir', () => {
    const names = labels(routeNav);
    expect(names).toContain('Bekleyenler');
    expect(names).toContain('Asistan');
    for (const m of moduleRegistrations) expect(names).toContain(m.label.tr);
  });

  it('örnek menü gruplarını ve uydurma sayıları göstermez', () => {
    const nav = buildShellNav([], new Set());
    expect(labels(nav)).not.toContain('Satış');
    expect(labels(nav)).not.toContain('Görevler');
    expect(nav.some((e) => e.badge !== undefined)).toBe(false);
    expect(nav.some((e) => e.kind === 'group')).toBe(false);
  });

  it('deneme sayfaları menüde görünmez', () => {
    expect(routeNav.some((e) => e.kind === 'link' && e.to.startsWith('/_demo/'))).toBe(false);
  });

  it('sunucunun sidebar verisini liste bağlantılı gruba çevirir', () => {
    const [group] = navFromSidebars([
      {
        id: 'Satış',
        label: 'Satış',
        module: 'selling',
        links: [{ label: 'Teklifler', doctype: 'Quotation' }],
      },
    ]);
    expect(group).toMatchObject({ kind: 'group', label: 'Satış' });
    expect(group?.kind === 'group' && group.children).toEqual([
      expect.objectContaining({
        kind: 'link',
        label: 'Teklifler',
        to: routes.collection('selling', 'Quotation'),
      }),
    ]);
    expect(group?.badge).toBeUndefined();
  });

  it('aynı listeye giden ikinci bağlantıyı menüye koymaz (AJA-807)', () => {
    // The server lists `User` in two groups: Setup and Users.
    const groups = navFromSidebars([
      {
        id: 'Kurulum',
        label: 'Kurulum',
        module: 'setup',
        links: [
          { label: 'Kullanıcılar', doctype: 'User' },
          { label: 'Sistem ayarları', doctype: 'System Settings' },
        ],
      },
      {
        id: 'Kullanıcılar',
        label: 'Kullanıcılar',
        module: 'users',
        links: [
          { label: 'Kullanıcı', doctype: 'User' },
          { label: 'Rol', doctype: 'Role' },
        ],
      },
    ]);
    const links = groups.flatMap((g) => g.children);
    const userLinks = links.filter((l) => l.requires?.includes('User'));
    expect(userLinks.map((l) => l.label)).toEqual(['Kullanıcılar']);
    // No other group or link is lost.
    expect(labels(groups)).toEqual(['Kurulum', 'Kullanıcılar']);
    expect(links.map((l) => l.label)).toEqual(['Kullanıcılar', 'Sistem ayarları', 'Rol']);
  });

  it('ayrılmış önekli ya da boş grubu menüye koymaz', () => {
    const groups = navFromSidebars([
      { id: 'a', label: 'A', module: '_demo', links: [{ label: 'X', doctype: 'X' }] },
      { id: 'b', label: 'B', module: 'panel', links: [{ label: 'Y', doctype: 'Y' }] },
      { id: 'c', label: 'C', module: 'c', links: [] },
    ]);
    expect(groups).toEqual([]);
  });

  it('gruplar rota bağlantılarından sonra gelir', () => {
    const nav = buildShellNav(
      navFromSidebars([
        { id: 's', label: 'Satış', module: 'selling', links: [{ label: 'T', doctype: 'T' }] },
      ]),
      new Set(['T', ...moduleRegistrations.flatMap((m) => m.requires ?? [])]),
    );
    expect(nav.at(-1)?.label).toBe('Satış');
    expect(nav.slice(0, -1).every((e) => routeNav.includes(e))).toBe(true);
  });
});

describe('menü yalnız yetkili sayfaları gösterir (G-94)', () => {
  const AI = ['PLT AI API', 'PLT AI Account', 'PLT AI Provider'];
  const linkLabels = (entries: NavEntry[]) =>
    entries.flatMap((e) => (e.kind === 'link' ? [e.label] : e.children.map((c) => c.label)));

  it('modüller okuma yetkisi gereken DocType adlarını bildirir', () => {
    const requires = (id: string) => moduleRegistrations.find((m) => m.id === id)?.requires;
    expect(requires('ai-providers')).toEqual(AI);
    expect(requiredDocTypes).toEqual(expect.arrayContaining(['PLT Tenant Settings', ...AI]));
    expect(new Set(requiredDocTypes).size).toBe(requiredDocTypes.length);
  });

  it('okuma yetkisi olmayan hesap "Genel ayarlar" ve "Yapay zekâ sağlayıcıları" bağlantısını görmez', () => {
    const names = labels(buildShellNav([], new Set(['PLT AI API'])));
    expect(names).not.toContain('Genel ayarlar');
    expect(names).not.toContain('Yapay zekâ sağlayıcıları');
    expect(names).toContain('Hesap');
    expect(names).toContain('Bekleyenler');
  });

  it('yetkisi olan hesap iki bağlantıyı görmeye devam eder', () => {
    const names = labels(buildShellNav([], new Set(['PLT Tenant Settings', ...AI])));
    expect(names).toContain('Genel ayarlar');
    expect(names).toContain('Yapay zekâ sağlayıcıları');
  });

  it('yetki bilgisi yoksa yetki isteyen sayfa menüde görünmez', () => {
    const names = labels(buildShellNav([], new Set()));
    for (const m of moduleRegistrations)
      if (m.requires?.length) expect(names).not.toContain(m.label.tr);
  });

  it('sunucu grubundaki bağlantılar da aynı süzgeçten geçer; boş kalan grup düşer', () => {
    const groups = navFromSidebars([
      {
        id: 'İK',
        label: 'İK',
        module: 'hr',
        links: [
          { label: 'İzinler', doctype: 'PLT Tenant Settings' },
          { label: 'Çalışanlar', doctype: 'Employee' },
        ],
      },
      { id: 'Satış', label: 'Satış', module: 'selling', links: [{ label: 'T', doctype: 'T' }] },
    ]);
    const nav = permittedNav(groups, new Set(['Employee']));
    expect(linkLabels(nav)).toEqual(['Çalışanlar']);
    expect(nav.map((e) => e.label)).toEqual(['İK']);
  });

  it('hızlı eylemler süzülmüş gruplardan gelir', () => {
    const groups = navFromSidebars([
      {
        id: 'İK',
        label: 'İK',
        module: 'hr',
        links: [
          { label: 'İzinler', doctype: 'PLT Tenant Settings' },
          { label: 'Çalışanlar', doctype: 'Employee' },
        ],
      },
    ]);
    const permitted = permittedNav(groups, new Set(['Employee']));
    const actions = quickActionsFrom(permitted.filter((e) => e.kind === 'group'));
    expect(actions.map((a) => a.label)).toEqual(['Çalışanlar']);
  });
});

describe('bayi menüsü ve "Müşteriler" sayfası (G-169, G-170)', () => {
  const LINK = 'Reseller Customer Link';
  const TENANT = new Set([
    'PLT Tenant Settings',
    'PLT AI API',
    'PLT AI Account',
    'PLT AI Provider',
  ]);
  const RESELLER = new Set([LINK]);
  const modulePaths = new Set(moduleRegistrations.map((m) => m.path));
  const moduleLabels = (entries: NavEntry[]) =>
    entries.flatMap((e) => (e.kind === 'link' && modulePaths.has(e.to) ? [e.label] : []));

  it('"Müşteriler" sayfası rota kaydındadır ve bağ kaydını okumayı ister', () => {
    const customers = routeNav.find((e) => e.kind === 'link' && e.to === '/customers');
    expect(customers?.label).toBe('Müşteriler');
    expect(moduleRegistrations.find((m) => m.id === 'customers')?.requires).toEqual([LINK]);
  });

  it('bayi yalnız "Hesap", "Site ve plan" ve "Müşteriler" gruplarını görür', () => {
    expect(moduleLabels(buildShellNav([], RESELLER))).toEqual([
      'Hesap',
      'Site ve plan',
      'Müşteriler',
    ]);
  });

  it('kiracı "Müşteriler" grubunu görmez, kiracı gruplarını görmeye devam eder', () => {
    expect(moduleLabels(buildShellNav([], TENANT))).toEqual([
      'Hesap',
      'Yönetim',
      'Yapay zekâ sağlayıcıları',
      'Modüller',
      'Panel kapsamı',
      'Kimlik',
      'Panolar',
      'Site ve plan',
      'Yapay zekâ işlemleri',
      'Genel ayarlar',
      'Veri aktarımı',
      'Onaylar',
    ]);
  });

  it('bayi tanıma için tanım ucuna bağ türü sorulmaz (AJA-945)', () => {
    // The customer list endpoint identifies a reseller account. The definition endpoint returns 403 for this type in both reseller roles.
    expect(requiredDocTypes).not.toContain(LINK);
    expect(requiredDocTypes).toEqual(
      expect.arrayContaining(['PLT Tenant Settings', 'PLT AI API', 'PLT AI Account']),
    );
  });

  it('sayfa kapısı menüyle aynı kuralı kullanır', () => {
    expect(moduleAllowed('/customers', RESELLER)).toBe(true);
    expect(moduleAllowed('/customers', TENANT)).toBe(false);
    expect(moduleAllowed('/administration', RESELLER)).toBe(false);
    expect(moduleAllowed('/ai-operations', RESELLER)).toBe(false);
    expect(moduleAllowed('/site-plan', RESELLER)).toBe(true);
    expect(moduleAllowed('/administration', TENANT)).toBe(true);
    // A non-module path does not go through this gate. Example: the home page.
    expect(moduleAllowed('/', new Set())).toBe(true);
  });

  it('ayar sayfaları yalnız kendi ayar türü okunabilirse açılır (G-97)', () => {
    const pages: [string, string][] = [
      ['/settings', 'PLT Tenant Settings'],
      ['/settings/branding', 'PLT Tenant Branding'],
    ];
    for (const [path, doctype] of pages) {
      // Unauthorised user: the server does not treat this type as readable. The page does not open and is not in the menu.
      expect(moduleAllowed(path, new Set())).toBe(false);
      expect(permittedNav(routeNav, new Set()).map((e) => e.label)).not.toContain(
        moduleRegistrations.find((m) => m.path === path)?.label.tr,
      );
      // A tenant admin can read the type. The page opens.
      expect(moduleAllowed(path, new Set([doctype]))).toBe(true);
      // A reseller account cannot open tenant settings.
      expect(moduleAllowed(path, new Set([doctype, LINK]))).toBe(false);
      expect(requiredDocTypes).toContain(doctype);
    }
  });
});
