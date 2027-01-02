import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfigProvider } from 'antd';
import { describe, expect, it, vi } from 'vitest';

import type { DocumentRequest } from '@/api';
import { LanguageProvider } from '@/app/locale';
import { doctypeFromSlug } from '@/app/sidebar-menu';
import RfqSendBlock from '@/modules/record-block-rfq';
import { recordBlockRegistrations, recordBlocksFor } from '@/modules/record-block-list';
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

// CW-P58-A: the request for quotation is previewed before it goes to the suppliers.
const RFQ = {
  name: 'TI-0001',
  docstatus: 0,
  modified: '2026-12-27 09:00:00.000000',
  suppliers: [
    { supplier: 'TED-0001', supplier_name: 'Örnek Tedarikçi A', email_id: 'a@example.test' },
    { supplier: 'TED-0002', supplier_name: 'Örnek Tedarikçi B', send_email: 0 },
  ],
  items: [{ item_code: 'KALEM-1', item_name: 'Örnek kalem', qty: 5, uom: 'Adet' }],
};

function openBlock(body: unknown = { data: RFQ }) {
  const requestDocument = vi.fn(async (request: DocumentRequest) =>
    request.method === 'GET'
      ? { ok: true as const, status: 200, etag: undefined, body }
      : {
          ok: true as const,
          status: 200,
          etag: undefined,
          body: { data: { ...RFQ, docstatus: 1 } },
        },
  );
  // jsdom fires no animation events. Without motion the dialog closes at once.
  render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <LanguageProvider initialLanguage="tr">
        <RfqSendBlock doctype="Request for Quotation" name="TI-0001" api={{ requestDocument }} />
      </LanguageProvider>
    </ConfigProvider>,
  );
  return requestDocument;
}

describe('CW-P58-A request for quotation preview', () => {
  it('lists the recipients and items before anything is sent', async () => {
    const request = openBlock();
    await userEvent.click(await screen.findByRole('button', { name: 'Önizle ve gönder' }));
    const dialog = await screen.findByRole('dialog', { name: 'Teklif isteğini gönder' });
    const recipients = within(within(dialog).getByRole('list', { name: 'Alıcılar' }));
    expect(recipients.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Örnek Tedarikçi A · a@example.test',
    ]);
    const items = within(within(dialog).getByRole('list', { name: 'Kalemler' }));
    expect(items.getByRole('listitem').textContent).toBe('Örnek kalem · 5 Adet');
    expect(request.mock.calls.map(([r]) => r.method)).toEqual(['GET']);
  });

  it.each(['Taslak kalsın', 'Escape'])(
    'sends nothing when the preview closes (%s)',
    async (how) => {
      const request = openBlock();
      await userEvent.click(await screen.findByRole('button', { name: 'Önizle ve gönder' }));
      const dialog = await screen.findByRole('dialog');
      if (how === 'Escape') await userEvent.keyboard('{Escape}');
      else await userEvent.click(within(dialog).getByRole('button', { name: how }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(request.mock.calls.map(([r]) => r.method)).toEqual(['GET']);
    },
  );

  it('submits the request once after the preview is confirmed', async () => {
    const request = openBlock();
    await userEvent.click(await screen.findByRole('button', { name: 'Önizle ve gönder' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Teklif isteğini gönder' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Tedarikçilere gönderildi.');
    const sent = request.mock.calls.map(([r]) => r).filter((r) => r.method === 'PUT');
    expect(sent).toEqual([
      expect.objectContaining({
        path: '/api/resource/Request%20for%20Quotation/TI-0001',
        body: { docstatus: 1, modified: RFQ.modified },
      }),
    ]);
    expect(screen.queryByRole('button', { name: 'Önizle ve gönder' })).toBeNull();
  });

  it('offers no send when no supplier gets the email', async () => {
    openBlock({ data: { ...RFQ, suppliers: [RFQ.suppliers[1]] } });
    await userEvent.click(await screen.findByRole('button', { name: 'Önizle ve gönder' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Bu listede kayıt yok.')).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Teklif isteğini gönder' })).toBeDisabled();
  });

  it('is registered on the request for quotation record behind its read access', () => {
    const rfq = { doctype: 'Request for Quotation', readable: new Set(['Request for Quotation']) };
    expect(recordBlocksFor(rfq.doctype, rfq.readable, recordBlockRegistrations)).toHaveLength(1);
    expect(recordBlocksFor(rfq.doctype, new Set(), recordBlockRegistrations)).toHaveLength(0);
  });
});
