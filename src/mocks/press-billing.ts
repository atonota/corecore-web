// Sample Press invoice endpoints (CW-P34). Paths come from `contracts/openapi/press_tr.openapi.yaml`.
// The e2e build turns the live invoice setting on and points it at `SAMPLE_PRESS_URL`.
// The real Press server is never reached. The `fatura-yetkisi-yok` scenario removes the billing permission.
import { http, HttpResponse } from 'msw';

export const SAMPLE_PRESS_URL = 'https://press.example.test';

export const pressBillingState = { allowBilling: true };

export function resetPressBillingState(): void {
  pressBillingState.allowBilling = true;
}

/** Press `Invoice` rows. `total` has no VAT, `gst` is the VAT (20%). */
export const samplePressInvoices = [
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
    total: 1234.5,
    gst: 246.9,
  },
];

export const samplePressUpcoming = {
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

/** The smallest PDF a browser opens. It has one empty page. */
const SAMPLE_PDF =
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n';

const press = (method: string) => `${SAMPLE_PRESS_URL}/api/method/${method}`;
const message = (body: unknown) => HttpResponse.json({ message: body });
const refused = () =>
  HttpResponse.json({ exc_type: 'PermissionError', _server_messages: '[]' }, { status: 403 });

export const pressBillingHandlers = [
  http.get(press('press.saas.api.team.info'), () =>
    message({ name: 'team-example', allow_billing: pressBillingState.allowBilling }),
  ),
  http.get(press('press.saas.api.billing.get_invoices'), () =>
    pressBillingState.allowBilling ? message(samplePressInvoices) : refused(),
  ),
  http.get(press('press.saas.api.billing.upcoming_invoice'), () =>
    pressBillingState.allowBilling ? message(samplePressUpcoming) : refused(),
  ),
  http.get(press('press.saas.api.billing.download_invoice'), ({ request }) => {
    if (!pressBillingState.allowBilling) return refused();
    const name = new URL(request.url).searchParams.get('name');
    if (!samplePressInvoices.some((invoice) => invoice.name === name)) {
      return HttpResponse.json({ exc_type: 'DoesNotExistError' }, { status: 404 });
    }
    return new HttpResponse(SAMPLE_PDF, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${name}.pdf"`,
      },
    });
  }),
];
