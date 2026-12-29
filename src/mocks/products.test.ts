import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';

import { readProducts } from '@/shell/products';

import { SAMPLE_CSRF_TOKEN } from './fixtures';
import { mockState, resetMockState } from './handlers';
import { mockServer } from './node';
import { applyMockScenario } from './scenarios';

beforeAll(() => mockServer.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  mockServer.resetHandlers();
  resetMockState();
});
afterAll(() => mockServer.close());

const call = (body: unknown) =>
  fetch('https://kiraci.example.test/api/method/platform_core.api.app_modules.call', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Frappe-CSRF-Token': SAMPLE_CSRF_TOKEN },
    body: JSON.stringify(body),
  });
const LIST = { module: 'suite_modules', action: 'list_products', params: {} };

it('answers with an empty list for a user without the product role', async () => {
  const response = await call(LIST);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ message: [] });
});

it('lists all products with the paths of the real server in the open scenario', async () => {
  expect(applyMockScenario('urunler-acik')).toBe(true);
  const { message } = (await (await call(LIST)).json()) as { message: unknown };
  expect(readProducts(message)).toEqual([
    { id: 'mail', path: '/mail' },
    { id: 'calendar', path: '/calendar' },
    { id: 'drive', path: '/drive' },
    { id: 'writer', path: '/writer' },
    { id: 'sheets', path: '/sheets' },
    { id: 'slides', path: '/slides' },
    { id: 'draw', path: '/drive/recent?type=drawing' },
    { id: 'meet', path: '/meet' },
  ]);
});

it('refuses a closed module and an unknown action with 403', async () => {
  expect((await call({ ...LIST, action: 'other' })).status).toBe(403);
  mockState.products = null;
  expect((await call(LIST)).status).toBe(403);
});
