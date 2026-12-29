// CW-P40 sample Press support endpoints. Paths and shapes come from
// `contracts/openapi/press_tr-support.openapi.yaml`. They answer only the sample Press origin.
// The e2e build turns `VITE_SUPPORT_ACCESS` on and points it at `SAMPLE_PRESS_URL`.
// The real Press server is never reached.
//
// The `destek-istegi` scenario opens one pending request when the mock server starts.
// `destek-istegi-adsiz` opens one whose operator has no full name.
//
// Test-only endpoints:
// - `POST /__mock/destek/istek` opens one pending request. The body may set `operator_name`
//   (also `null`), `scope`, `reason` and `administrator`.
// - `GET /__mock/destek/kayit` returns the support calls the panel made, oldest first.
import { http, HttpResponse } from 'msw';

import { SAMPLE_PRESS_URL } from './press-billing';

interface SampleSupportRequest {
  name: string;
  sites: string[];
  operator_name: string | null;
  administrator: boolean;
  scope: 'view' | 'follow' | null;
  reason: string;
  status: 'Pending' | 'Accepted';
  requested_at: string | null;
  approved_at: string | null;
  expires_at: string | null;
}

export interface SupportCall {
  method: 'list_open_requests' | 'approve_access' | 'revoke_access';
  name?: string;
  allowed_for?: string;
}

export const pressSupportState = {
  requests: [] as SampleSupportRequest[],
  calls: [] as SupportCall[],
  next: 1,
};

export function resetPressSupportState(): void {
  pressSupportState.requests = [];
  pressSupportState.calls = [];
  pressSupportState.next = 1;
}

/** Opens one pending request. Scenarios and the test endpoint use it. */
export function openSampleSupportRequest(body: Record<string, unknown> = {}): SampleSupportRequest {
  const row: SampleSupportRequest = {
    name: `SUP-${String(pressSupportState.next++).padStart(4, '0')}`,
    sites: ['ornek.example.test'],
    operator_name: 'operator_name' in body ? (body.operator_name as string | null) : 'Örnek Kişi',
    administrator: body.administrator === true,
    scope: body.administrator === true ? null : ((body.scope as 'view' | 'follow') ?? 'view'),
    reason: typeof body.reason === 'string' ? body.reason : 'Fatura ekranındaki hatayı incelemek',
    status: 'Pending',
    requested_at: new Date().toISOString(),
    approved_at: null,
    expires_at: null,
  };
  pressSupportState.requests.unshift(row);
  return row;
}

const press = (method: string) => `${SAMPLE_PRESS_URL}/api/method/${method}`;
const message = (body: unknown) => HttpResponse.json({ message: body });
const refused = () =>
  HttpResponse.json({ exc_type: 'PermissionError', _server_messages: '[]' }, { status: 403 });
const missing = () =>
  HttpResponse.json({ exc_type: 'DoesNotExistError', _server_messages: '[]' }, { status: 404 });

async function readBody(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => ({}));
  return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
}

/** The contract requires the CSRF header on every call. */
const hasCsrf = (request: Request) => request.headers.has('X-Frappe-CSRF-Token');

export const pressSupportHandlers = [
  http.post('*/__mock/destek/istek', async ({ request }) => {
    const row = openSampleSupportRequest(await readBody(request));
    return HttpResponse.json({ name: row.name });
  }),
  http.get('*/__mock/destek/kayit', () => HttpResponse.json(pressSupportState.calls)),
  http.post(press('press_tr.api.support_requests.list_open_requests'), ({ request }) => {
    if (!hasCsrf(request)) return refused();
    pressSupportState.calls.push({ method: 'list_open_requests' });
    const now = Date.now();
    const open = pressSupportState.requests.filter(
      (row) => row.status === 'Pending' || Date.parse(row.expires_at ?? '') > now,
    );
    return message({ requests: open, has_next_page: false });
  }),
  http.post(press('press_tr.api.support.approve_access'), async ({ request }) => {
    if (!hasCsrf(request)) return refused();
    const body = await readBody(request);
    const name = String(body.name ?? '');
    const allowed = String(body.allowed_for ?? '3');
    pressSupportState.calls.push({ method: 'approve_access', name, allowed_for: allowed });
    const row = pressSupportState.requests.find((item) => item.name === name);
    if (!row) return missing();
    if (row.status !== 'Pending' || !['3', '6', '12', '24'].includes(allowed)) return refused();
    const approved = new Date();
    row.status = 'Accepted';
    row.approved_at = approved.toISOString();
    row.expires_at = new Date(approved.getTime() + Number(allowed) * 3_600_000).toISOString();
    return message({ name, status: 'Accepted', expires_at: row.expires_at });
  }),
  http.post(press('press_tr.api.support.revoke_access'), async ({ request }) => {
    if (!hasCsrf(request)) return refused();
    const body = await readBody(request);
    const name = String(body.name ?? '');
    pressSupportState.calls.push({ method: 'revoke_access', name });
    const row = pressSupportState.requests.find((item) => item.name === name);
    if (!row) return missing();
    if (row.status !== 'Accepted') return refused();
    pressSupportState.requests = pressSupportState.requests.filter((item) => item !== row);
    return message({ name, status: 'Revoked' });
  }),
];
