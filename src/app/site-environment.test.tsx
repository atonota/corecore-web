// The environment label from the server reply to the identity strip. The real shell is rendered.
import { fireEvent, render, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';

import { createPlatformSession } from '@/auth';
import { SAMPLE_CSRF_TOKEN, sampleBootstrap } from '@/mocks/fixtures';
import { resetMockState } from '@/mocks/handlers';
import { mockServer } from '@/mocks/node';

import { Root } from './Root';

const SITE = 'https://kiraci.example.test';
const BOOTSTRAP = '*/api/method/platform_core.api.shell.get_bootstrap';
const SLOW = 15_000;

const reply = (environment?: string) =>
  HttpResponse.json({
    message: { ...sampleBootstrap, ...(environment ? { environment } : {}) },
  });

/** Every environment text the strip has shown, in order. */
let seen: string[] = [];
let observer: MutationObserver | undefined;

function open(dataMode: 'live' | 'example' = 'live') {
  const session = createPlatformSession({
    env: { VITE_SITE_URL: SITE },
    origin: SITE,
    document,
    navigate: vi.fn(),
    currentPath: () => '/',
    csrfToken: SAMPLE_CSRF_TOKEN,
  });
  seen = [];
  observer = new MutationObserver(() => {
    const text = document.querySelector('.shell-environment dd')?.textContent;
    if (text && text !== seen.at(-1)) seen.push(text);
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  render(<Root session={session} engines={false} dataMode={dataMode} />);
}

/** The module environment chunk has arrived: only then could the strip name the data mode. */
const modulesReady = () => import('@/shell/view-data/modules').then(() => settle());
const settle = () => new Promise((resolve) => setTimeout(resolve, 200));

beforeAll(async () => {
  mockServer.listen({ onUnhandledFrame: 'error' });
  await import('@/shell');
}, 30_000);
afterEach(() => {
  observer?.disconnect();
  mockServer.resetHandlers();
  resetMockState();
});
afterAll(() => mockServer.close());

it.each([
  ['test', /^(Deneme|Test)$/],
  ['live', /^(Canlı|Live)$/],
  [undefined, /^(Canlı|Live)$/],
])(
  'reply with environment %s decides the label',
  async (environment, label) => {
    mockServer.use(http.get(BOOTSTRAP, () => reply(environment)));
    open();
    await waitFor(() => expect(seen.at(-1)).toMatch(label), { timeout: SLOW });
  },
  SLOW,
);

it(
  'a name the panel does not know is not shown as Live',
  async () => {
    mockServer.use(http.get(BOOTSTRAP, () => reply('staging')));
    open();
    await waitFor(() => expect(seen).not.toEqual([]), { timeout: SLOW });
    await modulesReady();
    // The readable reply also brings the language, so the same label may appear in two languages.
    expect(seen.filter((text) => !/^(Doğrulanıyor|Checking)$/.test(text))).toEqual([]);
  },
  SLOW * 2,
);

it(
  'an unreadable reply never shows Live; a later return to the tab corrects the label',
  async () => {
    let broken = true;
    let calls = 0;
    mockServer.use(
      http.get(BOOTSTRAP, () => {
        calls += 1;
        return broken ? new HttpResponse(null, { status: 500 }) : reply('test');
      }),
    );
    open();
    await waitFor(() => expect(seen).not.toEqual([]), { timeout: SLOW });
    await modulesReady();
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatch(/^(Doğrulanıyor|Checking)$/);

    broken = false;
    calls = 0;
    fireEvent(document, new Event('visibilitychange'));
    await waitFor(() => expect(seen.at(-1)).toMatch(/^(Deneme|Test)$/), { timeout: SLOW });
    expect(seen).toHaveLength(2);
    // The label reuses the two replies the panel already asks for: terms and menu.
    expect(calls).toBe(2);
  },
  SLOW * 2,
);

it(
  'a reply later than the boot wait never shows Live and then shows the trial label',
  async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    mockServer.use(
      http.get(BOOTSTRAP, async () => {
        await gate;
        return reply('test');
      }),
    );
    open();
    await waitFor(() => expect(seen).not.toEqual([]), { timeout: SLOW });
    await modulesReady();
    expect(seen.at(-1)).toMatch(/^(Doğrulanıyor|Checking)$/);
    release();
    await waitFor(() => expect(seen.at(-1)).toMatch(/^(Deneme|Test)$/), { timeout: SLOW });
    expect(seen).toHaveLength(2);
  },
  SLOW * 2,
);

it(
  'sample data keeps the trial label when the reply cannot be read',
  async () => {
    mockServer.use(http.get(BOOTSTRAP, () => new HttpResponse(null, { status: 500 })));
    open('example');
    await waitFor(() => expect(seen.at(-1)).toMatch(/^(Deneme|Test)$/), { timeout: SLOW });
  },
  SLOW * 2,
);
