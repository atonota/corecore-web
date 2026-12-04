import { describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/api/errors';
import { createShellViewData } from './view-data';

const meta = (name: string, module: string) => ({
  status: 'fresh' as const,
  meta: { schema: { name, module } },
});

/**
 * Global search (G-93). The permission filter stays on the server.
 * The panel sends the text to Frappe's `global_search.search` endpoint and shows what it returns.
 * A type the server marks unreadable (403 at the definition endpoint) is dropped.
 */
describe('createShellViewData global arama', () => {
  it('metni sunucu ucuna gönderir ve kayıt adresini kurar', async () => {
    const requestDocument = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      body: {
        message: [{ doctype: 'Leave Application', name: 'HR-LAP-0001', content: 'Yıllık izin' }],
      },
    });
    const getDocType = vi.fn().mockResolvedValue(meta('Leave Application', 'HR'));
    const data = createShellViewData({ requestDocument, getDocType } as never);
    const signal = new AbortController().signal;

    const hits = await data.search!.search('izin', signal);

    expect(requestDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'GET',
        path: '/api/method/frappe.utils.global_search.search',
        query: expect.objectContaining({ text: 'izin' }),
        signal,
      }),
    );
    expect(hits).toEqual([
      {
        doctype: 'Leave Application',
        name: 'HR-LAP-0001',
        title: 'HR-LAP-0001',
        content: 'Yıllık izin',
        href: '/hr/leave-application/HR-LAP-0001',
      },
    ]);
  });

  it('yalnız kullanıcının görebileceği kayıtlar döner: sunucunun okunamaz dediği tür düşer', async () => {
    const requestDocument = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      body: {
        message: [
          { doctype: 'Leave Application', name: 'HR-LAP-0001', content: 'izin' },
          { doctype: 'Salary Slip', name: 'SAL-0001', content: 'izin maaş' },
        ],
      },
    });
    const getDocType = vi.fn((doctype: string) =>
      doctype === 'Salary Slip'
        ? Promise.reject(new ApiError({ kind: 'forbidden', status: 403 }))
        : Promise.resolve(meta(doctype, 'HR')),
    );
    const data = createShellViewData({ requestDocument, getDocType } as never);

    const hits = await data.search!.search('izin', new AbortController().signal);

    expect(hits.map((h) => h.name)).toEqual(['HR-LAP-0001']);
  });

  it('sunucu hata verirse arama hata verir', async () => {
    const error = new ApiError({ kind: 'forbidden', status: 403 });
    const requestDocument = vi.fn().mockResolvedValue({ ok: false, error });
    const data = createShellViewData({ requestDocument, getDocType: vi.fn() } as never);
    await expect(data.search!.search('izin', new AbortController().signal)).rejects.toBe(error);
  });

  it('geçersiz yanıt hata sayılır', async () => {
    const requestDocument = vi.fn().mockResolvedValue({ ok: true, status: 200, body: {} });
    const data = createShellViewData({ requestDocument, getDocType: vi.fn() } as never);
    await expect(data.search!.search('izin', new AbortController().signal)).rejects.toThrow();
  });
});

describe('createShellViewData okunmamış bildirim sayısı', () => {
  it('sunucudan okunmamış Notification Log sayısını okur', async () => {
    const requestDocument = vi
      .fn()
      .mockResolvedValue({ ok: true, status: 200, body: { message: 4 } });
    const data = createShellViewData({ requestDocument } as never);
    const signal = new AbortController().signal;

    await expect(data.notifications!.loadUnreadCount(signal)).resolves.toBe(4);
    expect(requestDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'GET',
        path: '/api/method/frappe.client.get_count',
        query: { doctype: 'Notification Log', filters: JSON.stringify([['read', '=', 0]]) },
        signal,
      }),
    );
  });

  it('sayı olmayan yanıt hata sayılır', async () => {
    const requestDocument = vi
      .fn()
      .mockResolvedValue({ ok: true, status: 200, body: { message: 'x' } });
    const data = createShellViewData({ requestDocument } as never);
    await expect(
      data.notifications!.loadUnreadCount(new AbortController().signal),
    ).rejects.toThrow();
  });
});
