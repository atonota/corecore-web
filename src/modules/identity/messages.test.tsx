// The "Identity" page and the status pages speak English and Turkish. The text gate of the panel
// reads only `.tsx` files, so this test covers the catalogues and the drawn pages.
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { toApiError } from '@/api/errors';
import { LanguageProvider } from '@/app/locale';
import { translate } from '@/app/locale/messages';
import NotFoundPage from '@/shell/pages/NotFoundPage';
import { RouteErrorPage } from '@/shell/pages/RouteErrorPage';
import { ViewDataProvider } from '@/shell/view-data';

import { moduleRegistrations } from '../registry';
import { ModuleProvider } from '../runtime';
import { identityMessages, SHARED_TEXTS } from './messages';
import type { IdentityClient } from './model';
import IdentityPage from './Page';

/** Texts that are the same word in both languages. */
const SAME = [
  // The name of the environment is "Test" in Turkish too.
  'test',
  // "Site" is the same word in Turkish.
  'modules.common.tenant',
];
/** The shared texts that this page, its frame and the status pages draw. */
const SHARED = [
  ...SHARED_TEXTS.map((key) => `modules.common.${key}` as const),
  'modules.common.tenant',
  'modules.common.user',
  'modules.common.mode',
  'modules.common.example',
  'modules.common.live',
  'shell.page.notFound',
  'shell.page.notFoundText',
  'shell.page.goHome',
  'shell.page.loadError',
  'shell.page.loadErrorText',
  'collection.state.retry',
] as const;

const TURKISH_LETTER = /[çğıöşüÇĞİÖŞÜ]/;
const { en, tr } = identityMessages;
const label = moduleRegistrations.find(({ id }) => id === 'identity')!.label;
const pairs: [name: string, en: string | undefined, tr: string | undefined][] = [
  ...Object.keys({ ...en, ...tr }).map((key): [string, string, string] => [
    key,
    en[key as keyof typeof en],
    tr[key as keyof typeof tr],
  ]),
  ...SHARED.map((key): [string, string, string] => [
    key,
    translate('en', key),
    translate('tr', key),
  ]),
  ['menu', label.en, label.tr],
];

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});

describe('catalogues', () => {
  it('names the button of the list as the button is named', () => {
    expect(en.uncertainRetry).toContain(`"${translate('en', 'modules.common.retry')}"`);
    expect(tr.uncertainRetry).toContain(`“${translate('tr', 'modules.common.retry')}”`);
  });

  it.each(pairs)('%s has two different texts', (name, english, turkish) => {
    expect(english?.trim()).toBeTruthy();
    expect(turkish?.trim()).toBeTruthy();
    expect(english).not.toMatch(TURKISH_LETTER);
    if (SAME.includes(name)) expect(english).toBe(turkish);
    else expect(english).not.toBe(turkish);
  });
});

/** Everything a person can see or hear: texts, labels, hints and titles. */
function words(): string {
  const parts = [document.body.textContent ?? ''];
  for (const item of document.querySelectorAll('*'))
    for (const name of ['aria-label', 'title', 'placeholder', 'alt', 'aria-description'])
      parts.push(item.getAttribute(name) ?? '');
  return parts.join('\n');
}
const turkishTexts = pairs
  .filter(([name]) => !SAME.includes(name))
  .map(([, , turkish]) => (turkish ?? '').replace('{count}', '').trim());

function expectEnglish() {
  const text = words();
  expect(text.length).toBeGreaterThan(20);
  expect(text.match(new RegExp(`.{0,20}${TURKISH_LETTER.source}.{0,20}`))).toBeNull();
  // A Turkish word without a special letter, for example "Kurum", is found too.
  const found = turkishTexts.filter((turkish) =>
    new RegExp(`(?<![A-Za-z])${turkish.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`).test(
      text,
    ),
  );
  expect(found).toEqual([]);
}

// The sample names are plain English, so every Turkish word on the page comes from the panel.
const OWN = { organization: 'o1', organization_name: 'First Ltd', can_manage: true };
const SHOP = { client_id: 'c1', application_name: 'Shop', environment: 'live' } as const;
const refusal = (status: number, exc_type: string) => toApiError(status, { exc_type });
const listing = {
  account_ready: true,
  service_url: 'https://id.example.test/',
  invitation_url: 'https://id.example.test/invitations',
};

function draw(overrides: Partial<IdentityClient> = {}) {
  const identity: IdentityClient = {
    listOrganizations: () =>
      Promise.resolve({ ...listing, organizations: [OWN, { ...OWN, organization: 'o2' }] }),
    createOrganization: () => Promise.resolve(),
    listApplications: () => Promise.resolve([SHOP]),
    getApplication: () => Promise.resolve({ ...SHOP, redirect_uris: ['https://a.example.test/x'] }),
    registerApplication: (_o, application_name, environment) =>
      Promise.resolve({ client_id: 'c2', application_name, environment }),
    addReturnAddress: () => Promise.resolve(),
    listInvitations: () =>
      Promise.resolve([
        { email: 'a@example.test', status: 'Invited', email_failed: false },
        { email: 'b@example.test', status: 'Accepted', email_failed: false },
      ]),
    inviteMember: () => Promise.resolve({ status: 'Invited' as const, email_queued: true }),
    getUsage: () =>
      Promise.resolve({
        month: '2026-12',
        active_users: 1234,
        free_limit: 10000,
        free_remaining: 8766,
      }),
    ...overrides,
  };
  render(
    <LanguageProvider initialLanguage="en">
      <ViewDataProvider value={{ signOut: () => Promise.reject(new Error('closed')) }}>
        <ModuleProvider
          value={{
            tenant: 'https://site.example.test',
            user: 'person',
            mode: 'example',
            locale: 'en',
            client: { identity: () => Promise.resolve(identity) },
          }}
        >
          <MemoryRouter>
            <IdentityPage />
          </MemoryRouter>
        </ModuleProvider>
      </ViewDataProvider>
    </LanguageProvider>,
  );
  return userEvent.setup();
}
const press = async (user: ReturnType<typeof userEvent.setup>, name: string | RegExp) =>
  user.click(await screen.findByRole('button', { name }));

describe('the page in English', () => {
  it('list, form, numbers and month', async () => {
    const user = draw();
    expectEnglish();
    expect(await screen.findByText('1,234')).toBeVisible();
    expect(screen.getByText('10,000 people')).toBeVisible();
    expect(screen.getByText('December 2026')).toBeVisible();
    expectEnglish();
    await press(user, 'Add application');
    await press(user, 'Add');
    expect(screen.getByText('Fill in this field.')).toBeVisible();
    expectEnglish();
    await user.type(screen.getByLabelText('Application name'), 'New{Enter}');
    expect(await screen.findByText(/The application was added/)).toBeVisible();
    expectEnglish();
  });

  it('detail and its messages', async () => {
    const user = draw();
    await press(user, /Shop/);
    expect(await screen.findByText('Waiting')).toBeVisible();
    expectEnglish();
    const field = screen.getByLabelText('New address');
    for (const value of [
      'x',
      'https://localhost/x',
      'https://a.example.test',
      'https://a.example.test/#',
      'https://A.example.test/x',
      'https://10.0.0.1/x',
      'https://a.example.test:443/x',
      'https://a.example.test/a b',
      'https://a.example.test/x',
    ]) {
      await user.clear(field);
      await user.type(field, `${value}{Enter}`);
      expect(await screen.findByRole('alert')).toBeVisible();
      expectEnglish();
    }
    await user.clear(field);
    await user.type(field, 'https://b.example.test/x{Enter}');
    expect(await screen.findByText('The address was added.')).toBeVisible();
    const email = screen.getByLabelText('E-mail address');
    await user.type(email, 'a{Enter}');
    expect(await screen.findByText(/Type the full e-mail address/)).toBeVisible();
    expectEnglish();
    await user.clear(email);
    await user.type(email, 'c@example.test{Enter}');
    expect(await screen.findByText(/The invitation is saved/)).toBeVisible();
    await press(user, 'Copy invitation page address');
    expect(await screen.findByText('The address was copied.')).toBeVisible();
    expectEnglish();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('blocked'));
    await press(user, 'Copy invitation page address');
    expect(await screen.findByText(/Could not copy/)).toBeVisible();
    expectEnglish();
  });

  it('a result that stays unknown, without an address for accepting', async () => {
    const user = draw({
      listOrganizations: () =>
        Promise.resolve({ ...listing, invitation_url: null, organizations: [OWN] }),
      inviteMember: () => Promise.reject(refusal(503, 'IdentityServiceUnavailable')),
    });
    await press(user, /Shop/);
    expect(await screen.findByText(/invitation page address was not found/)).toBeVisible();
    await user.type(screen.getByLabelText('E-mail address'), 'c@example.test{Enter}');
    expect(await screen.findByText(/The list will be read again soon/)).toBeVisible();
    expectEnglish();
  });

  it.each([
    ['MailFailed', 503, /could not be sent\. No new invitation was saved/],
    ['SenderLimit', 429, /limit of e-mails for 24 hours/],
    [
      'PersonLimit',
      429,
      /Too many invitation e-mails were prepared.*No new invitation was saved.*in 24 hours/,
    ],
    ['MailRefused', 400, /another e-mail address/],
    ['ApplicationDisabled', 400, /This application is closed/],
  ])('an invitation that was refused: %s', async (name, status, text) => {
    const user = draw({
      inviteMember: () => Promise.reject(refusal(status, `IdentityConsole${name}`)),
    });
    await press(user, /Shop/);
    await user.type(await screen.findByLabelText('E-mail address'), 'c@example.test{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    // The result is known, so the page does not wait for the list.
    expect(screen.queryByText(/unknown/)).not.toBeInTheDocument();
    expectEnglish();
  });

  it('an invitation without a new e-mail, and one whose e-mail did not leave', async () => {
    const user = draw({
      listInvitations: () =>
        Promise.resolve([{ email: 'a@example.test', status: 'Invited', email_failed: true }]),
      inviteMember: () => Promise.resolve({ status: 'Invited', email_queued: false }),
    });
    await press(user, /Shop/);
    expect(await screen.findByText(/could not be sent\. Invite the person again/)).toBeVisible();
    await user.type(screen.getByLabelText('E-mail address'), 'a@example.test{Enter}');
    expect(await screen.findByText(/No new e-mail was sent/)).toBeVisible();
    expectEnglish();
  });

  it.each([
    ['not set up', refusal(503, 'IdentityConsoleNotConfigured'), /not set up/],
    ['sign in again', refusal(409, 'IdentityConsoleSignInAgain'), /sign in again/],
    ['no answer', refusal(503, 'IdentityServiceUnavailable'), /not answering/],
    ['refused', refusal(403, 'IdentityConsoleForbidden'), /not allowed/],
    ['session ended', refusal(401, 'SessionExpired'), /session has ended/],
    ['too many requests', refusal(429, 'RateLimitExceededError'), /./],
    ['unknown error', new Error('x'), /./],
  ])('state: %s', async (_name, error, text) => {
    draw({ listOrganizations: () => Promise.reject(error) });
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expectEnglish();
  });

  it('no account, no organization and read only', async () => {
    draw({
      listOrganizations: () =>
        Promise.resolve({ ...listing, account_ready: false, service_url: null, organizations: [] }),
    });
    expect(await screen.findByText(/You have no account/)).toBeVisible();
    expectEnglish();
    cleanup();
    draw({ listOrganizations: () => Promise.resolve({ ...listing, organizations: [] }) });
    expect(await screen.findByText(/You have no organization/)).toBeVisible();
    expectEnglish();
    cleanup();
    draw({
      listOrganizations: () =>
        Promise.resolve({ ...listing, organizations: [{ ...OWN, can_manage: false }] }),
      listApplications: () => Promise.resolve([]),
    });
    expect(await screen.findByText('There are no applications yet.')).toBeVisible();
    expectEnglish();
  });

  it.each([
    ['a sign-in address', 'https://site.example.test/api/method/sign_in.start', 'link'],
    ['no address', undefined, 'button'],
  ])('a change that needs a new sign-in, with %s', async (_name, reauthenticationUrl, role) => {
    const user = draw({
      addReturnAddress: () =>
        Promise.reject(
          Object.assign(refusal(403, 'ReauthenticationRequired'), { reauthenticationUrl }),
        ),
    });
    await press(user, /Shop/);
    await user.type(await screen.findByLabelText('New address'), 'https://b.example.test/x{Enter}');
    const action = await screen.findByRole(role, { name: /^Sign (in again|out)$/ });
    expectEnglish();
    if (role === 'link') return;
    await user.click(action);
    expect(await screen.findByText(/Could not sign out/)).toBeVisible();
    expectEnglish();
  });
});

describe('the status pages', () => {
  const show = (language: 'en' | 'tr', broken: boolean) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const router = createMemoryRouter([
      broken
        ? {
            path: '/',
            loader: () => Promise.reject(new Error('x')),
            element: null,
            errorElement: <RouteErrorPage />,
          }
        : { path: '/', element: <NotFoundPage /> },
    ]);
    render(
      <LanguageProvider initialLanguage={language}>
        <RouterProvider router={router} />
      </LanguageProvider>,
    );
  };

  it.each([
    [false, 'Page not found', 'Go to the home page'],
    [true, 'The page could not be loaded', 'Try again'],
  ])('are English in English (broken: %s)', async (broken, title, action) => {
    show('en', broken);
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeVisible();
    expect(screen.getByRole('button', { name: action })).toBeVisible();
    expectEnglish();
  });

  it.each([
    [false, 'Sayfa bulunamadı', 'Ana sayfaya dön'],
    [true, 'Sayfa yüklenemedi', 'Yeniden dene'],
  ])('are Turkish in Turkish (broken: %s)', async (broken, title, action) => {
    show('tr', broken);
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: title })).toBeVisible(),
    );
    expect(screen.getByRole('button', { name: action })).toBeVisible();
  });
});
