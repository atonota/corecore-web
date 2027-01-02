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
      return HttpResponse.json({ data: { doctype, docstatus: 0, ...row } as JsonBodyType });
    }),
  ];
}
