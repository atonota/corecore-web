/**
 * CW-P20: the mock server checks the missing key count request like Frappe does (CSRF rule).
 * A beacon cannot set headers, so the token arrives in the body as `csrf_token`.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { SAMPLE_CSRF_TOKEN } from './fixtures';
import { mockState, resetMockState } from './handlers';
import { mockServer } from './node';

const URL_OF_COUNTS =
  'https://kiraci.example.test/api/method/platform_core.api.locale.record_missing_keys';
const entries = [{ key: 'controls.switch.status.on', locale: 'fi-FI', count: 1 }];

function post(body: unknown) {
  return fetch(URL_OF_COUNTS, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

beforeAll(() => mockServer.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  mockServer.resetHandlers();
  resetMockState();
});
afterAll(() => mockServer.close());

describe('sahte sunucu: eksik anahtar sayımı CSRF kuralına uyar (CW-P20)', () => {
  it('belirteci olmayan ya da yanlış olan sayım reddedilir', async () => {
    expect((await post({ entries })).status).toBe(400);
    expect((await post({ csrf_token: 'yanlis', entries })).status).toBe(400);
    expect(mockState.missingKeyBeacons).toEqual([]);
  });

  it('doğru belirteçli sayım kabul edilir; kayıtta belirteç kalmaz', async () => {
    expect((await post({ csrf_token: SAMPLE_CSRF_TOKEN, entries })).status).toBe(204);
    expect(mockState.missingKeyBeacons).toEqual([{ entries }]);
  });
});
