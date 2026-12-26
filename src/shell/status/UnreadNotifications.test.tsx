import { act, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ViewDataProvider, type ShellViewData } from '../view-data';
import { UnreadNotifications } from './UnreadNotifications';
import { renderInTurkish as render } from '@/shell/testing/renderInTurkish';

function withData(data: ShellViewData, children: ReactNode) {
  return <ViewDataProvider value={data}>{children}</ViewDataProvider>;
}

afterEach(() => vi.restoreAllMocks());

describe('UnreadNotifications (G-93)', () => {
  it('okunmamış bildirim sayısını gösterir, ekran okuyucu sayıyı okur', async () => {
    const loadUnreadCount = vi.fn().mockResolvedValue(3);
    render(withData({ notifications: { loadUnreadCount } }, <UnreadNotifications />));
    const counter = await screen.findByRole('img', { name: '3 unread notifications' });
    expect(counter).toHaveTextContent('3');
  });

  it('tek bildirimde tekil ad kullanır', async () => {
    const loadUnreadCount = vi.fn().mockResolvedValue(1);
    render(withData({ notifications: { loadUnreadCount } }, <UnreadNotifications />));
    expect(await screen.findByRole('img', { name: '1 unread notification' })).toBeVisible();
  });

  it('okunmamış bildirim yoksa sayaç görünmez', async () => {
    const loadUnreadCount = vi.fn().mockResolvedValue(0);
    render(withData({ notifications: { loadUnreadCount } }, <UnreadNotifications />));
    await waitFor(() => expect(loadUnreadCount).toHaveBeenCalled());
    expect(screen.queryByRole('img', { name: /unread/ })).toBeNull();
  });

  it('istek başarısız olursa uydurma sayı görünmez', async () => {
    const loadUnreadCount = vi.fn().mockRejectedValue(new Error('ağ'));
    render(withData({ notifications: { loadUnreadCount } }, <UnreadNotifications />));
    await waitFor(() => expect(loadUnreadCount).toHaveBeenCalled());
    expect(screen.queryByRole('img', { name: /unread/ })).toBeNull();
  });

  it('bağlantı yoksa sayaç çizilmez', () => {
    render(withData({}, <UnreadNotifications />));
    expect(screen.queryByRole('img', { name: /unread/ })).toBeNull();
  });

  it('99 üstünde rozet 99+ gösterir, ad tam sayıyı söyler', async () => {
    const loadUnreadCount = vi.fn().mockResolvedValue(120);
    render(withData({ notifications: { loadUnreadCount } }, <UnreadNotifications />));
    const counter = await screen.findByRole('img', { name: '120 unread notifications' });
    expect(counter).toHaveTextContent('99+');
  });

  it('bağlantı geri gelince sayıyı yeniden okur', async () => {
    const loadUnreadCount = vi.fn().mockResolvedValueOnce(2).mockResolvedValueOnce(5);
    render(withData({ notifications: { loadUnreadCount } }, <UnreadNotifications />));
    await screen.findByRole('img', { name: '2 unread notifications' });
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(await screen.findByRole('img', { name: '5 unread notifications' })).toBeVisible();
  });
});
