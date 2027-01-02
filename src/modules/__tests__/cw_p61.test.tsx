/**
 * CW-P61 part 1: the mock server serves sample leads and opportunities, and the shell menu links
 * both under the CRM group to the shared list route.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { toShellSidebars } from '@/app/sidebar-menu';
import { SAMPLE_CSRF_TOKEN } from '@/mocks/fixtures';
import { resetMockState } from '@/mocks/handlers';
import { applyMockScenario } from '@/mocks/scenarios';
import { mockServer } from '@/mocks/node';

const SITE = 'https://kiraci.example.test';
const headers = { 'Content-Type': 'application/json', 'X-Frappe-CSRF-Token': SAMPLE_CSRF_TOKEN };
interface Body {
  data: Record<string, unknown> & { name: string; modified: string };
}

async function call(path: string, method = 'GET', body?: object) {
  const init = body ? { method, headers, body: JSON.stringify(body) } : { method };
  const response = await fetch(SITE + path, init);
  return { status: response.status, ...((await response.json()) as Body & { message: never }) };
}
const search = (doctype: string, field: string, text: string) =>
  call(
    `/api/v2/document/${doctype}?fields=${JSON.stringify(['name', field])}&filters=` +
      encodeURIComponent(JSON.stringify(text ? [[field, 'like', `%${text}%`]] : [])),
  );

beforeAll(() => mockServer.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => applyMockScenario('crm-ornek'));
afterEach(() => resetMockState());
afterAll(() => mockServer.close());

describe('mock', () => {
  it('serves both definitions and filters the list by the search text', async () => {
    for (const doctype of ['Lead', 'Opportunity']) {
      const meta = await call(`/api/method/platform_core.api.meta.get_doctype?doctype=${doctype}`);
      expect(meta.status).toBe(200);
      expect((meta.message as { schema: { name: string } }).schema.name).toBe(doctype);
    }
    expect((await search('Lead', 'lead_name', '')).data).toHaveLength(3);
    expect((await search('Lead', 'lead_name', 'aday 2')).data).toEqual([
      { name: 'CRM-LEAD-2026-00002', lead_name: 'Örnek Aday 2' },
    ]);
  });

  it('keeps a PUT change in the record, the list and the search', async () => {
    const path = '/api/resource/Lead/CRM-LEAD-2026-00001';
    const { modified } = (await call(path)).data;
    expect((await call(path, 'PUT', { lead_name: 'X', modified: 'eski' })).status).toBe(417);
    expect((await call(path, 'PUT', { lead_name: 'Değişen Aday', modified })).status).toBe(200);
    expect((await call(path)).data.lead_name).toBe('Değişen Aday');
    expect((await search('Lead', 'lead_name', 'değişen')).data).toEqual([
      { name: 'CRM-LEAD-2026-00001', lead_name: 'Değişen Aday' },
    ]);
  });

  it('creates an opportunity that the search then returns', async () => {
    expect((await call('/api/resource/Opportunity', 'POST', { party_name: 'F' })).status).toBe(417);
    const { data } = await call('/api/resource/Opportunity', 'POST', { title: 'Yeni fırsat' });
    expect((await search('Opportunity', 'title', 'yeni')).data).toEqual([
      { name: data.name, title: 'Yeni fırsat' },
    ]);
  });

  it('links Leads and Opportunities under the CRM menu group', async () => {
    resetMockState();
    const empty = await call('/api/method/platform_core.api.shell.get_bootstrap');
    expect(JSON.stringify(empty.message)).not.toContain('Opportunity');
    applyMockScenario('crm-ornek');
    const boot = (await call('/api/method/platform_core.api.shell.get_bootstrap')).message as {
      sidebars: Parameters<typeof toShellSidebars>[0];
      installed_apps: string[];
    };
    const crm = toShellSidebars(boot.sidebars, boot.installed_apps).find((g) => g.label === 'CRM');
    // The menu opens `/<module>/<doctype>`, the shared list route: `/crm/Lead`, `/crm/Opportunity`.
    expect(crm?.module).toBe('crm');
    expect(crm?.links).toEqual([
      { label: 'Leads', doctype: 'Lead' },
      { label: 'Opportunities', doctype: 'Opportunity' },
    ]);
  });
});
