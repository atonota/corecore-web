// Sample purchasing records (CW-P58). The `satin-alma` scenario makes the four types readable.
// The rows are made up. The list and record shapes follow the Frappe API v2 and resource endpoints.
import { http, HttpResponse, type JsonBodyType } from 'msw';

interface Row {
  name: string;
  title: string;
  status: string;
  modified: string;
}

const MODIFIED = '2026-12-27 09:00:00.000000';

export const samplePurchasingRows: Readonly<Record<string, readonly Row[]>> = {
  Supplier: [
    { name: 'TED-0001', title: 'Örnek Tedarikçi A', status: 'Açık', modified: MODIFIED },
    { name: 'TED-0002', title: 'Örnek Tedarikçi B', status: 'Açık', modified: MODIFIED },
  ],
  'Request for Quotation': [
    { name: 'TI-0001', title: 'Örnek teklif isteği', status: 'Açık', modified: MODIFIED },
  ],
  'Purchase Order': [
    { name: 'SAS-0001', title: 'Örnek sipariş', status: 'Açık', modified: MODIFIED },
  ],
  'Purchase Invoice': [
    { name: 'AF-0001', title: 'Örnek alış faturası', status: 'Açık', modified: MODIFIED },
  ],
};

/** Child rows of the sample request for quotation (CW-P58-A). Supplier B gets no email. */
const rfqDetail = {
  suppliers: [
    { supplier: 'TED-0001', supplier_name: 'Örnek Tedarikçi A', email_id: 'a@example.test' },
    { supplier: 'TED-0002', supplier_name: 'Örnek Tedarikçi B', send_email: 0 },
  ],
  items: [{ item_code: 'KALEM-1', item_name: 'Örnek kalem', qty: 5, uom: 'Adet' }],
};
const RFQ = 'Request for Quotation';
/** Submitted requests of this page load. The record form reads them back as sent. */
const sentRfqs = new Set<string>();

interface Helpers {
  readable: () => ReadonlySet<string>;
  signedIn: () => boolean;
  listRows: (rows: Record<string, unknown>[], url: URL) => Response | undefined;
}

const rowsOf = (doctype: string, readable: ReadonlySet<string>) =>
  readable.has(doctype) ? samplePurchasingRows[doctype] : undefined;

const expired = () => HttpResponse.json({ errors: [{ type: 'SessionExpired' }] }, { status: 401 });

export function purchasingHandlers({ readable, signedIn, listRows }: Helpers) {
  return [
    http.get('*/api/v2/document/:doctype', ({ request, params }) => {
      const rows = rowsOf(String(params.doctype), readable());
      if (!rows) return undefined;
      if (!signedIn()) return expired();
      return (
        listRows(
          rows.map((row) => ({ ...row })),
          new URL(request.url),
        ) ?? HttpResponse.json({ errors: [{ type: 'ValidationError' }] }, { status: 417 })
      );
    }),
    http.get('*/api/resource/:doctype/:name', ({ params }) => {
      const doctype = String(params.doctype);
      const rows = rowsOf(doctype, readable());
      if (!rows) return undefined;
      if (!signedIn()) return expired();
      const row = rows.find((r) => r.name === String(params.name));
      if (!row) return HttpResponse.json({ exc_type: 'DoesNotExistError' }, { status: 404 });
      const extra = doctype === RFQ ? rfqDetail : {};
      const docstatus = doctype === RFQ && sentRfqs.has(row.name) ? 1 : 0;
      return HttpResponse.json({ data: { doctype, docstatus, ...row, ...extra } as JsonBodyType });
    }),
    // Submitting a draft request sends it to the suppliers. An old `modified` value is refused.
    http.put('*/api/resource/:doctype/:name', async ({ request, params }) => {
      const rows = rowsOf(String(params.doctype), readable());
      if (!rows || String(params.doctype) !== RFQ) return undefined;
      if (!signedIn()) return expired();
      const row = rows.find((r) => r.name === String(params.name));
      const body = (await request.json()) as { docstatus?: unknown; modified?: unknown };
      if (!row || sentRfqs.has(row.name) || body.docstatus !== 1 || body.modified !== row.modified)
        return HttpResponse.json({ exc_type: 'TimestampMismatchError' }, { status: 409 });
      sentRfqs.add(row.name);
      return HttpResponse.json({ data: { doctype: RFQ, docstatus: 1, ...row, ...rfqDetail } });
    }),
  ];
}
