// CW-P34: the invoices page is in the live menu. It lists invoices, shows the upcoming invoice and
// links the invoice PDF. Press contract: `contracts/openapi/press_tr.openapi.yaml`
// (`get_invoices`, `upcoming_invoice`, `download_invoice`).
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ApiClient } from '@/api';
import { LanguageProvider } from '@/app/locale';
import { buildShellNav, requiredDocTypes } from '@/shell/nav';

import { createModuleClient } from '../client';
import { BILLING_ACCESS, moduleRegistrations } from '../registry';
import { ModuleProvider, type ModuleEnvironment } from '../runtime';
import type { BillingClient } from './model';
import { readBillingLiveConfig } from './live-config';
import BillingPage from './Page';
import { createInvoiceClient } from './invoice-client';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const PRESS = 'https://press.example.test';

/** Press `Invoice` rows as `get_invoices` returns them. `total` has no VAT, `gst` is the VAT. */
const PRESS_INVOICES = [
  {
    name: 'INV-2026-0012',
    status: 'Paid',
    due_date: '2026-11-30',
    period_start: '2026-11-01',
    period_end: '2026-11-30',
    currency: 'TRY',
    total: 1000,
    gst: 200,
  },
  {
    name: 'INV-2026-0011',
    status: 'Unpaid',
    due_date: '2026-10-31',
    period_start: '2026-10-01',
    period_end: '2026-10-31',
    currency: 'TRY',
    total: 500,
    gst: 100,
  },
];

const PRESS_UPCOMING = {
  upcoming_invoice: {
    name: 'INV-2026-0013',
    status: 'Draft',
    due_date: '2026-12-31',
    period_start: '2026-12-01',
    period_end: '2026-12-31',
    currency: 'TRY',
    total: 250,
    gst: 50,
  },
  available_credits: 0,
};

/** A stand-in for the Press server. It answers with Frappe's `{ message }` envelope. */
function pressFetch(allowBilling = true) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    const method = url.pathname.replace('/api/method/', '');
    const body =
      method === 'press.saas.api.billing.get_invoices'
        ? PRESS_INVOICES
        : method === 'press.saas.api.billing.upcoming_invoice'
          ? PRESS_UPCOMING
          : method === 'press.saas.api.team.info'
            ? { name: 'team-example', allow_billing: allowBilling }
            : null;
    if (body === null) return new Response('{}', { status: 404 });
    return new Response(JSON.stringify({ message: body }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });
}

function env(billing: BillingClient | undefined): ModuleEnvironment {
  return {
    tenant: 'example-site',
    user: 'example-user',
    mode: 'live',
    locale: 'en',
    client: billing ? { billing: () => Promise.resolve(billing) } : {},
  };
}

function renderPage(environment: ModuleEnvironment) {
  return render(
    <LanguageProvider initialLanguage="en">
      <ModuleProvider value={environment}>
        <BillingPage />
      </ModuleProvider>
    </LanguageProvider>,
  );
}

describe('CW-P34 fatura modülü menüde', () => {
  it('modül /billing yolunda kayıtlıdır ve fatura yetkisi ister', () => {
    const billing = moduleRegistrations.find((m) => m.id === 'billing');
    expect(billing?.path).toBe('/billing');
    expect(billing?.requires).toEqual([BILLING_ACCESS]);
    // The permission is not a DocType. The menu does not ask the definition endpoint about it.
    expect(requiredDocTypes).not.toContain(BILLING_ACCESS);
  });

  it('CW-P34-A: fatura yetkisi olmayan kişi menüde fatura bağlantısını görmez', () => {
    const withoutBilling = buildShellNav([], new Set(requiredDocTypes));
    expect(withoutBilling.some((e) => e.kind === 'link' && e.to === '/billing')).toBe(false);
    const withBilling = buildShellNav([], new Set([...requiredDocTypes, BILLING_ACCESS]));
    expect(withBilling.some((e) => e.kind === 'link' && e.to === '/billing')).toBe(true);
  });

  it('CW-P34-A: Press rolünün allow_billing alanı yetkiyi verir', async () => {
    const allowed = createInvoiceClient({ origin: PRESS, fetch: pressFetch(true) });
    const refused = createInvoiceClient({ origin: PRESS, fetch: pressFetch(false) });
    await expect(allowed.hasBillingAccess?.({})).resolves.toBe(true);
    await expect(refused.hasBillingAccess?.({})).resolves.toBe(false);
  });
});

describe('CW-P34 canlı ayar', () => {
  it('ayar varsayılan olarak kapalıdır', () => {
    expect(readBillingLiveConfig({})).toBeUndefined();
    expect(readBillingLiveConfig({ VITE_SITE_MANAGER_URL: PRESS })).toBeUndefined();
    expect(readBillingLiveConfig({ VITE_BILLING_LIVE: 'on' })).toBeUndefined();
    expect(
      readBillingLiveConfig({ VITE_BILLING_LIVE: 'on', VITE_SITE_MANAGER_URL: PRESS }),
    ).toEqual({ origin: PRESS });
  });

  it('CW-P34-D: ayar kapalıyken Press’e istek gitmez ve sayfa bilgi metni gösterir', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    // The details calls go to the panel's own backend through the shared API client, never to Press.
    const requestDocument = vi.fn(() => new Promise<never>(() => undefined));
    const client = createModuleClient({ requestDocument } as unknown as ApiClient, {
      billing: readBillingLiveConfig({}),
    });
    const billing = await client.billing?.();
    expect(billing?.listInvoices).toBeUndefined();
    expect(billing?.upcomingInvoice).toBeUndefined();
    expect(billing?.hasBillingAccess).toBeUndefined();
    renderPage({ ...env(undefined), client });
    expect(
      await screen.findByText(
        'Invoices are not connected yet. The panel sends no request to the billing service.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Invoices' })).not.toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
    for (const [request] of requestDocument.mock.calls as unknown as [{ path: string }][]) {
      expect(request.path).not.toContain('press.');
    }
  });

  it('ayar açıkken gerçek istemci Press uçlarını çağırır', async () => {
    const fetch = pressFetch();
    const client = createModuleClient({} as ApiClient, {
      billing: { origin: PRESS },
      fetch,
    });
    const billing = await client.billing?.();
    const invoices = await billing?.listInvoices?.({});
    expect(invoices?.map((i) => i.name)).toEqual(['INV-2026-0012', 'INV-2026-0011']);
    const upcoming = await billing?.upcomingInvoice?.({});
    expect(upcoming?.name).toBe('INV-2026-0013');
    const urls = fetch.mock.calls.map(([url]) => String(url));
    expect(urls).toContain(`${PRESS}/api/method/press.saas.api.billing.get_invoices`);
    expect(urls).toContain(`${PRESS}/api/method/press.saas.api.billing.upcoming_invoice`);
    // The PDF link comes from the contract's download endpoint.
    expect(billing?.invoicePdfUrl?.('INV-2026-0012')).toBe(
      `${PRESS}/api/method/press.saas.api.billing.download_invoice?name=INV-2026-0012`,
    );
  });
});

describe('CW-P34 fatura listesi', () => {
  async function openLivePage() {
    const fetch = pressFetch();
    const client = createModuleClient({} as ApiClient, { billing: { origin: PRESS }, fetch });
    renderPage({ ...env(undefined), client });
    return screen.findByRole('list', { name: 'Invoices' });
  }

  it('CW-P34-B: telefonda faturaya dokununca alttan pencere açılır, pencerede PDF bağlantısı vardır', async () => {
    const list = await openLivePage();
    const row = within(list).getByRole('button', { name: /INV-2026-0012/ });
    fireEvent.click(row);
    const sheet = await screen.findByRole('dialog', { name: 'Invoice INV-2026-0012' });
    expect(sheet).toHaveAttribute('aria-modal', 'true');
    expect(sheet).toHaveClass('atonota-sheet');
    const pdf = within(sheet).getByRole('link', { name: 'Download the PDF' });
    expect(pdf).toHaveAttribute(
      'href',
      `${PRESS}/api/method/press.saas.api.billing.download_invoice?name=INV-2026-0012`,
    );
    // Escape closes the sheet and the focus returns to the row.
    fireEvent.keyDown(sheet, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(row).toHaveFocus();
  });

  it('CW-P34-C: KDV dahil ve KDV hariç tutar ayrı görünür', async () => {
    const list = await openLivePage();
    fireEvent.click(within(list).getByRole('button', { name: /INV-2026-0012/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Invoice INV-2026-0012' });
    const terms = within(sheet)
      .getAllByRole('term')
      .map((t) => t.textContent);
    expect(terms).toEqual(expect.arrayContaining(['Excluding VAT', 'VAT', 'Including VAT']));
    const amount = (label: string) =>
      within(sheet).getByText(label, { selector: 'dt' }).nextElementSibling?.textContent ?? '';
    expect(amount('Excluding VAT')).toMatch(/1,000\.00/);
    expect(amount('VAT')).toMatch(/200\.00/);
    expect(amount('Including VAT')).toMatch(/1,200\.00/);
  });

  it('yaklaşan fatura upcoming_invoice ucundan gelir', async () => {
    await openLivePage();
    const upcoming = await screen.findByRole('region', { name: 'Upcoming invoice' });
    expect(within(upcoming).getByText('INV-2026-0013')).toBeInTheDocument();
    expect(within(upcoming).getByText(/300\.00/)).toBeInTheDocument();
  });

  it('telefon listesinde tutarın KDV dahil olduğu yazar', async () => {
    const list = await openLivePage();
    expect(
      within(list).getByRole('button', { name: /INV-2026-0012.*Including VAT/ }),
    ).toBeVisible();
  });

  it('istemci kodu inmezse hata ve yeniden deneme düğmesi görünür', async () => {
    const billing = vi
      .fn<() => Promise<BillingClient>>()
      .mockRejectedValueOnce(new Error('chunk failed'))
      .mockResolvedValue({});
    renderPage({ ...env(undefined), client: { billing } });
    expect(await screen.findByText('The billing service could not be loaded.')).toBeInTheDocument();
    expect(screen.queryByText(/not connected yet/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(billing).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(
        screen.queryByText('The billing service could not be loaded.'),
      ).not.toBeInTheDocument(),
    );
  });

  it('pencere içinde düz metne tıklandıktan sonra da Escape pencereyi kapatır', async () => {
    const list = await openLivePage();
    const row = within(list).getByRole('button', { name: /INV-2026-0012/ });
    fireEvent.click(row);
    await screen.findByRole('dialog', { name: 'Invoice INV-2026-0012' });
    // The click on plain text leaves the focus on the page body.
    (document.activeElement as HTMLElement | null)?.blur();
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(row).toHaveFocus();
  });

  it('Tab ve Shift+Tab pencerenin içinde döner, kapat düğmesi pencereyi kapatır', async () => {
    const list = await openLivePage();
    const row = within(list).getByRole('button', { name: /INV-2026-0012/ });
    fireEvent.click(row);
    const sheet = await screen.findByRole('dialog', { name: 'Invoice INV-2026-0012' });
    const close = within(sheet).getByRole('button', { name: 'Close' });
    const pdf = within(sheet).getByRole('link', { name: 'Download the PDF' });
    pdf.focus();
    fireEvent.keyDown(pdf, { key: 'Tab' });
    expect(close).toHaveFocus();
    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
    expect(pdf).toHaveFocus();
    fireEvent.click(close);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(row).toHaveFocus();
  });
});
