import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OfflineNotice } from './OfflineNotice';

/** Sets the browser's connection state and sends the matching event. */
function setOnline(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
  act(() => {
    window.dispatchEvent(new Event(online ? 'online' : 'offline'));
  });
}

afterEach(() => vi.restoreAllMocks());

describe('OfflineNotice (G-93)', () => {
  it('bağlantı varken uyarı görünmez', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    render(<OfflineNotice />);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('bağlantı kopunca uyarı görünür, bağlantı gelince kalkar', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    render(<OfflineNotice />);

    setOnline(false);
    expect(screen.getByRole('status')).toHaveTextContent(/offline/i);

    setOnline(true);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('sayfa çevrimdışı açılırsa uyarı ilk çizimde görünür', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(<OfflineNotice />);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });
});
