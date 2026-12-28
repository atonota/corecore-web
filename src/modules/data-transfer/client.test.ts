// G-97 part 3: the personal data request calls the new server endpoint (AJA-6468, AJA-2493).
// Frappe gives the `All` role read access only on `Personal Data Download Request`.
// So the panel cannot create a record through `/api/resource` and gets 403.
// The panel calls `platform_core.api.privacy.request_personal_data` with an empty body.
// The server takes the person from the session. The panel does not send the `user` field.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { createApiClient, createCsrfStore, readApiConfig } from '@/api';
import { SAMPLE_CSRF_TOKEN } from '@/mocks/fixtures';
import { resetMockState } from '@/mocks/handlers';
import { mockServer } from '@/mocks/node';

import { createDataTransferClient, PERSONAL_DATA_METHOD } from './client';

const SITE = 'https://kiraci.example.test';

function setup() {
  const api = createApiClient({
    config: readApiConfig({}, SITE),
    csrf: createCsrfStore(SAMPLE_CSRF_TOKEN),
  });
  return createDataTransferClient(api);
}

interface Seen {
  method: string;
  path: string;
  body: string;
}

/** Records the requests sent to the mock server. Returns the list once the bodies are read. */
function record(): () => Promise<Seen[]> {
  const pending: Promise<Seen>[] = [];
  mockServer.events.on('request:start', ({ request }) => {
    const path = decodeURIComponent(new URL(request.url).pathname);
    pending.push(
      request
        .clone()
        .text()
        .then((body) => ({ method: request.method, path, body })),
    );
  });
  return () => Promise.all(pending);
}

beforeAll(() => mockServer.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  mockServer.resetHandlers();
  mockServer.events.removeAllListeners();
  resetMockState();
});
afterAll(() => mockServer.close());

describe('kişisel veri talebi (requestPersonalData)', () => {
  it('yeni sunucu ucunu çağırır ve kayıt adını döner', async () => {
    const requests = record();
    const result = await setup().requestPersonalData({});
    const seen = await requests();
    expect(result).toEqual({ name: 'PDR-0001' });
    expect(PERSONAL_DATA_METHOD).toBe(
      '/api/method/platform_core.api.privacy.request_personal_data',
    );
    expect(seen.map((s) => `${s.method} ${s.path}`)).toEqual([`POST ${PERSONAL_DATA_METHOD}`]);
  });

  it('user alanını göndermez, gövde boştur', async () => {
    const requests = record();
    await setup().requestPersonalData({});
    const seen = await requests();
    expect(seen).toHaveLength(1);
    const body = seen[0]!.body;
    expect(body === '' || body === '{}').toBe(true);
    expect(body).not.toContain('user');
  });

  it('eski /api/resource yolunu kullanmaz', async () => {
    const requests = record();
    await setup().requestPersonalData({});
    const seen = await requests();
    expect(seen.some((s) => s.path.startsWith('/api/resource'))).toBe(false);
    expect(seen.some((s) => s.path.includes('Personal Data Download Request'))).toBe(false);
  });

  it('sahte sunucu kişiyi adlandıran gövdeyi sunucu gibi 400 ile reddeder', async () => {
    const response = await fetch(`${SITE}${PERSONAL_DATA_METHOD}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Frappe-CSRF-Token': SAMPLE_CSRF_TOKEN },
      body: JSON.stringify({ user: 'baska@example.invalid' }),
    });
    expect(response.status).toBe(400);
  });
});
