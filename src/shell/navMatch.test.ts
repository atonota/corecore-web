import { describe, expect, it } from 'vitest';

import { hasDeeperLink, isPathActive } from './navMatch';

describe('isPathActive', () => {
  it('ana sayfa yalnız kendi yolunda etkindir', () => {
    expect(isPathActive('/', '/')).toBe(true);
    expect(isPathActive('/', '/satis/teklif')).toBe(false);
  });

  it('alt yol etkin sayılır', () => {
    expect(isPathActive('/satis/teklif', '/satis/teklif')).toBe(true);
    expect(isPathActive('/satis/teklif', '/satis/teklif/TEK-0001')).toBe(true);
  });

  it('önek eşleşmesi etkin sayılmaz', () => {
    expect(isPathActive('/satis/teklif', '/satis/teklifler')).toBe(false);
  });

  it('sorgu parçası yok sayılır', () => {
    expect(isPathActive('/satis/teklif?gorunum=kanban', '/satis/teklif')).toBe(true);
  });

  it('menüde daha derin bağlantı varsa üst bağlantı yalnız kendi yolunda etkindir (AJA-4346)', () => {
    const links = ['/', '/hr', '/hr/new', '/satis/teklif'];
    expect(hasDeeperLink('/hr', links)).toBe(true);
    expect(hasDeeperLink('/hr/new', links)).toBe(false);
    expect(hasDeeperLink('/satis/teklif', links)).toBe(false);
    expect(hasDeeperLink('/', links)).toBe(false);
  });
});
