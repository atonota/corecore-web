// Sample billing details endpoints of the panel backend (CW-P17, CW-P34).
// The live `/billing` page shows the billing details form under the invoices. The e2e build has no
// backend, so the mock server answers `platform_core.api.billing.*` with sample data.
import { http, HttpResponse } from 'msw';

import { serverCountryFormat } from '@/modules/billing/demo/fake-billing-server';
import { textSha256 } from '@/modules/billing/model';

const method = (name: string) => `*/api/method/platform_core.api.billing.${name}`;
const message = (body: unknown) => HttpResponse.json({ message: body });
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Published sample terms by language. Other languages fall back to English. */
const TERMS: Readonly<Record<string, string>> = {
  en: 'You use the service under these terms.',
  tr: 'Hizmeti bu koşullarla kullanırsınız.',
};
const TERMS_VERSION = '2026-12-01';

export const billingDetailsHandlers = [
  http.get(method('get_address_format'), ({ request }) => {
    const country = new URL(request.url).searchParams.get('billing_country') ?? '';
    if (!/^[A-Z]{2}$/.test(country)) {
      return HttpResponse.json({ exc_type: 'ValidationError' }, { status: 417 });
    }
    return message(serverCountryFormat(country));
  }),
  http.post(method('save_billing_draft'), async ({ request }) => {
    const input: unknown = await request.json().catch(() => null);
    const party = isRecord(input) && isRecord(input['party']) ? input['party'] : {};
    const address =
      isRecord(input) && isRecord(input['billing_address']) ? input['billing_address'] : {};
    return message({
      tax_id_check: party['tax_id']
        ? {
            result: 'valid',
            checked_at: '2026-11-27T09:30:00Z',
            billing_country: address['billing_country'],
          }
        : null,
    });
  }),
  http.get(method('get_terms'), async ({ request }) => {
    const params = new URL(request.url).searchParams;
    const country = params.get('country') ?? '';
    if (!/^[A-Z]{2}$/.test(country)) {
      return HttpResponse.json({ exc_type: 'ValidationError' }, { status: 417 });
    }
    const asked = (params.get('locale') ?? 'en').split('-')[0] ?? 'en';
    const locale = asked in TERMS ? asked : 'en';
    const text = TERMS[locale] ?? '';
    return message({
      terms_id: params.get('terms_id') ?? 'terms-of-use',
      terms_version: TERMS_VERSION,
      jurisdiction: country,
      locale,
      document_type: 'terms_of_use',
      text,
      text_sha256: await textSha256(text),
    });
  }),
  http.post(method('accept_terms'), async ({ request }) => {
    const input: unknown = await request.json().catch(() => null);
    return message({
      acceptance_id: 'acc-0001',
      ...(isRecord(input) ? input : {}),
      user: 'example-sub',
      accepted_at: '2026-11-27T09:30:00Z',
    });
  }),
];
