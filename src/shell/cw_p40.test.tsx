// CW-P40: the support access band, the open session indicator and the end button.
// The tests render the product component with the live client. The Press server is a fake that
// follows `contracts/openapi/press_tr-support.openapi.yaml`. No live system is contacted.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  createMemoryShareChannel,
  createSupportSession,
  ScreenShareProvider,
  type MemoryShareChannel,
} from './screen-share';
import { createSupportAccessClient, SUPPORT_ACCESS_PATHS } from './support-access/client';
import { readSupportAccessConfig } from './support-access/config';
import { parseSupportRequestPage, remainingParts } from './support-access/model';
import SupportAccess from './support-access/SupportAccess';
import { render } from './testing/turkish';

const ORIGIN = 'https://press.example.test';
const HOUR = 3_600_000;

interface Row {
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

interface Call {
  path: string;
  body: Record<string, unknown>;
  csrf: string | null;
  credentials: RequestCredentials | undefined;
}

/** A fake Press server. Only the team owner gets rows, as the contract says. */
function fakePress({ owner = true, rows = [] as Row[] } = {}) {
  const state = { rows: [...rows], calls: [] as Call[], down: false };
  const reply = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  const fetch: typeof globalThis.fetch = async (input, init) => {
    if (state.down) throw new TypeError('Failed to fetch');
    const url = new URL(String(input));
    const headers = new Headers(init?.headers);
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    state.calls.push({
      path: url.pathname,
      body,
      csrf: headers.get('X-Frappe-CSRF-Token'),
      credentials: init?.credentials,
    });
    if (url.origin !== ORIGIN || init?.method !== 'POST') return reply(404, {});
    if (!headers.has('X-Frappe-CSRF-Token')) return reply(403, {});
    const row = state.rows.find((item) => item.name === body['name']);
    switch (url.pathname) {
      case SUPPORT_ACCESS_PATHS.list:
        return reply(200, {
          message: { requests: owner ? state.rows : [], has_next_page: false },
        });
      case SUPPORT_ACCESS_PATHS.approve: {
        if (!owner || !row || row.status !== 'Pending') return reply(403, {});
        row.status = 'Accepted';
        row.approved_at = new Date().toISOString();
        row.expires_at = new Date(Date.now() + Number(body['allowed_for']) * HOUR).toISOString();
        return reply(200, { message: { name: row.name, status: 'Accepted' } });
      }
      case SUPPORT_ACCESS_PATHS.revoke: {
        if (!owner || !row || row.status !== 'Accepted') return reply(403, {});
        state.rows = state.rows.filter((item) => item !== row);
        return reply(200, { message: { name: row.name, status: 'Revoked' } });
      }
      default:
        return reply(404, {});
    }
  };
  return { state, fetch };
}

function pending(more: Partial<Row> = {}): Row {
  return {
    name: 'SUP-0001',
    sites: ['ornek.example.test'],
    operator_name: 'Örnek Kişi',
    administrator: false,
    scope: 'view',
    reason: 'Fatura ekranındaki hatayı incelemek',
    status: 'Pending',
    requested_at: '2026-12-29T09:00:00Z',
    approved_at: null,
    expires_at: null,
    ...more,
  };
}

function show(press: ReturnType<typeof fakePress>) {
  const session = createSupportSession();
  const channels: MemoryShareChannel[] = [];
  const client = createSupportAccessClient({
    origin: ORIGIN,
    csrfToken: () => 'ornek-belirtec',
    fetch: press.fetch,
  });
  let driven = 0;
  render(
    <ScreenShareProvider
      enabled
      session={session}
      showBar={false}
      openChannel={() => {
        const channel = createMemoryShareChannel();
        channels.push(channel);
        return channel;
      }}
    >
      <SupportAccess client={client} session={session} onDrive={() => (driven += 1)} />
      <main id="main">İçerik</main>
    </ScreenShareProvider>,
  );
  return { session, channels, driven: () => driven };
}

const sharing = (press: ReturnType<typeof fakePress>) =>
  press.state.calls.filter((call) => call.path !== SUPPORT_ACCESS_PATHS.list);

beforeEach(() => sessionStorage.clear());
afterEach(() => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
});

describe('CW-P40 support access band', () => {
  it('CW-P40-A: a pending request shows the band and nothing is shared before approval', async () => {
    const press = fakePress({ rows: [pending()] });
    const { session, channels } = show(press);
    const band = await screen.findByRole('region', { name: 'Destek erişimi isteği' });
    expect(band).toHaveTextContent('Örnek Kişi destek ekibinden erişim istiyor.');
    const terms = within(band)
      .getAllByRole('term')
      .map((node) => node.textContent);
    const values = within(band)
      .getAllByRole('definition')
      .map((node) => node.textContent);
    expect(terms).toEqual(['Kapsam', 'Gerekçe', 'Süre']);
    expect(values).toEqual([
      'Sitenizi görüntüleme',
      'Fatura ekranındaki hatayı incelemek',
      '3 saat',
    ]);
    const approve = within(band).getByRole('button', { name: 'Onayla' });
    const decline = within(band).getByRole('button', { name: 'Reddet' });
    expect(approve.className).toBe(decline.className);
    // Only the list was read. No approval, no share channel, no share session.
    expect(sharing(press)).toEqual([]);
    expect(channels).toHaveLength(0);
    expect(session.status()).toBe('idle');
    expect(press.state.calls[0]).toMatchObject({ csrf: 'ornek-belirtec', credentials: 'include' });
  });

  it('shows a general name when the operator has no full name', async () => {
    show(fakePress({ rows: [pending({ operator_name: null })] }));
    const band = await screen.findByRole('region', { name: 'Destek erişimi isteği' });
    expect(band).toHaveTextContent('Bir destek görevlisi destek ekibinden erişim istiyor.');
  });

  it('approving calls approve_access, starts the share and shows the time left', async () => {
    const press = fakePress({ rows: [pending({ scope: 'follow' })] });
    const { session, channels, driven } = show(press);
    const band = await screen.findByRole('region', { name: 'Destek erişimi isteği' });
    fireEvent.click(within(band).getByRole('button', { name: 'Onayla' }));
    const indicator = await screen.findByRole('region', { name: 'Açık destek oturumu' });
    expect(sharing(press)).toEqual([
      expect.objectContaining({
        path: SUPPORT_ACCESS_PATHS.approve,
        body: { name: 'SUP-0001', allowed_for: '3' },
      }),
    ]);
    expect(indicator).toHaveTextContent('Destek oturumu açık: Örnek Kişi.');
    expect(within(indicator).getByTestId('support-remaining')).toHaveTextContent(
      /^Kalan süre: [23] sa \d+ dk$/,
    );
    expect(within(indicator).getByRole('button', { name: 'Oturumu bitir' })).toHaveFocus();
    expect(screen.queryByRole('region', { name: 'Destek erişimi isteği' })).toBeNull();
    expect(session.status()).toBe('approved');
    expect(channels).toHaveLength(1);
    expect(driven()).toBe(1);
  });

  it('CW-P40-B: "Oturumu bitir" calls revoke_access and closes the indicator', async () => {
    const accepted = pending({
      status: 'Accepted',
      approved_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 2 * HOUR).toISOString(),
    });
    const press = fakePress({ rows: [accepted] });
    const { session, channels } = show(press);
    const indicator = await screen.findByRole('region', { name: 'Açık destek oturumu' });
    await waitFor(() => expect(session.status()).toBe('approved'));
    fireEvent.click(within(indicator).getByRole('button', { name: 'Oturumu bitir' }));
    // The share stops at once, before the server answers.
    expect(session.status()).toBe('ended');
    expect(channels[0]?.closed).toBe(true);
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Açık destek oturumu' })).toBeNull(),
    );
    expect(sharing(press)).toEqual([
      expect.objectContaining({ path: SUPPORT_ACCESS_PATHS.revoke, body: { name: 'SUP-0001' } }),
    ]);
    expect(screen.getByRole('status', { hidden: true })).toHaveTextContent('Destek oturumu bitti.');
    expect(document.getElementById('main')).toHaveFocus();
  });

  it('stops the share at once when the connection drops', async () => {
    const accepted = pending({
      status: 'Accepted',
      expires_at: new Date(Date.now() + HOUR).toISOString(),
    });
    const press = fakePress({ rows: [accepted] });
    const { session, channels } = show(press);
    const indicator = await screen.findByRole('region', { name: 'Açık destek oturumu' });
    await waitFor(() => expect(session.status()).toBe('approved'));
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(session.status()).toBe('ended');
    expect(channels[0]?.closed).toBe(true);
    expect(indicator).toHaveTextContent('Bağlantı koptu. Paylaşım durdu.');
    expect(within(indicator).getByRole('button', { name: 'Oturumu bitir' })).toBeVisible();
  });

  it('declining sends nothing and shares nothing', async () => {
    const press = fakePress({ rows: [pending()] });
    const { session, channels } = show(press);
    const band = await screen.findByRole('region', { name: 'Destek erişimi isteği' });
    fireEvent.click(within(band).getByRole('button', { name: 'Reddet' }));
    expect(screen.queryByRole('region', { name: 'Destek erişimi isteği' })).toBeNull();
    expect(sharing(press)).toEqual([]);
    expect(channels).toHaveLength(0);
    expect(session.status()).toBe('idle');
  });

  it('another team member gets no rows and sees no band', async () => {
    const press = fakePress({ owner: false, rows: [pending()] });
    show(press);
    await waitFor(() => expect(press.state.calls).toHaveLength(1));
    expect(screen.queryByRole('region', { name: 'Destek erişimi isteği' })).toBeNull();
  });
});

describe('CW-P40 setting and model', () => {
  it('is off by default and on only with "on" and a valid Press origin', () => {
    expect(readSupportAccessConfig({})).toBeUndefined();
    expect(readSupportAccessConfig({ VITE_SITE_MANAGER_URL: ORIGIN })).toBeUndefined();
    expect(readSupportAccessConfig({ VITE_SUPPORT_ACCESS: 'on' })).toBeUndefined();
    expect(
      readSupportAccessConfig({ VITE_SUPPORT_ACCESS: 'true', VITE_SITE_MANAGER_URL: ORIGIN }),
    ).toBeUndefined();
    expect(
      readSupportAccessConfig({
        VITE_SUPPORT_ACCESS: 'on',
        VITE_SITE_MANAGER_URL: 'http://x.test',
      }),
    ).toBeUndefined();
    expect(
      readSupportAccessConfig({ VITE_SUPPORT_ACCESS: 'on', VITE_SITE_MANAGER_URL: ORIGIN }),
    ).toEqual({ origin: ORIGIN });
  });

  it('drops rows that do not match the contract', () => {
    const page = parseSupportRequestPage({
      requests: [pending(), { ...pending(), status: 'Revoked' }, { name: 'x' }],
      has_next_page: false,
    });
    expect(page.requests.map((row) => row.name)).toEqual(['SUP-0001']);
    expect(() => parseSupportRequestPage({})).toThrow(TypeError);
  });

  it('rounds the time left up to whole minutes', () => {
    expect(remainingParts(3 * HOUR)).toEqual({ hours: 3, minutes: 0 });
    expect(remainingParts(HOUR + 1)).toEqual({ hours: 1, minutes: 1 });
    expect(remainingParts(1)).toEqual({ hours: 0, minutes: 1 });
  });
});
