import { describe, expect, it } from 'vitest';

import { enGB } from '@/app/locale/messages/en-GB';
import { tr } from '@/app/locale/messages/tr';

import { menuEntries, routeRegistry, toRouteObjects } from './routes';

describe('routeRegistry', () => {
  it('her kayıt yol, menü etiketi, ikon ve yükleyici taşır', () => {
    expect(routeRegistry.length).toBeGreaterThan(0);
    for (const r of routeRegistry) {
      // `labels` is optional: the menu label in each language (AJA-3611).
      // `labelKey` is optional: the catalogue key of a shell page's label (CW-P2).
      const keys = Object.keys(r).filter((key) => key !== 'labels' && key !== 'labelKey');
      expect(keys.sort()).toEqual(['icon', 'label', 'load', 'path']);
      if (r.labelKey) {
        expect(r.labels).toBeDefined();
        expect(tr[r.labelKey]).toBe(r.labels?.tr);
        expect(enGB[r.labelKey as keyof typeof enGB]).toBe(r.labels?.en);
      }
      if (r.labels) {
        expect(Object.keys(r.labels).sort()).toEqual(['en', 'tr']);
        expect(r.labels.tr).toBe(r.label);
        expect(r.labels.en.trim()).not.toBe('');
      }
      expect(r.path.startsWith('/')).toBe(true);
      expect(r.label.trim()).not.toBe('');
      expect(r.icon).toBeTruthy();
      expect(typeof r.load).toBe('function');
    }
  });

  it('yollar tekildir', () => {
    const paths = routeRegistry.map((r) => r.path);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it('her yükleyici varsayılan dışa aktarımda bir bileşen verir', async () => {
    for (const r of routeRegistry) {
      const mod = await r.load();
      expect(typeof mod.default).toBe('function');
    }
    // Page modules load antd. The first load in jsdom is slow.
  }, 30_000);

  it('router kayıtları tembel yüklenir', () => {
    const objs = toRouteObjects(routeRegistry);
    expect(objs).toHaveLength(routeRegistry.length);
    for (const o of objs) {
      // A React.lazy component. The shell does not wait; only the page waits.
      expect((o.Component as unknown as { $$typeof: symbol }).$$typeof).toBe(
        Symbol.for('react.lazy'),
      );
      expect('lazy' in o).toBe(false);
    }
  });

  it('menü yalnız parametresiz yolları gösterir', () => {
    const menu = menuEntries(routeRegistry);
    expect(menu.length).toBeGreaterThan(0);
    for (const m of menu) expect(m.path).not.toContain(':');
    expect(menu.map((m) => m.label)).toContain('Bekleyenler');
  });

  it('menü deneme sayfalarını göstermez', () => {
    const demo = { ...routeRegistry[0]!, path: '/_demo/controls', label: 'Kontrol denemesi' };
    const menu = menuEntries([...routeRegistry, demo]);
    expect(menu.map((m) => m.path)).not.toContain('/_demo/controls');
  });

  it('liste rotası kabuğun kendi sayfasını değil CollectionRoute bağlantısını yükler', async () => {
    const list = routeRegistry.find((r) => r.path === '/:module/:doctype');
    expect(list).toBeDefined();
    const mod = await list?.load();
    expect(mod?.default.name).toBe('CollectionRoute');
  }, 30_000);
});
