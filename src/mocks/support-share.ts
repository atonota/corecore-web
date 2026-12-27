// CW-P41 mock endpoints: a sample account type with hidden fields for the support share tests.
// The type has an IBAN, an identity number, a field above permission level 0 and a field in
// `support_mask_fields`. The values are samples. They must never reach the share channel.
import { http, HttpResponse, type JsonBodyType } from 'msw';

type Guard = (request: Request, options: { write: boolean }) => Response | undefined;
interface Helpers {
  guard: Guard;
  message: (body: JsonBodyType) => Response;
}

export const SHARE_SAMPLE_DOCTYPE = 'Ornek Hesap';
/** Sample IBAN. The e2e test checks that this value is not in the channel record. */
export const SHARE_SAMPLE_IBAN = 'TR330006100519786457841326';

const field = (fieldname: string, fieldtype: string, label: string, more: object = {}) => ({
  fieldname,
  fieldtype,
  label,
  component: fieldtype === 'Select' ? 'select' : fieldtype === 'Currency' ? 'currency' : 'input',
  read_only: false,
  sensitivity: 'standard',
  in_list_view: true,
  ...more,
});

export const shareSampleMeta = {
  catalog_version: 2,
  child_tables: {},
  meta_hash: 'f'.repeat(64),
  mobile_cache_allowed: false,
  perm_version: 'e'.repeat(64),
  schema: {
    name: SHARE_SAMPLE_DOCTYPE,
    module: 'Ornek',
    sensitivity: 'standard',
    title_field: 'title',
    search_fields: 'title',
    sort_field: null,
    support_mask_fields: ['ozel_not'],
    fields: [
      field('title', 'Data', 'Başlık', { reqd: true }),
      field('iban', 'Data', 'IBAN'),
      field('tc_kimlik_no', 'Data', 'T.C. kimlik numarası'),
      field('aylik_tutar', 'Currency', 'Aylık tutar', { permlevel: 1 }),
      field('ozel_not', 'Data', 'Not'),
      field('durum', 'Select', 'Durum', {
        in_standard_filter: true,
        choices: [
          { value: 'Açık', label: 'Açık' },
          { value: 'Kapalı', label: 'Kapalı' },
        ],
      }),
    ],
  },
} as const;

const rows = [
  { name: 'HESAP-0001', title: 'Örnek hesap 1', durum: 'Açık' },
  { name: 'HESAP-0002', title: 'Örnek hesap 2', durum: 'Açık' },
  { name: 'HESAP-0003', title: 'Örnek hesap 3', durum: 'Kapalı' },
].map((row, index) => ({
  ...row,
  modified: '2026-12-26 10:00:00.000000',
  docstatus: 0,
  iban: SHARE_SAMPLE_IBAN,
  tc_kimlik_no: '10000000146',
  aylik_tutar: 98765 + index,
  ozel_not: 'Örnek gizli not',
}));

function readFilters(url: URL): [string, string, string][] {
  try {
    const value: unknown = JSON.parse(url.searchParams.get('filters') ?? '[]');
    return Array.isArray(value) ? (value as [string, string, string][]) : [];
  } catch {
    return [];
  }
}

export function supportShareHandlers({ guard, message }: Helpers) {
  const encoded = encodeURIComponent(SHARE_SAMPLE_DOCTYPE);
  return [
    http.get('*/api/method/platform_core.api.meta.get_doctype', ({ request }) => {
      if (new URL(request.url).searchParams.get('doctype') !== SHARE_SAMPLE_DOCTYPE)
        return undefined;
      return guard(request, { write: false }) ?? message(shareSampleMeta as JsonBodyType);
    }),
    http.get(`*/api/v2/document/${encoded}`, ({ request }) => {
      const denied = guard(request, { write: false });
      if (denied) return denied;
      const url = new URL(request.url);
      const fields: unknown = JSON.parse(url.searchParams.get('fields') ?? '["name"]');
      const keys = Array.isArray(fields) ? fields.map(String) : ['name'];
      const filtered = rows.filter((row) =>
        readFilters(url).every(
          ([key, , value]) => String((row as Record<string, unknown>)[key]) === value,
        ),
      );
      return HttpResponse.json({
        data: filtered.map((row) =>
          Object.fromEntries(keys.map((key) => [key, (row as Record<string, unknown>)[key]])),
        ) as JsonBodyType,
        has_next_page: false,
      });
    }),
    http.get(`*/api/resource/${encoded}/:name`, ({ request, params }) => {
      const denied = guard(request, { write: false });
      if (denied) return denied;
      const row = rows.find((candidate) => candidate.name === String(params['name']));
      if (!row) return HttpResponse.json({ exc_type: 'DoesNotExistError' }, { status: 404 });
      return HttpResponse.json({ data: row });
    }),
  ];
}
