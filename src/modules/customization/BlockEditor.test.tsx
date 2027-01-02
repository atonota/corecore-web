// CW-P185: block add, order and undo on the customisation page, through the real SDK and a fake Frappe.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError, createWorkspaceBlockClient, type ApiClient } from '@/api';

import { ModuleProvider } from '../runtime';
import CustomizationPage from './Page';
import type { CustomizationClient } from './client';

/** Fake Frappe site: one Workspace whose content `save_page` replaces. Only one number card is readable. */
function fakeFrappe() {
  const site = {
    content: JSON.stringify([
      { id: 'h1', type: 'header', data: {} },
      { id: 'c1', type: 'chart', data: { chart_name: 'sales-trend' } },
    ]),
  };
  const api: Pick<ApiClient, 'listDocuments' | 'requestDocument'> = {
    listDocuments: vi.fn(async (doctype: string) => {
      if (doctype === 'Custom HTML Block') throw new ApiError({ kind: 'forbidden', status: 403 });
      const rows = { 'Dashboard Chart': [{ name: 'sales-trend', chart_name: 'Satış eğilimi' }] };
      const cards = [{ name: 'open-orders', label: 'Açık siparişler' }];
      return {
        data: doctype === 'Number Card' ? cards : (rows['Dashboard Chart'] ?? []),
        hasNextPage: false,
      };
    }),
    requestDocument: vi.fn(async (request) => {
      if (request.method === 'POST') {
        site.content = String((request.body as { blocks: string }).blocks);
        return { ok: true as const, status: 200, etag: undefined, body: { message: {} } };
      }
      if (request.path.includes('Custom%20Workspace'))
        return {
          ok: false as const,
          error: new ApiError({ kind: 'not_found', status: 404 }),
          body: {},
        };
      return {
        ok: true as const,
        status: 200,
        etag: undefined,
        body: { data: { public: 1, content: site.content } },
      };
    }),
  };
  const client = {
    listDocTypes: vi.fn(async () => []),
    listWorkspaces: vi.fn(async () => [
      { name: 'HR', title: 'İnsan kaynakları', hidden: false, sequence: 1, locked: false },
    ]),
    blocks: createWorkspaceBlockClient(api),
  } as unknown as CustomizationClient;
  return { site, client };
}

function renderPage(client: CustomizationClient) {
  render(
    <ModuleProvider
      value={{
        tenant: 'kiraci-a',
        user: 'user@example.invalid',
        mode: 'example',
        locale: 'tr',
        client: { customization: async () => client },
      }}
    >
      <CustomizationPage />
    </ModuleProvider>,
  );
}

async function openBlocks() {
  fireEvent.click(await screen.findByRole('button', { name: 'Düzenle' }));
  return screen.findByRole('list', { name: 'Sayfa blokları' });
}

const order = (list: HTMLElement) =>
  within(list)
    .getAllByRole('listitem')
    .map((item) => item.firstChild?.textContent);

afterEach(cleanup);

describe('Workspace block editor', () => {
  it('offers only permitted blocks, keeps focus on a moved block, undoes and keeps the saved order', async () => {
    const { site, client } = fakeFrappe();
    renderPage(client);
    let list = await openBlocks();
    expect(order(list)).toEqual(['header', 'Satış eğilimi']);

    // The chart is already on the page and the HTML block is forbidden: only the number card is offered.
    fireEvent.mouseDown(screen.getByLabelText('Hazır blok'));
    await screen.findByText('Açık siparişler', { selector: '.ant-select-item-option-content' });
    const offered = [...document.querySelectorAll('.ant-select-item-option-content')];
    expect(offered.map((option) => option.textContent)).toEqual(['Açık siparişler']);
    fireEvent.click(
      await screen.findByText('Açık siparişler', { selector: '.ant-select-item-option-content' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Bloğu ekle' }));
    expect(order(list)).toEqual(['header', 'Satış eğilimi', 'Açık siparişler']);

    // Focus moves to the added block instead of the now disabled add button.
    const up = screen.getByRole('button', { name: 'Yukarı taşı: Açık siparişler' });
    await waitFor(() => expect(document.activeElement).toBe(up));
    fireEvent.click(up);
    fireEvent.click(screen.getByRole('button', { name: 'Yukarı taşı: Açık siparişler' }));
    expect(order(list)).toEqual(['Açık siparişler', 'header', 'Satış eğilimi']);
    // At the top the "up" button is disabled, so focus moves to the same block's "down" button.
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Aşağı taşı: Açık siparişler' }),
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Geri al' }));
    expect(order(list)).toEqual(['header', 'Açık siparişler', 'Satış eğilimi']);

    fireEvent.click(screen.getByRole('button', { name: 'Blokları kaydet' }));
    expect(await screen.findByText('Bloklar kaydedildi.')).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Sayfa blokları' })),
    );
    expect(JSON.parse(site.content).map((block: { type: string }) => block.type)).toEqual([
      'header',
      'number_card',
      'chart',
    ]);

    // Close and reopen: the order comes back from Frappe unchanged.
    fireEvent.click(screen.getByRole('button', { name: 'Formu kapat' }));
    list = await openBlocks();
    await waitFor(() =>
      expect(order(list)).toEqual(['header', 'Açık siparişler', 'Satış eğilimi']),
    );
    expect(screen.getByRole('button', { name: 'Geri al' })).toHaveProperty('disabled', true);
  });
});
