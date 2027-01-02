// CW-P185: the Workspace block order is read and saved through Frappe's own editor API (`save_page`).
import { describe, expect, it, vi } from 'vitest';

import type { ApiClient, DocumentRequest } from './client';
import { ApiError } from './errors';
import { createWorkspaceBlockClient, newLayoutBlock } from './workspace-blocks';

const CONTENT = JSON.stringify([
  { id: 'h1', type: 'header', data: { text: 'Özet' } },
  { id: 'c1', type: 'chart', data: { chart_name: 'a-sales-trend', col: 12 } },
]);

function fakeApi(docs: Record<string, Record<string, unknown>>, permitted = ['a-open-orders']) {
  const posts: DocumentRequest[] = [];
  const api: Pick<ApiClient, 'listDocuments' | 'requestDocument'> = {
    listDocuments: vi.fn(async (doctype: string) => ({
      data: doctype === 'Number Card' ? permitted.map((name) => ({ name, label: name })) : [],
      hasNextPage: false,
    })),
    requestDocument: vi.fn(async (request: DocumentRequest) => {
      if (request.method === 'POST') {
        posts.push(request);
        return { ok: true as const, status: 200, etag: undefined, body: { message: {} } };
      }
      const doc = docs[decodeURIComponent(request.path.split('/').slice(4).join('/'))];
      return doc
        ? { ok: true as const, status: 200, etag: undefined, body: { data: doc } }
        : { ok: false as const, error: new ApiError({ kind: 'not_found', status: 404 }), body: {} };
    }),
  };
  return { api, posts };
}

describe('Workspace block layout SDK', () => {
  it('reads the site customisation before the base Workspace and keeps every block', async () => {
    const { api } = fakeApi({
      'Workspace/Satış': { name: 'Satış', public: 1, content: '[]' },
      'Custom Workspace/Satış': { name: 'Satış', content: CONTENT },
    });
    const layout = await createWorkspaceBlockClient(api).readLayout('Satış');
    expect(layout.public).toBe(true);
    expect(layout.blocks.map((block) => [block.type, block.label])).toEqual([
      ['header', 'Özet'],
      ['chart', 'a-sales-trend'],
    ]);
  });

  it('saves the new order and the added widget rows with save_page', async () => {
    const { api, posts } = fakeApi({ 'Workspace/Satış': { public: 0, content: CONTENT } });
    const client = createWorkspaceBlockClient(api);
    const layout = await client.readLayout('Satış');
    const added = newLayoutBlock({ kind: 'number_card', name: 'a-open-orders', label: 'Açık' });
    await client.saveLayout('Satış', { ...layout, blocks: [added, ...layout.blocks.reverse()] });
    expect(posts[0]?.path).toBe('/api/method/frappe.desk.doctype.workspace.workspace.save_page');
    const body = posts[0]?.body as {
      name: string;
      public: number;
      blocks: string;
      new_widgets: string;
    };
    expect(body.name).toBe('Satış');
    expect(body.public).toBe(0);
    expect(JSON.parse(body.blocks).map((block: { id: string }) => block.id)).toEqual([
      added.id,
      'c1',
      'h1',
    ]);
    expect(JSON.parse(body.new_widgets)).toEqual({
      number_card: [{ number_card_name: 'a-open-orders', label: 'a-open-orders' }],
    });
  });

  it('refuses to save a block the user is no longer permitted to add', async () => {
    const { api, posts } = fakeApi({ 'Workspace/Satış': { public: 1, content: '[]' } }, []);
    const client = createWorkspaceBlockClient(api);
    const added = newLayoutBlock({ kind: 'number_card', name: 'a-open-orders', label: 'Açık' });
    await expect(
      client.saveLayout('Satış', { public: true, blocks: [added] }),
    ).rejects.toMatchObject({ kind: 'forbidden' });
    expect(posts).toHaveLength(0);
  });
});
