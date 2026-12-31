import { describe, expect, it } from 'vitest';

import { doctypeFromSlug } from '@/app/sidebar-menu';
import {
  buildShellNav,
  groupNavigation,
  localizeNav,
  navFromSidebars,
  requiredDocTypes,
} from '@/shell/nav';
import type { NavLeaf } from '@/shell/sampleData';

const PURCHASING = ['Supplier', 'Request for Quotation', 'Purchase Order', 'Purchase Invoice'];

function section(readable: Iterable<string>, language: 'en' | 'tr', server = navFromSidebars([])) {
  const nav = buildShellNav(server, new Set(readable));
  return groupNavigation(nav, language, null).find((s) => s.id === 'purchasing');
}

describe('CW-P58 purchasing menu', () => {
  it('asks the server for read access to the four purchasing types', () => {
    expect(requiredDocTypes).toEqual(expect.arrayContaining(PURCHASING));
  });

  it('shows the four documents in a purchasing section with catalogue names', () => {
    const tr = section(PURCHASING, 'tr');
    expect(tr?.label).toBe('Satın alma');
    expect(tr?.children.map((l) => l.label)).toEqual([
      'Tedarikçiler',
      'Teklif istekleri',
      'Satın alma siparişleri',
      'Alış faturaları',
    ]);
    const en = section(PURCHASING, 'en');
    expect(en?.label).toBe('Purchasing');
    expect(en?.children.map((l) => l.label)).toEqual([
      'Suppliers',
      'Requests for quotation',
      'Purchase orders',
      'Purchase invoices',
    ]);
  });

  it('names the purchasing menu group in the user language', () => {
    const nav = buildShellNav(navFromSidebars([]), new Set(PURCHASING));
    const group = (language: 'en' | 'tr') =>
      localizeNav(nav, language, null).find((e) => e.kind === 'group' && e.id === 'purchasing');
    expect(group('tr')?.label).toBe('Satın alma');
    expect(group('en')?.label).toBe('Purchasing');
  });

  it('opens each document in the shared list under the buying module', () => {
    const links = section(PURCHASING, 'en')?.children ?? [];
    expect(links.map((l: NavLeaf) => l.to)).toEqual([
      '/buying/Supplier',
      '/buying/Request%20for%20Quotation',
      '/buying/Purchase%20Order',
      '/buying/Purchase%20Invoice',
    ]);
    // The list and record routes read the type back from the address without changing it.
    for (const doctype of PURCHASING) {
      expect(doctypeFromSlug(encodeURIComponent(doctype))).toBe(doctype);
    }
    expect(doctypeFromSlug('sales-invoice')).toBe('Sales Invoice');
  });

  it('hides a document the account cannot read', () => {
    const links = section(['Supplier'], 'en')?.children ?? [];
    expect(links.map((l) => l.label)).toEqual(['Suppliers']);
    expect(section([], 'en')).toBeUndefined();
  });

  it('shows a type from the server sidebar once, in the purchasing section', () => {
    const server = navFromSidebars([
      {
        id: 'Buying',
        label: 'Buying',
        module: 'buying',
        links: [
          { label: 'Supplier', doctype: 'Supplier' },
          { label: 'Supplier Quotation', doctype: 'Supplier Quotation' },
        ],
      },
    ]);
    const nav = buildShellNav(server, new Set(['Supplier', 'Supplier Quotation']));
    const leaves = groupNavigation(nav, 'en', null).flatMap((s) => s.children);
    expect(leaves.filter((l) => l.requires?.includes('Supplier'))).toHaveLength(1);
    expect(leaves.map((l) => l.label)).toContain('Supplier Quotation');
    expect(section(['Supplier'], 'en', server)?.children.map((l) => l.label)).toEqual([
      'Suppliers',
    ]);
  });
});
