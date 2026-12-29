// The "Identity" page: every state, organization change, uncertain writes and double clicks.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError, toApiError } from '@/api/errors';
import { ViewDataProvider } from '@/shell/view-data';

import { ModuleProvider } from '../runtime';
import type { Application, IdentityClient, Organization } from './model';
import IdentityPage from './Page';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});

const SITE = 'https://kiraci.example.test';
const ONE: Organization = { organization: 'o1', organization_name: 'Birinci', can_manage: true };
const TWO: Organization = { organization: 'o2', organization_name: 'İkinci', can_manage: true };
const SHOP = { client_id: 'c1', application_name: 'Mağaza', environment: 'test' } as const;

const listing = (...organizations: Organization[]) => ({
  account_ready: true,
  service_url: 'https://id.example.test/',
  invitation_url: 'https://id.example.test/invitations',
  organizations,
});
const refusal = (status: number, exc_type: string) => toApiError(status, { exc_type });

function fakeClient(overrides: Partial<IdentityClient> = {}): IdentityClient {
  return {
    listOrganizations: vi.fn(() => Promise.resolve(listing(ONE))),
    createOrganization: vi.fn(() => Promise.resolve()),
    listApplications: vi.fn(() => Promise.resolve([SHOP])),
    getApplication: vi.fn(() =>
      Promise.resolve({ ...SHOP, redirect_uris: ['https://a.example.test/x'] }),
    ),
    registerApplication: vi.fn((_o, name, environment) =>
      Promise.resolve({ client_id: 'c2', application_name: name, environment }),
    ),
    addReturnAddress: vi.fn(() => Promise.resolve()),
    listInvitations: vi.fn(() =>
      Promise.resolve([
        { email: 'kisi@example.test', status: 'Invited' as const, email_failed: false },
      ]),
    ),
    inviteMember: vi.fn(() => Promise.resolve({ status: 'Invited' as const, email_queued: true })),
    getUsage: vi.fn(() =>
      Promise.resolve({
        month: '2026-12',
        active_users: 1234,
        free_limit: 10000,
        free_remaining: 8766,
      }),
    ),
    ...overrides,
  };
}

function open(
  identity: IdentityClient,
  {
    locale = 'tr',
    signOut,
    user = 'kisi',
  }: {
    locale?: 'en' | 'tr';
    signOut?: () => Promise<void>;
    user?: string;
  } = {},
) {
  const client = { identity: () => Promise.resolve(identity) };
  render(
    <ViewDataProvider value={signOut ? { signOut } : null}>
      <ModuleProvider value={{ tenant: SITE, user, mode: 'example', locale, client }}>
        <BrowserRouter>
          <IdentityPage />
        </BrowserRouter>
      </ModuleProvider>
    </ViewDataProvider>,
  );
  return userEvent.setup();
}

const button = (name: string | RegExp) => screen.findByRole('button', { name });

describe('page states', () => {
  it('shows loading, then the applications and this month’s usage', async () => {
    open(fakeClient());
    expect(screen.getByRole('status')).toHaveTextContent('yükleniyor');
    expect(await button(/Mağaza/)).toBeVisible();
    expect(await screen.findByText(/^1[.,]234$/)).toBeVisible();
    expect(screen.getByText(/^(Aralık|December) 2026$/)).toBeVisible();
    // One organization: nothing to choose.
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.getByText('Birinci')).toBeVisible();
  });

  it('is English in English', async () => {
    open(fakeClient(), { locale: 'en' });
    expect(await button('Add application')).toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: 'Identity' })).toBeVisible();
  });

  it('says that the section is not set up and offers no useless retry', async () => {
    open(
      fakeClient({
        listOrganizations: () => Promise.reject(refusal(503, 'IdentityConsoleNotConfigured')),
      }),
    );
    expect(await screen.findByText(/henüz kurulmadı/)).toBeVisible();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('reads again after a temporary failure', async () => {
    const listOrganizations = vi
      .fn<IdentityClient['listOrganizations']>()
      .mockRejectedValueOnce(refusal(503, 'IdentityServiceUnavailable'))
      .mockResolvedValue(listing(ONE));
    const user = open(fakeClient({ listOrganizations }));
    expect(await screen.findByRole('alert')).toHaveTextContent('şu an yanıt vermiyor');
    await user.click(await button('Yeniden dene'));
    expect(await button(/Mağaza/)).toBeVisible();
  });

  it('gives a person without an account a safe link to the service', async () => {
    open(
      fakeClient({
        listOrganizations: () => Promise.resolve({ ...listing(), account_ready: false }),
      }),
    );
    const link = await screen.findByRole('link', { name: /Kimlik hizmetini aç/ });
    expect(link).toHaveAttribute('href', 'https://id.example.test/');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(await button('Yeniden dene')).toBeVisible();
  });

  it('shows no link when the service address is not safe', async () => {
    open(
      fakeClient({
        listOrganizations: () =>
          Promise.resolve({ ...listing(), account_ready: false, service_url: null }),
      }),
    );
    expect(await screen.findByText(/adresi geçersiz/)).toBeVisible();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('uses the panel sign-out when the person must sign in again', async () => {
    const signOut = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('kapalı'))
      .mockResolvedValue();
    const user = open(
      fakeClient({
        listOrganizations: () => Promise.reject(refusal(409, 'IdentityConsoleSignInAgain')),
      }),
      { signOut },
    );
    await user.click(await button('Oturumu kapat'));
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Oturum kapatılamadı/)).toBeVisible();
    await user.click(await button(/Oturumu kapat/));
    expect(signOut).toHaveBeenCalledTimes(2);
  });

  it('shows the refusal of the server without a retry', async () => {
    open(fakeClient({ listOrganizations: () => Promise.reject(refusal(403, 'PermissionError')) }));
    expect(
      await screen.findByText('Bu işlem için yetkiniz yok. Yöneticinize başvurun.'),
    ).toBeVisible();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('opens the first organization from the empty state', async () => {
    const listOrganizations = vi
      .fn<IdentityClient['listOrganizations']>()
      .mockResolvedValueOnce(listing())
      .mockResolvedValue(listing(ONE));
    const identity = fakeClient({ listOrganizations });
    const user = open(identity);
    await user.type(await screen.findByLabelText('Kurum adı'), ' Birinci {Enter}');
    expect(identity.createOrganization).toHaveBeenCalledWith('Birinci', expect.anything());
    expect(await button(/Mağaza/)).toBeVisible();
  });

  it('shows no write action and no invitation to a person who cannot manage', async () => {
    const identity = fakeClient({
      listOrganizations: () => Promise.resolve(listing({ ...ONE, can_manage: false })),
    });
    const user = open(identity);
    await user.click(await button(/Mağaza/));
    expect(await screen.findByText('https://a.example.test/x')).toBeVisible();
    expect(screen.getByText(/yalnız kurumun sahibi/)).toBeVisible();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByText('Ekip davetleri')).not.toBeInTheDocument();
    expect(identity.listInvitations).not.toHaveBeenCalled();
    await user.click(await button(/Uygulamalara dön/));
    expect(screen.queryByRole('button', { name: 'Uygulama ekle' })).not.toBeInTheDocument();
  });
});

describe('organization change', () => {
  const choose = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
    await user.click(screen.getByRole('combobox', { name: 'Kurum' }));
    const options = await screen.findAllByText(name, {
      selector: '.ant-select-item-option .identity-choice',
    });
    await user.click(options.at(-1)!);
  };

  it('drops the old data at once and ignores the late old reply', async () => {
    const pending: Record<string, (name: string) => void> = {};
    const signals: Record<string, AbortSignal | undefined> = {};
    const identity = fakeClient({
      listOrganizations: () => Promise.resolve(listing(ONE, TWO)),
      listApplications: vi.fn<IdentityClient['listApplications']>(
        (organization, { signal }) =>
          new Promise<Application[]>((resolve) => {
            signals[organization] = signal;
            pending[organization] = (application_name) => resolve([{ ...SHOP, application_name }]);
          }),
      ),
    });
    const user = open(identity);
    await waitFor(() => expect(pending['o1']).toBeDefined());
    await choose(user, 'İkinci');
    await waitFor(() => expect(pending['o2']).toBeDefined());
    expect(signals['o1']?.aborted).toBe(true);
    await act(async () => pending['o2']!('Yeni kurumun uygulaması'));
    await act(async () => pending['o1']!('Eski kurumun uygulaması'));
    expect(await button(/Yeni kurumun uygulaması/)).toBeVisible();
    expect(screen.queryByText('Eski kurumun uygulaması')).not.toBeInTheDocument();
  });

  it('closes the open application of the old organization', async () => {
    const identity = fakeClient({ listOrganizations: () => Promise.resolve(listing(ONE, TWO)) });
    const user = open(identity);
    await user.click(await button(/Mağaza/));
    expect(await screen.findByText('kisi@example.test')).toBeVisible();
    await choose(user, 'İkinci');
    expect(screen.queryByText('kisi@example.test')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(identity.listApplications).toHaveBeenLastCalledWith('o2', expect.anything()),
    );
  });
});

describe('writes', () => {
  it('adds an application once on a double click and opens it', async () => {
    let finish: () => void = () => undefined;
    const identity = fakeClient({
      registerApplication: vi.fn<IdentityClient['registerApplication']>(
        (_o, application_name, environment) =>
          new Promise<Application>((resolve) => {
            finish = () => resolve({ client_id: 'c2', application_name, environment });
          }),
      ),
    });
    const user = open(identity);
    await user.click(await button('Uygulama ekle'));
    const name = screen.getByLabelText('Uygulama adı');
    expect(name).toHaveFocus();
    await user.type(name, 'Yeni');
    await user.dblClick(await button('Ekle'));
    await user.type(name, '{Enter}');
    expect(identity.registerApplication).toHaveBeenCalledTimes(1);
    expect(identity.registerApplication).toHaveBeenCalledWith(
      'o1',
      'Yeni',
      'test',
      expect.anything(),
    );
    await act(async () => finish());
    expect(await screen.findByText(/Uygulama eklendi/)).toBeVisible();
    expect(identity.getApplication).toHaveBeenCalledWith('o1', 'c2', expect.anything());
  });

  it.each([
    ['network', new ApiError({ kind: 'network', status: 0 })],
    ['timeout', new ApiError({ kind: 'timeout', status: 0 })],
    ['503', refusal(503, 'IdentityServiceUnavailable')],
    ['500', toApiError(500, undefined)],
    ['a broken reply', new Error('invalid_response')],
  ])('does not repeat a write with an unknown result: %s', async (_name, error) => {
    const identity = fakeClient({ registerApplication: vi.fn(() => Promise.reject(error)) });
    const user = open(identity);
    await user.click(await button('Uygulama ekle'));
    await user.type(screen.getByLabelText('Uygulama adı'), 'Yeni');
    await user.click(await button('Ekle'));
    expect(await screen.findByRole('alert')).toHaveTextContent('sonucu bilinmiyor');
    await waitFor(() => expect(identity.listApplications).toHaveBeenCalledTimes(2));
    expect(identity.registerApplication).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Uygulama adı')).toHaveValue('Yeni');
  });

  it('keeps the unknown result of a new organization on screen after the list is read', async () => {
    const identity = fakeClient({
      listOrganizations: vi.fn(() => Promise.resolve(listing())),
      createOrganization: vi.fn(() => Promise.reject(new ApiError({ kind: 'timeout', status: 0 }))),
    });
    const user = open(identity);
    await user.type(await screen.findByLabelText('Kurum adı'), 'Yeni{Enter}');
    await waitFor(() => expect(identity.listOrganizations).toHaveBeenCalledTimes(2));
    expect(await screen.findByLabelText('Kurum adı')).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent('sonucu bilinmiyor');
    expect(identity.createOrganization).toHaveBeenCalledTimes(1);
  });

  it('names an empty field, an existing record and a refused value', async () => {
    const registerApplication = vi
      .fn<IdentityClient['registerApplication']>()
      .mockRejectedValueOnce(refusal(409, 'IdentityConsoleConflict'))
      .mockRejectedValueOnce(refusal(400, 'InvalidInput'));
    const identity = fakeClient({ registerApplication });
    const user = open(identity);
    await user.click(await button('Uygulama ekle'));
    const name = screen.getByLabelText('Uygulama adı');
    await user.click(await button('Ekle'));
    expect(registerApplication).not.toHaveBeenCalled();
    expect(name).toHaveFocus();
    expect(name).toHaveAccessibleDescription('Bu alanı doldurun.');
    await user.type(name, 'Mağaza{Enter}');
    expect(await screen.findByText(/Bu kayıt zaten var/)).toBeVisible();
    await user.type(name, '2{Enter}');
    expect(await screen.findByText(/değeri kabul etmedi/)).toBeVisible();
    // "The record exists" means that the list on the screen may be old, so it is read again once.
    // A refused value changes nothing and reads nothing.
    expect(identity.listApplications).toHaveBeenCalledTimes(2);
  });

  it('adds a return address and invites a person', async () => {
    const identity = fakeClient();
    const user = open(identity);
    await user.click(await button(/Mağaza/));
    await user.type(await screen.findByLabelText('Yeni adres'), 'https://b.example.test/x{Enter}');
    expect(await screen.findByText('Adres eklendi.')).toBeVisible();
    expect(identity.addReturnAddress).toHaveBeenCalledWith(
      'c1',
      'https://b.example.test/x',
      expect.anything(),
    );
    await waitFor(() => expect(identity.getApplication).toHaveBeenCalledTimes(2));
    await user.type(screen.getByLabelText('E-posta adresi'), 'yeni@example.test');
    await user.click(await button('Davet et'));
    expect(await screen.findByText(/Davet kaydedildi.*E-posta kişiye ulaşmazsa/)).toBeVisible();
    expect(identity.inviteMember).toHaveBeenCalledWith(
      'c1',
      'yeni@example.test',
      expect.anything(),
    );
    await waitFor(() => expect(identity.listInvitations).toHaveBeenCalledTimes(2));
  });

  it('shows nothing of an application the server refuses', async () => {
    const identity = fakeClient({
      getApplication: () => Promise.reject(refusal(403, 'IdentityConsoleForbidden')),
      listInvitations: () => Promise.reject(refusal(403, 'IdentityConsoleForbidden')),
    });
    const user = open(identity);
    await user.click(await button(/Mağaza/));
    expect(
      await screen.findByText('Bu işlem için yetkiniz yok. Yöneticinize başvurun.'),
    ).toBeVisible();
    expect(screen.queryByText('Mağaza')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    // The person is not stuck: the way back stays and focus returns to the row.
    await user.click(await button(/Uygulamalara dön/));
    expect(await button(/Mağaza/)).toHaveFocus();
  });

  it('returns focus to the add button when the form closes', async () => {
    const user = open(fakeClient());
    await user.click(await button('Uygulama ekle'));
    const form = screen.getByLabelText('Uygulama adı').closest('form')!;
    await user.click(within(form).getByRole('button', { name: 'İptal' }));
    expect(await button('Uygulama ekle')).toHaveFocus();
  });
});

describe('a write that needs a fresh sign-in', () => {
  const stale = (reauthenticationUrl: unknown) =>
    Object.assign(refusal(403, 'ReauthenticationRequired'), { reauthenticationUrl });
  const START = '/api/method/sign_in.start?prompt=login&max_age=0&acr_values=employee';

  async function send(address: unknown, signOut?: () => Promise<void>) {
    const identity = fakeClient({
      addReturnAddress: vi.fn(() => Promise.reject(stale(address))),
      inviteMember: vi.fn(() => Promise.reject(stale(address))),
    });
    const user = open(identity, signOut ? { signOut } : {});
    await user.click(await button(/Mağaza/));
    return { identity, user };
  }

  it('says that nothing was saved and links to the sign-in of the same site', async () => {
    const { identity, user } = await send(SITE + START);
    await user.type(await screen.findByLabelText('Yeni adres'), 'https://b.example.test/x{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Kayıt yapılmadı');
    const link = screen.getByRole('link', { name: 'Yeniden giriş yap' });
    const url = new URL(link.getAttribute('href')!);
    expect(url.origin).toBe(SITE);
    expect(url.searchParams.get('prompt')).toBe('login');
    expect(url.searchParams.get('max_age')).toBe('0');
    // The person comes back to this page. The typed value is never put into the address.
    expect(url.searchParams.get('redirect_to')).toBe('/?organization=o1&application=c1');
    expect(link.getAttribute('href')).not.toContain('b.example.test');
    expect(link).not.toHaveAttribute('target');
    // Definite refusal: no repeat and no new read.
    expect(identity.addReturnAddress).toHaveBeenCalledTimes(1);
    expect(identity.getApplication).toHaveBeenCalledTimes(1);
  });

  it('does the same for an invitation', async () => {
    const { user } = await send(SITE + START);
    await user.type(await screen.findByLabelText('E-posta adresi'), 'yeni@example.test{Enter}');
    expect(await screen.findByRole('link', { name: 'Yeniden giriş yap' })).toBeVisible();
    // The sign-in leads back here. The typed address waits in its own field.
    cleanup();
    window.history.replaceState(null, '', '/?organization=o1&application=c1');
    open(fakeClient());
    expect(await screen.findByLabelText('E-posta adresi')).toHaveValue('yeni@example.test');
    expect(screen.getByLabelText('Yeni adres')).toHaveValue('');
    expect(sessionStorage).toHaveLength(0);
  });

  it.each([
    ['https://baska.example.test' + START],
    [SITE + '/baska-yol'],
    [SITE + '/api/method/logout'],
    ['javascript:alert(1)'],
    [undefined],
  ])('never links to %s and offers the panel sign-out', async (address) => {
    const { user } = await send(address, () => Promise.resolve());
    await user.type(await screen.findByLabelText('Yeni adres'), 'https://b.example.test/x{Enter}');
    expect(await button('Oturumu kapat')).toBeVisible();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});

describe('after the fresh sign-in', () => {
  it('opens the same organization and application', async () => {
    window.history.replaceState(null, '', '/?organization=o2&application=c1');
    const identity = fakeClient({ listOrganizations: () => Promise.resolve(listing(ONE, TWO)) });
    const user = open(identity);
    expect(await screen.findByRole('heading', { name: 'Mağaza' })).toBeVisible();
    expect(identity.listApplications).toHaveBeenCalledTimes(1);
    expect(identity.listApplications).toHaveBeenCalledWith('o2', expect.anything());
    await user.click(await button(/Uygulamalara dön/));
    expect(await button(/Mağaza/)).toHaveFocus();
  });

  it.each([
    ['?organization=o9&application=c1'],
    ['?organization=o1&application=c9'],
    ['?application=c1'],
  ])('ignores numbers that the lists do not have: %s', async (search) => {
    window.history.replaceState(null, '', `/${search}`);
    const identity = fakeClient({ listOrganizations: () => Promise.resolve(listing(ONE, TWO)) });
    open(identity);
    expect(await button(/Mağaza/)).toBeVisible();
    expect(identity.listApplications).toHaveBeenCalledWith('o1', expect.anything());
    expect(identity.getApplication).not.toHaveBeenCalled();
  });
});

describe('checks before a request', () => {
  it('names the fault of an address and sends nothing', async () => {
    const identity = fakeClient();
    const user = open(identity);
    await user.click(await button(/Mağaza/));
    const field = await screen.findByLabelText('Yeni adres');
    expect(field).toHaveAccessibleDescription(/https:\/\/ornek\.com\/giris/);
    // The purpose and the conditions are read with the field.
    expect(field).toHaveAccessibleDescription(
      'Kişi giriş yapınca bu adrese döner. Örnek: https://ornek.com/giris. Adres eklemek için son 5 dakika içinde giriş yapmış olmanız gerekir. Eklenen adresi bu sayfadan silemezsiniz.',
    );
    expect(screen.getByText('Kişi giriş yapınca bu adrese döner.')).toBeVisible();
    expect(screen.getByText('Bu kimliği uygulamanızın giriş ayarlarına yazın.')).toBeVisible();
    await user.type(field, 'https://ornek.com{Enter}');
    expect(field).toHaveAccessibleDescription(/yol/);
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveFocus();
    await user.clear(field);
    await user.type(field, 'http://localhost:3000/x{Enter}');
    expect(field).toHaveAccessibleDescription(/localhost/);
    expect(identity.addReturnAddress).not.toHaveBeenCalled();
  });

  it('sends nothing when the address is already in the list', async () => {
    const identity = fakeClient();
    const user = open(identity);
    await user.click(await button(/Mağaza/));
    await screen.findByText('https://a.example.test/x');
    await user.type(screen.getByLabelText('Yeni adres'), 'https://a.example.test/x{Enter}');
    expect(await screen.findByText('Bu adres zaten kayıtlı.')).toBeVisible();
    expect(identity.addReturnAddress).not.toHaveBeenCalled();
  });

  it('says that 50 addresses is the limit', async () => {
    const redirect_uris = Array.from({ length: 50 }, (_, i) => `https://a.example.test/${i}`);
    const identity = fakeClient({
      getApplication: () => Promise.resolve({ ...SHOP, redirect_uris }),
    });
    const user = open(identity);
    await user.click(await button(/Mağaza/));
    await screen.findByText('https://a.example.test/49');
    await user.type(screen.getByLabelText('Yeni adres'), 'https://b.example.test/x{Enter}');
    expect(await screen.findByText(/en çok 50 adres/)).toBeVisible();
    expect(identity.addReturnAddress).not.toHaveBeenCalled();
  });

  it('limits a name to 140 characters', async () => {
    const user = open(fakeClient());
    await user.click(await button('Uygulama ekle'));
    const name = screen.getByLabelText('Uygulama adı');
    await user.click(name);
    await user.paste('a'.repeat(150));
    expect(name).toHaveValue('a'.repeat(140));
    expect(screen.getByRole('combobox', { name: 'Uygulama ortamı' })).toHaveAccessibleDescription(
      'Uygulamayı ekledikten sonra ortamını bu sayfada değiştiremezsiniz. Deneme için “Test” seçin. Gerçek kullanıcılar için “Canlı” seçin.',
    );
  });

  it('marks the field as wrong only when the value is wrong', async () => {
    const inviteMember = vi
      .fn<IdentityClient['inviteMember']>()
      .mockRejectedValueOnce(new ApiError({ kind: 'timeout', status: 0 }))
      .mockRejectedValueOnce(refusal(400, 'InvalidInput'));
    const user = open(fakeClient({ inviteMember }));
    await user.click(await button(/Mağaza/));
    const field = await screen.findByLabelText('E-posta adresi');
    await user.type(field, 'a@example.test{Enter}');
    expect(await screen.findByText(/sonucu bilinmiyor/)).toBeVisible();
    expect(field).toHaveAttribute('aria-invalid', 'false');
    expect(field.className).not.toContain('status-error');
    await user.type(field, 'x{Enter}');
    expect(await screen.findByText(/değeri kabul etmedi/)).toBeVisible();
    expect(field).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('invitations', () => {
  it('shows the invitations and the form to the owner', async () => {
    const identity = fakeClient();
    const user = open(identity);
    await user.click(await button(/Mağaza/));
    expect(await screen.findByText('kisi@example.test')).toBeVisible();
    expect(screen.getByText('Bekliyor')).toBeVisible();
    expect(screen.getByLabelText('E-posta adresi')).toBeVisible();
    expect(await button('Davet et')).toBeVisible();
  });

  it('gives the address for accepting as the server sent it', async () => {
    const address = 'https://other.example.test/any/page';
    const user = open(
      fakeClient({
        listOrganizations: () => Promise.resolve({ ...listing(ONE), invitation_url: address }),
      }),
    );
    await user.click(await button(/Mağaza/));
    expect(await screen.findByText(address)).toBeVisible();
    expect(screen.getByText(/davet ettiğiniz e-posta adresiyle giriş yapar/)).toBeVisible();
    await user.click(await button('Kabul adresini kopyala'));
    expect(await screen.findByText('Adres kopyalandı.')).toBeVisible();
    expect(await navigator.clipboard.readText()).toBe(address);
  });

  it('says what to do when the browser does not copy', async () => {
    const user = open(fakeClient());
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('blocked'));
    await user.click(await button(/Mağaza/));
    await user.click(await button('Kabul adresini kopyala'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Adres şimdi seçili');
    expect(window.getSelection()?.toString()).toBe('https://id.example.test/invitations');
    expect(screen.queryByText('Adres kopyalandı.')).not.toBeInTheDocument();
  });

  it('shows no broken address when the server gives none', async () => {
    const user = open(
      fakeClient({
        listOrganizations: () => Promise.resolve({ ...listing(ONE), invitation_url: null }),
      }),
    );
    await user.click(await button(/Mağaza/));
    expect(await screen.findByText(/Kabul adresi bulunamadı/)).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Kabul adresini kopyala' }),
    ).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/invitations|null/);
    await user.type(screen.getByLabelText('E-posta adresi'), 'a@example.test{Enter}');
    expect(
      await screen.findByText('Davet kaydedildi. Kişiye birkaç dakika içinde e-posta gider.'),
    ).toBeVisible();
  });

  it('checks the e-mail address before it sends an invitation', async () => {
    const identity = fakeClient();
    const user = open(identity);
    await user.click(await button(/Mağaza/));
    const field = await screen.findByLabelText('E-posta adresi');
    expect(field).toHaveAccessibleDescription(
      /^Kişi bu uygulamanın bağlantı ayarlarını yönetebilir. Kişiye e-posta gider. .*son 5 dakika/,
    );
    await user.type(field, 'ad@example{Enter}');
    expect(
      await screen.findByText('E-posta adresini tam yazın. Örnek: ad@example.com'),
    ).toBeVisible();
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field.className).toContain('status-error');
    expect(identity.inviteMember).not.toHaveBeenCalled();
  });

  it('says that the person has already accepted', async () => {
    const user = open(
      fakeClient({
        inviteMember: () => Promise.resolve({ status: 'Accepted' as const, email_queued: true }),
      }),
    );
    await user.click(await button(/Mağaza/));
    await user.type(await screen.findByLabelText('E-posta adresi'), 'a@example.test{Enter}');
    expect(await screen.findByText(/zaten kabul etti/)).toBeVisible();
    expect(screen.queryByText(/Davet kaydedildi/)).not.toBeInTheDocument();
  });
});

describe('a write that the service finishes late', () => {
  const NEW = 'https://b.example.test/x';
  const OLD = 'https://a.example.test/x';
  const OTHER = 'https://c.example.test/x';
  const PERSON = 'yeni@example.test';
  const LATER = 13_000;
  const lost = () => vi.fn(() => Promise.reject(refusal(503, 'IdentityServiceUnavailable')));
  const pass = (time: number) => act(async () => void (await vi.advanceTimersByTimeAsync(time)));
  const reads = (...answers: (string[] | Error)[]) => {
    const getApplication = vi.fn<IdentityClient['getApplication']>();
    for (const answer of [[OLD], ...answers])
      if (answer instanceof Error) getApplication.mockRejectedValueOnce(answer);
      else getApplication.mockResolvedValueOnce({ ...SHOP, redirect_uris: answer });
    return getApplication;
  };
  afterEach(() => void vi.useRealTimers());

  /** Sends one value and stops the clock at the unknown result. */
  async function send(identity: IdentityClient, label = 'Yeni adres', value = NEW) {
    const user = open(identity);
    await user.click(await button(/Mağaza/));
    await screen.findByText(OLD);
    await screen.findByText('kisi@example.test');
    const field = screen.getByLabelText(label);
    await user.type(field, value);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    fireEvent.submit(field.closest('form')!);
    await pass(0);
    return field;
  }
  const WAIT = 'İşlemin sonucu bilinmiyor. Lütfen bekleyin. Liste birazdan yeniden okunacak.';

  it('says "added" when only the late read has the address', async () => {
    const identity = fakeClient({
      addReturnAddress: lost(),
      getApplication: reads([OLD], [OLD, NEW]),
    });
    const field = await send(identity);
    expect(identity.getApplication).toHaveBeenCalledTimes(2);
    expect(screen.getByText(WAIT)).toBeVisible();
    expect(field).toHaveValue(NEW);
    expect(sessionStorage).toHaveLength(1);
    await pass(LATER - 1);
    expect(identity.getApplication).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Adres eklendi.')).not.toBeInTheDocument();
    screen.getByLabelText('E-posta adresi').focus();
    await pass(1);
    expect(screen.getByText('Adres eklendi.')).toBeVisible();
    expect(screen.queryByText(WAIT)).not.toBeInTheDocument();
    expect(field).toHaveValue('');
    expect(sessionStorage).toHaveLength(0);
    expect(screen.getByLabelText('E-posta adresi')).toHaveFocus();
    await pass(LATER * 3);
    expect(identity.getApplication).toHaveBeenCalledTimes(3);
    expect(identity.addReturnAddress).toHaveBeenCalledTimes(1);
  });

  it('needs no late read when the first read already has the address', async () => {
    const identity = fakeClient({ addReturnAddress: lost(), getApplication: reads([OLD, NEW]) });
    const field = await send(identity);
    expect(screen.getByText('Adres eklendi.')).toBeVisible();
    expect(field).toHaveValue('');
    await pass(LATER * 2);
    expect(identity.getApplication).toHaveBeenCalledTimes(2);
  });

  it('says that the address is not there and keeps it when nothing was saved', async () => {
    const identity = fakeClient({
      addReturnAddress: lost(),
      getApplication: reads([OLD], [OLD], [OLD]),
    });
    const field = await send(identity);
    await pass(LATER);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Adres listede yok. Adresi yeniden ekleyebilirsiniz.',
    );
    expect(field).toHaveValue(NEW);
    expect(identity.addReturnAddress).toHaveBeenCalledTimes(1);
    // Sending it again starts a new wait.
    fireEvent.submit(field.closest('form')!);
    await pass(0);
    expect(screen.getByRole('alert')).toHaveTextContent(WAIT);
    expect(identity.addReturnAddress).toHaveBeenCalledTimes(2);
  });

  it('leaves a value alone that the person changed, and still reads the list once', async () => {
    const identity = fakeClient({
      addReturnAddress: lost(),
      getApplication: reads([OLD], [OLD, NEW]),
    });
    const field = await send(identity);
    fireEvent.change(field, { target: { value: OTHER } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    field.focus();
    await pass(LATER);
    expect(screen.getByText(NEW)).toBeVisible();
    expect(field).toHaveValue(OTHER);
    expect(field).toHaveFocus();
    expect(screen.queryByText('Adres eklendi.')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await pass(LATER * 2);
    expect(identity.getApplication).toHaveBeenCalledTimes(3);
  });

  it.each([
    ['too many requests', toApiError(429, undefined), /Çok sayıda istek/],
    ['an old sign-in', refusal(403, 'ReauthenticationRequired'), /Kayıt yapılmadı/],
    ['a refused value', refusal(400, 'InvalidInput'), /değeri kabul etmedi/],
  ])('still reads the list when another value ends with %s', async (_name, error, text) => {
    const addReturnAddress = lost().mockImplementation(() => Promise.reject(error));
    addReturnAddress.mockRejectedValueOnce(refusal(503, 'IdentityServiceUnavailable'));
    const identity = fakeClient({ addReturnAddress, getApplication: reads([OLD], [OLD, NEW]) });
    const field = await send(identity);
    fireEvent.change(field, { target: { value: OTHER } });
    fireEvent.submit(field.closest('form')!);
    await pass(0);
    expect(addReturnAddress).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('alert')).toHaveTextContent(text);
    await pass(LATER);
    expect(screen.getByText(NEW)).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent(text);
    expect(field).toHaveValue(OTHER);
    expect(screen.queryByText('Adres eklendi.')).not.toBeInTheDocument();
    expect(identity.getApplication).toHaveBeenCalledTimes(3);
  });

  it('still reads the list when another value is saved', async () => {
    const addReturnAddress = vi.fn(() => Promise.resolve());
    addReturnAddress.mockRejectedValueOnce(refusal(503, 'IdentityServiceUnavailable'));
    const identity = fakeClient({
      addReturnAddress,
      getApplication: reads([OLD], [OLD, OTHER], [OLD, OTHER, NEW]),
    });
    const field = await send(identity);
    fireEvent.change(field, { target: { value: OTHER } });
    fireEvent.submit(field.closest('form')!);
    await pass(0);
    expect(screen.getByText('Adres eklendi.')).toBeVisible();
    expect(screen.queryByText(NEW)).not.toBeInTheDocument();
    await pass(LATER);
    expect(screen.getByText(NEW)).toBeVisible();
    expect(field).toHaveValue('');
  });

  it('waits the whole time again after a second unknown result', async () => {
    const identity = fakeClient({
      addReturnAddress: lost(),
      getApplication: reads([OLD], [OLD], [OLD, NEW, OTHER]),
    });
    const field = await send(identity);
    await pass(5000);
    fireEvent.change(field, { target: { value: OTHER } });
    fireEvent.submit(field.closest('form')!);
    await pass(LATER - 1);
    expect(identity.getApplication).toHaveBeenCalledTimes(3);
    await pass(1);
    expect(identity.getApplication).toHaveBeenCalledTimes(4);
    expect(screen.getByText('Adres eklendi.')).toBeVisible();
    expect(screen.getByText(NEW)).toBeVisible();
    expect(field).toHaveValue('');
  });

  it('does not send the same value again while it waits', async () => {
    const identity = fakeClient({
      addReturnAddress: lost(),
      getApplication: reads([OLD], [OLD], [OLD]),
    });
    const field = await send(identity);
    const add = screen.getByText('Adresi ekle').closest('button')!;
    expect(add.className).toContain('ant-btn-loading');
    expect(add).toBeEnabled();
    add.focus();
    fireEvent.click(add);
    fireEvent.submit(field.closest('form')!);
    // The same value typed again is still the same write.
    fireEvent.change(field, { target: { value: OTHER } });
    expect(add.className).not.toContain('ant-btn-loading');
    fireEvent.change(field, { target: { value: NEW } });
    expect(add.className).toContain('ant-btn-loading');
    fireEvent.submit(field.closest('form')!);
    await pass(0);
    expect(identity.addReturnAddress).toHaveBeenCalledTimes(1);
    expect(add).toHaveFocus();
    await pass(LATER);
    expect(add.className).not.toContain('ant-btn-loading');
    fireEvent.submit(field.closest('form')!);
    await pass(0);
    expect(identity.addReturnAddress).toHaveBeenCalledTimes(2);
  });

  it('tells the result when the person comes back to the sent value', async () => {
    const identity = fakeClient({
      addReturnAddress: lost(),
      getApplication: reads([OLD], [OLD, NEW]),
    });
    const field = await send(identity);
    fireEvent.change(field, { target: { value: OTHER } });
    fireEvent.change(field, { target: { value: NEW } });
    await pass(LATER);
    expect(screen.getByText('Adres eklendi.')).toBeVisible();
    expect(field).toHaveValue(NEW);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('tells a screen reader that the button does nothing while it waits', async () => {
    const identity = fakeClient({ addReturnAddress: lost(), getApplication: reads([OLD], [OLD]) });
    await send(identity);
    const add = screen.getByText('Adresi ekle').closest('button')!;
    expect(add).toHaveAttribute('aria-disabled', 'true');
    await pass(LATER);
    expect(add).toHaveAttribute('aria-disabled', 'false');
  });

  it('keeps the value of the other form when a late address arrives', async () => {
    const identity = fakeClient({
      addReturnAddress: lost(),
      getApplication: reads([OLD], [OLD, NEW]),
      inviteMember: () => Promise.reject(refusal(401, 'ReauthenticationRequired')),
    });
    await send(identity);
    const email = screen.getByLabelText('E-posta adresi');
    fireEvent.change(email, { target: { value: PERSON } });
    fireEvent.submit(email.closest('form')!);
    await pass(0);
    await pass(LATER);
    expect(screen.getByText('Adres eklendi.')).toBeVisible();
    expect(sessionStorage.getItem('identity.draft')).toContain(PERSON);
  });

  it('names no "try again" when the list does not offer it', async () => {
    const down = refusal(503, 'IdentityServiceUnavailable');
    const invited = [
      { email: 'kisi@example.test', status: 'Invited' as const, email_failed: false },
    ];
    const identity = fakeClient({
      inviteMember: lost(),
      listInvitations: vi
        .fn<IdentityClient['listInvitations']>()
        .mockResolvedValueOnce(invited)
        .mockRejectedValueOnce(down)
        .mockRejectedValue(refusal(409, 'IdentityConsoleSignInAgain')),
    });
    await send(identity, 'E-posta adresi', PERSON);
    await pass(LATER);
    expect(screen.getByText('İşlemin sonucu hâlâ bilinmiyor.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Yeniden dene' })).not.toBeInTheDocument();
  });

  it('says that the invitation is not in the list', async () => {
    const identity = fakeClient({ inviteMember: lost() });
    await send(identity, 'E-posta adresi', PERSON);
    await pass(LATER);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Davet listede yok. Yeniden davet edebilirsiniz.',
    );
  });

  it('reads nothing late when the server refused the application in the meantime', async () => {
    const identity = fakeClient({
      addReturnAddress: lost(),
      getApplication: reads(refusal(403, 'PermissionError')),
    });
    await send(identity);
    expect(screen.queryByText('Mağaza')).not.toBeInTheDocument();
    await pass(LATER * 2);
    expect(identity.getApplication).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Mağaza')).not.toBeInTheDocument();
  });

  it('still reads the list when the request itself takes longer than the wait', async () => {
    let fail: ((error: Error) => void) | undefined;
    const identity = fakeClient({
      addReturnAddress: vi.fn(() => new Promise<void>((_done, reject) => (fail = reject))),
      getApplication: reads([OLD], [OLD, NEW], [OLD, NEW]),
    });
    await send(identity);
    await pass(LATER + 1000);
    fail?.(refusal(503, 'IdentityServiceUnavailable'));
    await pass(1);
    await pass(1);
    expect(screen.queryByText(WAIT)).not.toBeInTheDocument();
    expect(screen.getByText('Adres eklendi.')).toBeVisible();
    expect(identity.addReturnAddress).toHaveBeenCalledTimes(1);
  });

  it('reads nothing late when the application was closed', async () => {
    const identity = fakeClient({ addReturnAddress: lost(), getApplication: reads([OLD]) });
    await send(identity);
    fireEvent.click(screen.getByRole('button', { name: /Uygulamalara dön/ }));
    await pass(LATER * 2);
    expect(screen.getByRole('button', { name: /Mağaza/ })).toBeVisible();
    expect(identity.getApplication).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Adres eklendi.')).not.toBeInTheDocument();
  });

  it('promises nothing when the late read fails, and decides after "try again"', async () => {
    const down = refusal(503, 'IdentityServiceUnavailable');
    const identity = fakeClient({
      addReturnAddress: lost(),
      getApplication: reads(down, down, [OLD, NEW]),
    });
    const field = await send(identity);
    expect(screen.getByText(WAIT)).toBeVisible();
    await pass(LATER);
    expect(
      screen.getByText('İşlemin sonucu hâlâ bilinmiyor. Listedeki “Yeniden dene” düğmesine basın.'),
    ).toBeVisible();
    expect(screen.queryByText(/listede yok/)).not.toBeInTheDocument();
    expect(field).toHaveValue(NEW);
    fireEvent.click(screen.getByRole('button', { name: 'Yeniden dene' }));
    await pass(0);
    expect(screen.getByText('Adres eklendi.')).toBeVisible();
    expect(identity.addReturnAddress).toHaveBeenCalledTimes(1);
  });

  it.each([
    // The list proves the invitation, not the e-mail.
    ['Invited', /Davet listede var\. E-postanın gidip gitmediğini bilmiyoruz\./],
    ['Accepted', /zaten kabul etti/],
  ] as const)('does the same for an invitation: %s', async (status, text) => {
    const first = [{ email: 'kisi@example.test', status: 'Invited' as const, email_failed: false }];
    const identity = fakeClient({
      inviteMember: lost(),
      listInvitations: vi
        .fn<IdentityClient['listInvitations']>()
        .mockResolvedValueOnce(first)
        .mockResolvedValueOnce(first)
        // The service keeps the address in lower-case letters.
        .mockResolvedValue([...first, { email: PERSON, status, email_failed: false }]),
    });
    const field = await send(identity, 'E-posta adresi', 'Yeni@Example.test');
    expect(screen.getByText(WAIT)).toBeVisible();
    await pass(LATER);
    expect(screen.getByText(text)).toBeVisible();
    expect(field).toHaveValue('');
    expect(identity.inviteMember).toHaveBeenCalledTimes(1);
    expect(identity.getApplication).toHaveBeenCalledTimes(1);
  });

  const LISTED = { email: 'kisi@example.test', status: 'Invited' as const, email_failed: false };
  const FAILED = 'E-posta gönderilemedi. Kişiyi yeniden davet edin.';

  it('does not take an old mail failure for the result of a new invitation', async () => {
    const row = { email: PERSON, status: 'Invited' as const, email_failed: true };
    const identity = fakeClient({
      inviteMember: lost(),
      listInvitations: vi
        .fn<IdentityClient['listInvitations']>()
        .mockResolvedValueOnce([LISTED, row])
        .mockResolvedValueOnce([LISTED, row])
        .mockResolvedValue([LISTED, { ...row, email_failed: false }]),
    });
    const field = await send(identity, 'E-posta adresi', PERSON);
    expect(screen.getByText(WAIT)).toBeVisible();
    expect(field).toHaveValue(PERSON);
    await pass(LATER);
    expect(screen.getByText(/Davet listede var/)).toBeVisible();
    expect(screen.queryByText(FAILED)).not.toBeInTheDocument();
    expect(field).toHaveValue('');
  });

  it('says that the e-mail failed when the late list says so, and not as a success', async () => {
    const identity = fakeClient({
      inviteMember: lost(),
      listInvitations: () =>
        Promise.resolve([
          LISTED,
          { email: PERSON, status: 'Invited' as const, email_failed: true },
        ]),
    });
    const field = await send(identity, 'E-posta adresi', PERSON);
    await pass(LATER);
    // Once in the list and once at the form.
    expect(screen.getAllByText(FAILED)).toHaveLength(2);
    expect(document.querySelector('.ant-alert-success')).toBeNull();
    expect(field).toHaveValue(PERSON);
  });

  it('counts the wait from the request, not from the unknown result', async () => {
    const addReturnAddress = vi.fn(
      () =>
        new Promise<void>((_done, fail) =>
          setTimeout(() => fail(refusal(503, 'IdentityServiceUnavailable')), 5000),
        ),
    );
    const identity = fakeClient({ addReturnAddress, getApplication: reads([OLD], [OLD, NEW]) });
    await send(identity);
    await pass(5000);
    expect(screen.getByText(WAIT)).toBeVisible();
    await pass(LATER - 5000 - 1);
    expect(identity.getApplication).toHaveBeenCalledTimes(2);
    await pass(1);
    expect(screen.getByText('Adres eklendi.')).toBeVisible();
  });

  describe('for a new application', () => {
    const ADDED = {
      client_id: 'yeni',
      application_name: 'Yeni',
      environment: 'test' as const,
    };
    async function add(identity: IdentityClient, name: string) {
      const user = open(identity);
      await user.click(await button('Uygulama ekle'));
      const field = screen.getByLabelText('Uygulama adı');
      await user.type(field, name);
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
      fireEvent.submit(field.closest('form')!);
      await pass(0);
      return field;
    }
    const lists = (...answers: Application[][]) => {
      const listApplications = vi.fn<IdentityClient['listApplications']>();
      for (const answer of answers) listApplications.mockResolvedValueOnce(answer);
      return listApplications;
    };

    it('sends it once and finds it in the late list, also in other letters', async () => {
      const identity = fakeClient({
        registerApplication: lost(),
        listApplications: lists([SHOP], [SHOP], [SHOP, ADDED]),
      });
      const field = await add(identity, 'YENI');
      expect(screen.getByText(WAIT)).toBeVisible();
      fireEvent.submit(field.closest('form')!);
      await pass(LATER);
      expect(screen.getByText(/Uygulama listede var/)).toBeVisible();
      expect(field).toHaveValue('');
      expect(screen.getByRole('button', { name: /^Yeni/ })).toBeVisible();
      expect(identity.registerApplication).toHaveBeenCalledTimes(1);
      expect(sessionStorage).toHaveLength(0);
    });

    it.each([
      ['after the unknown result', lost()],
      ['while the request still runs', vi.fn(() => new Promise<never>(() => undefined))],
    ])('reads the list late when the form closes %s', async (_when, registerApplication) => {
      const identity = fakeClient({
        registerApplication,
        listApplications: lists([SHOP], [SHOP], [SHOP, ADDED]),
      });
      await add(identity, 'Yeni');
      await pass(3000);
      fireEvent.click(screen.getByRole('button', { name: 'İptal' }));
      await pass(LATER - 3000 - 1);
      expect(screen.queryByRole('button', { name: /^Yeni/ })).not.toBeInTheDocument();
      await pass(1);
      expect(screen.getByRole('button', { name: /^Yeni/ })).toBeVisible();
      await pass(LATER * 2);
      expect(identity.listApplications).toHaveBeenCalledTimes(3);
      expect(identity.registerApplication).toHaveBeenCalledTimes(1);
    });

    it('shows it after another application was open during the wait', async () => {
      const identity = fakeClient({
        registerApplication: lost(),
        listApplications: lists([SHOP], [SHOP], [SHOP, ADDED]),
      });
      await add(identity, 'Yeni');
      fireEvent.click(screen.getByRole('button', { name: /Mağaza/ }));
      await pass(LATER);
      fireEvent.click(screen.getByRole('button', { name: 'Uygulamalara dön' }));
      await pass(0);
      expect(screen.getByRole('button', { name: /^Yeni/ })).toBeVisible();
    });

    it('keeps the other application open when the late read fails', async () => {
      const listApplications = lists([SHOP], [SHOP]);
      listApplications.mockRejectedValueOnce(refusal(503, 'IdentityServiceUnavailable'));
      const identity = fakeClient({ registerApplication: lost(), listApplications });
      await add(identity, 'Yeni');
      fireEvent.click(screen.getByRole('button', { name: /Mağaza/ }));
      await pass(LATER);
      expect(listApplications).toHaveBeenCalledTimes(3);
      expect(screen.getByRole('heading', { level: 2, name: /Mağaza/ })).toBeVisible();
    });

    it('reads the list for the second name too when the first wait ends during its write', async () => {
      const registerApplication = vi
        .fn<IdentityClient['registerApplication']>()
        .mockRejectedValueOnce(refusal(503, 'IdentityServiceUnavailable'))
        .mockReturnValueOnce(new Promise<never>(() => undefined));
      const identity = fakeClient({
        registerApplication,
        listApplications: lists([SHOP], [SHOP], [SHOP], [SHOP], [SHOP, ADDED]),
      });
      const field = await add(identity, 'Birinci');
      await pass(10_000);
      fireEvent.change(field, { target: { value: 'Yeni' } });
      fireEvent.submit(field.closest('form')!);
      await pass(4000);
      expect(registerApplication).toHaveBeenCalledTimes(2);
      fireEvent.click(screen.getByRole('button', { name: 'İptal' }));
      await pass(LATER - 4000);
      expect(identity.listApplications).toHaveBeenCalledTimes(5);
      expect(screen.getByRole('button', { name: /^Yeni/ })).toBeVisible();
    });

    it('does not send the same name again when the form is opened again during the wait', async () => {
      const identity = fakeClient({
        registerApplication: lost(),
        listApplications: lists([SHOP], [SHOP], [SHOP, ADDED], [SHOP, ADDED]),
      });
      await add(identity, 'Yeni');
      fireEvent.click(screen.getByRole('button', { name: 'İptal' }));
      fireEvent.click(screen.getByRole('button', { name: 'Uygulama ekle' }));
      const field = screen.getByLabelText('Uygulama adı');
      fireEvent.change(field, { target: { value: 'yeni' } });
      fireEvent.submit(field.closest('form')!);
      await pass(0);
      expect(screen.getByText(WAIT)).toBeVisible();
      await pass(LATER);
      expect(screen.getByText(/Uygulama listede var/)).toBeVisible();
      expect(identity.registerApplication).toHaveBeenCalledTimes(1);
    });

    it('does not send the first name again after a second name', async () => {
      const identity = fakeClient({
        registerApplication: lost(),
        listApplications: vi.fn(() => Promise.resolve([SHOP])),
      });
      const field = await add(identity, 'Birinci');
      for (const value of ['Yeni', 'Birinci']) {
        fireEvent.change(field, { target: { value } });
        fireEvent.submit(field.closest('form')!);
        await pass(0);
      }
      expect(screen.getByText(WAIT)).toBeVisible();
      expect(identity.registerApplication).toHaveBeenCalledTimes(2);
    });

    it('still reads the list for the second name after the first name is typed again', async () => {
      const listApplications = lists([SHOP], [SHOP], [SHOP], [SHOP]);
      listApplications.mockResolvedValue([SHOP, ADDED]);
      const identity = fakeClient({ registerApplication: lost(), listApplications });
      const field = await add(identity, 'Birinci');
      await pass(5000);
      for (const value of ['Yeni', 'Birinci']) {
        fireEvent.change(field, { target: { value } });
        fireEvent.submit(field.closest('form')!);
        await pass(0);
      }
      await pass(LATER - 5000);
      expect(screen.queryByRole('button', { name: /^Yeni/ })).not.toBeInTheDocument();
      await pass(5000);
      expect(screen.getByRole('button', { name: /^Yeni/ })).toBeVisible();
      expect(identity.registerApplication).toHaveBeenCalledTimes(2);
    });

    it('still reads the list for the first name when the second one is found at once', async () => {
      const FIRST = { ...ADDED, client_id: 'birinci', application_name: 'Birinci' };
      const listApplications = lists([SHOP], [SHOP], [SHOP, ADDED]);
      listApplications.mockResolvedValue([SHOP, ADDED, FIRST]);
      const field = await add(
        fakeClient({ registerApplication: lost(), listApplications }),
        'Birinci',
      );
      fireEvent.change(field, { target: { value: 'Yeni' } });
      fireEvent.submit(field.closest('form')!);
      await pass(0);
      expect(screen.getByText(/Uygulama listede var/)).toBeVisible();
      fireEvent.click(screen.getByRole('button', { name: 'İptal' }));
      await pass(LATER);
      expect(screen.getByRole('button', { name: /^Birinci/ })).toBeVisible();
    });

    it('keeps the rows and the focus when the late read fails', async () => {
      const listApplications = lists([SHOP], [SHOP]);
      listApplications.mockRejectedValueOnce(refusal(503, 'IdentityServiceUnavailable'));
      const identity = fakeClient({ registerApplication: lost(), listApplications });
      await add(identity, 'Yeni');
      fireEvent.click(screen.getByRole('button', { name: 'İptal' }));
      const row = screen.getByRole('button', { name: /Mağaza/ });
      row.focus();
      await pass(LATER);
      expect(screen.getByRole('button', { name: 'Yeniden dene' })).toBeVisible();
      expect(row).toHaveFocus();
      expect(screen.getByRole('button', { name: 'Uygulama ekle' })).toBeVisible();
    });

    it('drops the rows when the late read is refused', async () => {
      const listApplications = lists([SHOP], [SHOP]);
      listApplications.mockRejectedValueOnce(refusal(403, 'PermissionError'));
      const identity = fakeClient({ registerApplication: lost(), listApplications });
      await add(identity, 'Yeni');
      fireEvent.click(screen.getByRole('button', { name: 'İptal' }));
      await pass(LATER);
      expect(screen.queryByRole('button', { name: /Mağaza/ })).not.toBeInTheDocument();
    });

    it('lets the person add it again only when the late list does not have it', async () => {
      const live = { ...ADDED, environment: 'live' as const };
      const identity = fakeClient({
        registerApplication: lost(),
        // The same name in the other environment is another application.
        listApplications: lists([SHOP, live], [SHOP, live], [SHOP, live], [SHOP, live]),
      });
      const field = await add(identity, 'Yeni');
      await pass(LATER);
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Uygulama listede yok. Uygulamayı yeniden ekleyebilirsiniz.',
      );
      expect(field).toHaveValue('Yeni');
      fireEvent.submit(field.closest('form')!);
      await pass(0);
      expect(identity.registerApplication).toHaveBeenCalledTimes(2);
    });
  });
});

describe('results and focus', () => {
  it('drops the unknown result when the new organization is in the list', async () => {
    const listOrganizations = vi
      .fn<IdentityClient['listOrganizations']>()
      .mockResolvedValueOnce(listing())
      .mockResolvedValue(listing(ONE));
    const createOrganization = () => Promise.reject(new ApiError({ kind: 'timeout', status: 0 }));
    const user = open(fakeClient({ listOrganizations, createOrganization }));
    await user.type(await screen.findByLabelText('Kurum adı'), 'Birinci{Enter}');
    expect(await button(/Mağaza/)).toBeVisible();
    expect(screen.queryByText(/sonucu bilinmiyor/)).not.toBeInTheDocument();
    expect(document.body).not.toHaveFocus();
  });

  it('keeps the focus on the page after "try again"', async () => {
    const listApplications = vi
      .fn<IdentityClient['listApplications']>()
      .mockRejectedValueOnce(refusal(503, 'IdentityServiceUnavailable'))
      .mockResolvedValue([SHOP]);
    const user = open(fakeClient({ listApplications }));
    await user.click(await button('Yeniden dene'));
    expect(document.body).not.toHaveFocus();
    expect(await button(/Mağaza/)).toBeVisible();
    expect(document.body).not.toHaveFocus();
  });

  it('keeps the focus on the page after "try again" without an account', async () => {
    const listOrganizations = vi
      .fn<IdentityClient['listOrganizations']>()
      .mockResolvedValueOnce({ ...listing(), account_ready: false })
      .mockResolvedValue(listing(ONE));
    const user = open(fakeClient({ listOrganizations }));
    await user.click(await button('Yeniden dene'));
    expect(await button(/Mağaza/)).toBeVisible();
    expect(document.body).not.toHaveFocus();
  });

  it('does not move the focus to the last row when the add form opens', async () => {
    const user = open(fakeClient());
    await user.click(await button(/Mağaza/));
    await user.click(await button(/Uygulamalara dön/));
    await user.click(await button('Uygulama ekle'));
    expect(screen.getByLabelText('Uygulama adı')).toHaveFocus();
    await user.click(await button('İptal'));
    expect(await button('Uygulama ekle')).toHaveFocus();
  });
});

describe('the typed value over a fresh sign-in', () => {
  const VALUE = 'https://b.example.test/x';
  const BACK = '/?organization=o1&application=c1';
  const refuse = () =>
    Promise.reject(
      Object.assign(refusal(403, 'ReauthenticationRequired'), {
        reauthenticationUrl: `${SITE}/api/method/sign_in.start?prompt=login`,
      }),
    );
  /** Types a value, gets the refusal and follows the sign-in link. */
  async function leave() {
    const user = open(fakeClient({ addReturnAddress: refuse }));
    await user.click(await button(/Mağaza/));
    await user.type(await screen.findByLabelText('Yeni adres'), `${VALUE}{Enter}`);
    const link = await screen.findByRole('link', { name: 'Yeniden giriş yap' });
    link.addEventListener('click', (event) => event.preventDefault());
    await user.click(link);
    expect(window.location.href).not.toContain('b.example');
    cleanup();
  }
  const comeBack = (url: string, user?: string) => {
    window.history.replaceState(null, '', url);
    return open(fakeClient(), user ? { user } : {});
  };

  it('puts the value back once and forgets it at once', async () => {
    await leave();
    expect(sessionStorage).toHaveLength(1);
    const user = comeBack(BACK);
    expect(await screen.findByLabelText('Yeni adres')).toHaveValue(VALUE);
    expect(sessionStorage).toHaveLength(0);
    expect(window.location.search).toBe('?organization=o1&application=c1');
    await user.click(await button(/Uygulamalara dön/));
    await user.click(await button(/Mağaza/));
    expect(await screen.findByLabelText('Yeni adres')).toHaveValue('');
  });

  it.each([
    ['another account', BACK, 'baska'],
    ['another application', BACK.replace('c1', 'c9'), undefined],
    ['another organization', BACK.replace('o1', 'o9'), undefined],
  ])('does not show the value to %s and deletes it', async (_name, url, person) => {
    await leave();
    const user = comeBack(url, person);
    if (url !== BACK) await user.click(await button(/Mağaza/));
    expect(await screen.findByLabelText('Yeni adres')).toHaveValue('');
    expect(sessionStorage).toHaveLength(0);
  });

  it('works without browser storage', async () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(blocked);
    await leave();
    comeBack(BACK);
    expect(await screen.findByLabelText('Yeni adres')).toHaveValue('');
  });
});

describe('the typed value over other ways out', () => {
  const VALUE = 'https://b.example.test/x';
  /** Writes one address that the server answers with `error`. */
  async function write(error: unknown, signOut?: () => Promise<void>) {
    const kept: (string | null)[] = [];
    const user = open(
      fakeClient({
        addReturnAddress: () => {
          kept.push(sessionStorage.getItem('identity.draft'));
          return error ? Promise.reject(error) : Promise.resolve();
        },
      }),
      signOut ? { signOut } : {},
    );
    await user.click(await button(/Mağaza/));
    await user.type(await screen.findByLabelText('Yeni adres'), `${VALUE}{Enter}`);
    await waitFor(() => expect(kept).toHaveLength(1));
    return { user, kept };
  }
  const EXPIRED = () => new ApiError({ kind: 'session_expired', status: 401 });

  it('keeps the value before the request, because an ended session leaves the page at once', async () => {
    const { kept } = await write(EXPIRED());
    expect(kept[0]).toContain(VALUE);
    cleanup();
    open(fakeClient());
    expect(await screen.findByLabelText('Yeni adres')).toHaveValue(VALUE);
    expect(sessionStorage).toHaveLength(0);
  });

  it.each([['IdentityConsoleSignInAgain'], ['IdentityLinkMissing']])(
    'opens the place of the value from the menu after a sign-out: %s',
    async (code) => {
      await write(refusal(409, code), () => Promise.resolve());
      expect(await screen.findByText(/Yazdığınız değer geri gelir/)).toBeVisible();
      expect(await button('Oturumu kapat')).toBeVisible();
      cleanup();
      window.history.replaceState(null, '', '/');
      open(fakeClient());
      expect(await screen.findByLabelText('Yeni adres')).toHaveValue(VALUE);
      expect(window.location.search).toBe('?organization=o1&application=c1');
    },
  );

  it('never gives the value to another account', async () => {
    await write(EXPIRED());
    cleanup();
    window.history.replaceState(null, '', '/');
    open(fakeClient(), { user: 'baska' });
    expect(await button(/Mağaza/)).toBeVisible();
    expect(window.location.search).toBe('');
    expect(sessionStorage).toHaveLength(0);
  });

  it.each([
    ['a success', undefined],
    ['a refused value', refusal(400, 'InvalidInput')],
    ['an existing record', refusal(409, 'IdentityConsoleConflict')],
    ['a forbidden write', refusal(403, 'IdentityConsoleForbidden')],
  ])('forgets the value after %s', async (_name, error) => {
    await write(error);
    await waitFor(() => expect(sessionStorage).toHaveLength(0));
  });

  it('puts the name of a new application back into the open form', async () => {
    const user = open(fakeClient({ registerApplication: () => Promise.reject(EXPIRED()) }));
    await user.click(await button('Uygulama ekle'));
    await user.type(screen.getByLabelText('Uygulama adı'), 'Yeni{Enter}');
    cleanup();
    const again = open(fakeClient());
    expect(await screen.findByLabelText('Uygulama adı')).toHaveValue('Yeni');
    await again.click(await button('İptal'));
    await again.click(await button('Uygulama ekle'));
    expect(screen.getByLabelText('Uygulama adı')).toHaveValue('');
  });

  it('puts the name of a new organization back', async () => {
    const none = { listOrganizations: () => Promise.resolve(listing()) };
    const user = open(fakeClient({ ...none, createOrganization: () => Promise.reject(EXPIRED()) }));
    await user.type(await screen.findByLabelText('Kurum adı'), 'Yeni kurum{Enter}');
    cleanup();
    open(fakeClient(none));
    expect(await screen.findByLabelText('Kurum adı')).toHaveValue('Yeni kurum');
  });
});

describe('what is kept and what is forgotten', () => {
  const VALUE = 'https://b.example.test/x';
  const CSRF = () => refusal(403, 'CSRFTokenError');
  const chosen = () => document.querySelector('.ant-select-selection-item');

  it('keeps the value and offers the sign-in after a failed security check', async () => {
    const user = open(fakeClient({ addReturnAddress: () => Promise.reject(CSRF()) }), {
      signOut: () => Promise.resolve(),
    });
    await user.click(await button(/Mağaza/));
    await user.type(await screen.findByLabelText('Yeni adres'), `${VALUE}{Enter}`);
    expect(await screen.findByRole('alert')).toHaveTextContent('Yeniden giriş yapın');
    expect(screen.getByText(/yazdığınız değerle açılır/)).toBeVisible();
    // A sign-out needs the same security check, so the way out is the sign-in itself.
    const url = new URL(
      screen.getByRole('link', { name: 'Yeniden giriş yap' }).getAttribute('href')!,
    );
    expect(url.origin + url.pathname).toBe(`${SITE}/api/method/platform_core.api.auth.start_login`);
    expect(url.searchParams.get('redirect_to')).toBe('/?organization=o1&application=c1');
    expect(screen.queryByRole('button', { name: 'Oturumu kapat' })).not.toBeInTheDocument();
    cleanup();
    open(fakeClient());
    expect(await screen.findByLabelText('Yeni adres')).toHaveValue(VALUE);
  });

  it('keeps the chosen environment over a sign-in, and a new form starts with "Test"', async () => {
    const expired = () => Promise.reject(new ApiError({ kind: 'session_expired', status: 401 }));
    const user = open(fakeClient({ registerApplication: expired }));
    await user.click(await button('Uygulama ekle'));
    await user.click(screen.getByRole('combobox'));
    await user.click(await screen.findByTitle('Canlı'));
    await user.type(screen.getByLabelText('Uygulama adı'), 'Yeni{Enter}');
    cleanup();
    const identity = fakeClient();
    const again = open(identity);
    expect(await screen.findByLabelText('Uygulama adı')).toHaveValue('Yeni');
    expect(chosen()).toHaveTextContent('Canlı');
    await again.click(await button('İptal'));
    await again.click(await button('Uygulama ekle'));
    expect(chosen()).toHaveTextContent('Test');
  });

  it.each([['production'], [undefined], [7]])(
    'takes "Test" when the kept environment is %s',
    async (environment) => {
      const draft = { user: 'kisi', organization: 'o1', application: '', field: 'application' };
      sessionStorage.setItem(
        'identity.draft',
        JSON.stringify({ ...draft, value: 'Yeni', environment }),
      );
      open(fakeClient());
      expect(await screen.findByLabelText('Uygulama adı')).toHaveValue('Yeni');
      expect(chosen()).toHaveTextContent('Test');
    },
  );

  it('does not write an added address into the field again after "back" and "forward"', async () => {
    const user = open(
      fakeClient({
        addReturnAddress: () =>
          Promise.reject(new ApiError({ kind: 'session_expired', status: 401 })),
      }),
    );
    await user.click(await button(/Mağaza/));
    await user.type(await screen.findByLabelText('Yeni adres'), `${VALUE}{Enter}`);
    cleanup();
    const again = open(fakeClient());
    await again.type(await screen.findByLabelText('Yeni adres'), '{Enter}');
    expect(await screen.findByText('Adres eklendi.')).toBeVisible();
    act(() => window.history.back());
    expect(await button(/Mağaza/)).toBeVisible();
    act(() => window.history.forward());
    expect(await screen.findByLabelText('Yeni adres')).toHaveValue('');
  });

  it.each([
    ['forgets the value when the person goes to another page', '/baska', 0],
    ['keeps the value when the panel leaves for the sign-in', '', 1],
  ])('%s while a write runs', async (_name, path, left) => {
    const user = open(fakeClient({ addReturnAddress: () => new Promise<never>(() => undefined) }));
    await user.click(await button(/Mağaza/));
    await user.type(await screen.findByLabelText('Yeni adres'), `${VALUE}{Enter}`);
    expect(sessionStorage).toHaveLength(1);
    // The router changes the address first. The panel's own sign-in leaves it as it is.
    if (path) window.history.pushState(null, '', path);
    cleanup();
    expect(sessionStorage).toHaveLength(left);
  });

  it.each([
    ['en', 'You sent too many requests. Wait a moment and try again.'],
    ['tr', 'Çok sayıda istek gönderdiniz. Biraz bekleyip yeniden deneyin.'],
  ] as const)('says what to do after too many requests: %s', async (locale, text) => {
    open(fakeClient({ listApplications: () => Promise.reject(toApiError(429, undefined)) }), {
      locale,
    });
    expect(await screen.findByText(text)).toBeVisible();
  });
});

describe('the kept value lives only for a sign-in', () => {
  const VALUE = 'https://b.example.test/x';
  const EXPIRED = () => new ApiError({ kind: 'session_expired', status: 401 });
  const ERRORS: [string, () => unknown][] = [
    ['stale', () => refusal(403, 'ReauthenticationRequired')],
    ['csrf', () => refusal(403, 'CSRFTokenError')],
    ['signIn', () => refusal(409, 'IdentityConsoleSignInAgain')],
    ['uncertain', () => new ApiError({ kind: 'timeout', status: 0 })],
  ];
  /** The person types an address in one application and gets the error. */
  async function fail(error: () => unknown) {
    const user = open(fakeClient({ addReturnAddress: () => Promise.reject(error()) }));
    await user.click(await button(/Mağaza/));
    await user.type(await screen.findByLabelText('Yeni adres'), `${VALUE}{Enter}`);
    await screen.findByRole('alert');
    expect(sessionStorage).toHaveLength(1);
    return user;
  }

  it.each(ERRORS)(
    'forgets it when the person opens another page after: %s',
    async (_name, error) => {
      await fail(error);
      // The router changes the address, then it removes the page.
      window.history.pushState(null, '', '/baska');
      cleanup();
      expect(sessionStorage).toHaveLength(0);
      window.history.replaceState(null, '', '/');
      open(fakeClient());
      expect(await button(/Mağaza/)).toBeVisible();
      expect(window.location.search).toBe('');
    },
  );

  it.each(ERRORS)(
    'forgets it when the person goes back to the list after: %s',
    async (_name, error) => {
      await fail(error);
      act(() => window.history.back());
      expect(await button(/Mağaza/)).toBeVisible();
      expect(sessionStorage).toHaveLength(0);
      act(() => window.history.forward());
      expect(await screen.findByLabelText('Yeni adres')).toHaveValue('');
    },
  );

  it.each(ERRORS.slice(0, 3))(
    'keeps it when the panel leaves for the sign-in after: %s',
    async (_name, error) => {
      await fail(error);
      cleanup();
      expect(sessionStorage).toHaveLength(1);
    },
  );

  it.each([
    ['the same address', '/?organization=o1&application=c1'],
    ['the menu', '/'],
  ])('uses it once after a way back to %s, also without a new write', async (_name, url) => {
    await fail(EXPIRED);
    cleanup();
    window.history.replaceState(null, '', '/?organization=o1');
    window.history.pushState(null, '', url);
    open(fakeClient());
    expect(await screen.findByLabelText('Yeni adres')).toHaveValue(VALUE);
    act(() => window.history.back());
    expect(await button(/Mağaza/)).toBeVisible();
    act(() => window.history.forward());
    expect(await screen.findByLabelText('Yeni adres')).toHaveValue('');
  });

  it('forgets it at the first change of the field, also after a change of the environment', async () => {
    const user = open(
      fakeClient({
        registerApplication: () => Promise.reject(refusal(409, 'IdentityConsoleSignInAgain')),
      }),
    );
    await user.click(await button('Uygulama ekle'));
    await user.type(screen.getByLabelText('Uygulama adı'), 'Yeni{Enter}');
    await screen.findByRole('alert');
    await user.click(screen.getByRole('combobox'));
    await user.click(await screen.findByTitle('Canlı'));
    expect(sessionStorage).toHaveLength(1);
    await user.type(screen.getByLabelText('Uygulama adı'), '2');
    expect(sessionStorage).toHaveLength(0);
  });

  it('uses it only when its form is on the screen', async () => {
    await fail(EXPIRED);
    cleanup();
    window.history.replaceState(null, '', '/');
    const refused = () => Promise.reject(refusal(409, 'IdentityConsoleSignInAgain'));
    open(fakeClient({ listOrganizations: refused }));
    expect(await screen.findByText(/yeniden giriş yapmanız gerekiyor/)).toBeVisible();
    expect(sessionStorage).toHaveLength(1);
    cleanup();
    window.history.replaceState(null, '', '/');
    open(fakeClient());
    expect(await screen.findByLabelText('Yeni adres')).toHaveValue(VALUE);
    expect(sessionStorage).toHaveLength(0);
  });

  it('forgets it when the person chooses another organization', async () => {
    const identity = fakeClient({
      listOrganizations: () => Promise.resolve(listing(ONE, TWO)),
      registerApplication: () => Promise.reject(refusal(409, 'IdentityConsoleSignInAgain')),
    });
    const user = open(identity);
    await user.click(await button('Uygulama ekle'));
    await user.type(screen.getByLabelText('Uygulama adı'), 'Yeni{Enter}');
    await screen.findByRole('alert');
    expect(sessionStorage).toHaveLength(1);
    await user.click(screen.getByRole('combobox', { name: 'Kurum' }));
    await user.click(await screen.findByText('İkinci'));
    await waitFor(() => expect(sessionStorage).toHaveLength(0));
  });

  it.each([
    ['Test', 'Canlı'],
    ['Canlı', 'Test'],
  ])('follows a change of the environment after an error: %s to %s', async (first, second) => {
    const choose = async (user: ReturnType<typeof open>, name: string) => {
      await user.click(screen.getByRole('combobox'));
      const options = await screen.findAllByTitle(name);
      await user.click(options[options.length - 1]!);
    };
    const user = open(
      fakeClient({
        registerApplication: () => Promise.reject(refusal(409, 'IdentityConsoleSignInAgain')),
      }),
    );
    await user.click(await button('Uygulama ekle'));
    if (first !== 'Test') await choose(user, first);
    await user.type(screen.getByLabelText('Uygulama adı'), 'Yeni{Enter}');
    expect(await screen.findByRole('alert')).toBeVisible();
    await choose(user, second);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    cleanup();
    open(fakeClient());
    expect(await screen.findByLabelText('Uygulama adı')).toHaveValue('Yeni');
    expect(document.querySelector('.ant-select-selection-item')).toHaveTextContent(second);
  });
});

describe('the list next to an open form', () => {
  const never = () => new Promise<never>(() => undefined);
  async function start(identity: IdentityClient) {
    const user = open(identity);
    await user.click(await button('Uygulama ekle'));
    await user.type(screen.getByLabelText('Uygulama adı'), 'Yeni{Enter}');
    expect(identity.registerApplication).toHaveBeenCalledTimes(1);
    return user;
  }

  it('is read again once when the person opens a row while a write runs', async () => {
    const identity = fakeClient({ registerApplication: vi.fn(never) });
    const user = await start(identity);
    await user.click(await button(/Mağaza/));
    expect(await button(/Uygulamalara dön/)).toBeVisible();
    await waitFor(() => expect(identity.listApplications).toHaveBeenCalledTimes(2));
    await user.click(await button(/Uygulamalara dön/));
    expect(await button(/Mağaza/)).toBeVisible();
    expect(identity.listApplications).toHaveBeenCalledTimes(2);
  });

  it('is not read again when the page or the organization closes while a write runs', async () => {
    const identity = fakeClient({
      registerApplication: vi.fn(never),
      listOrganizations: vi.fn(() => Promise.resolve(listing(ONE, TWO))),
    });
    const user = await start(identity);
    await user.click(screen.getByRole('combobox', { name: 'Kurum' }));
    await user.click(await screen.findByText('İkinci'));
    await waitFor(() =>
      expect(identity.listApplications).toHaveBeenCalledWith('o2', expect.anything()),
    );
    await user.click(await button('Uygulama ekle'));
    await user.type(screen.getByLabelText('Uygulama adı'), 'Yeni{Enter}');
    cleanup();
    await act(async () => Promise.resolve());
    expect(vi.mocked(identity.listApplications).mock.calls.map(([key]) => key)).toEqual([
      'o1',
      'o2',
    ]);
    expect(identity.listOrganizations).toHaveBeenCalledTimes(1);
  });

  it('is read again when the name of a new organization is in use', async () => {
    const identity = fakeClient({
      listOrganizations: vi.fn(() => Promise.resolve(listing())),
      createOrganization: vi.fn(() => Promise.reject(refusal(409, 'IdentityConsoleConflict'))),
    });
    const user = open(identity);
    await user.type(await screen.findByLabelText('Kurum adı'), 'Yeni kurum{Enter}');
    await waitFor(() => expect(identity.listOrganizations).toHaveBeenCalledTimes(2));
    const name = await screen.findByLabelText('Kurum adı');
    expect(name).toHaveValue('Yeni kurum');
    expect(name).toHaveAccessibleDescription('Bu ad kullanılıyor. Başka bir ad yazın.');
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(name).toHaveFocus();
    await user.type(name, '2');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the environment and the focus while a write runs', async () => {
    let fail: () => void = () => undefined;
    const identity = fakeClient({
      registerApplication: vi.fn(
        () =>
          new Promise<never>((_resolve, reject) => {
            fail = () => reject(refusal(409, 'IdentityConsoleSignInAgain'));
          }),
      ),
    });
    const user = await start(identity);
    const choice = screen.getByRole('combobox');
    await user.click(choice);
    expect(choice).toHaveFocus();
    await user.keyboard('{ArrowDown}{Enter}');
    expect(document.querySelector('.ant-select-dropdown')).toBeNull();
    expect(document.querySelector('.ant-select-selection-item')).toHaveTextContent('Test');
    await act(async () => fail());
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(choice).toHaveFocus();
    expect(sessionStorage.getItem('identity.draft')).toContain('"environment":"test"');
    expect(identity.registerApplication).toHaveBeenCalledTimes(1);
  });

  it('is read again when the person cancels a running write', async () => {
    const identity = fakeClient({ registerApplication: () => new Promise<never>(() => undefined) });
    const user = open(identity);
    await user.click(await button('Uygulama ekle'));
    await user.type(screen.getByLabelText('Uygulama adı'), 'Yeni{Enter}');
    await user.click(await button('İptal'));
    await waitFor(() => expect(identity.listApplications).toHaveBeenCalledTimes(2));
    expect(sessionStorage).toHaveLength(0);
  });

  it('is not read again when nothing was sent', async () => {
    const identity = fakeClient();
    const user = open(identity);
    await user.click(await button('Uygulama ekle'));
    await user.click(await button('İptal'));
    expect(await button('Uygulama ekle')).toHaveFocus();
    expect(identity.listApplications).toHaveBeenCalledTimes(1);
  });

  it('keeps the form and its value when only the list is tried again', async () => {
    const listApplications = vi
      .fn<IdentityClient['listApplications']>()
      .mockResolvedValueOnce([SHOP])
      .mockRejectedValueOnce(refusal(503, 'IdentityServiceUnavailable'))
      .mockResolvedValue([SHOP]);
    const identity = fakeClient({
      listApplications,
      registerApplication: () => Promise.reject(new ApiError({ kind: 'timeout', status: 0 })),
    });
    const user = open(identity);
    await user.click(await button('Uygulama ekle'));
    await user.type(screen.getByLabelText('Uygulama adı'), 'Yeni{Enter}');
    await user.click(await button('Yeniden dene'));
    expect(await button(/Mağaza/)).toBeVisible();
    expect(screen.getByLabelText('Uygulama adı')).toHaveValue('Yeni');
    expect(identity.listOrganizations).toHaveBeenCalledTimes(1);
  });
});

describe('opening and closing', () => {
  it('never shows the list between "Add" and the new application', async () => {
    const user = open(fakeClient());
    await user.click(await button('Uygulama ekle'));
    await user.type(screen.getByLabelText('Uygulama adı'), 'Yeni');
    const seen: boolean[] = [];
    const watch = new MutationObserver(() =>
      seen.push(
        !!screen.queryByLabelText('Uygulama adı') || !!screen.queryByText(/Uygulamalara dön/),
      ),
    );
    watch.observe(document.body, { childList: true, subtree: true });
    await user.click(await button('Ekle'));
    await screen.findByText(/Uygulama eklendi/);
    watch.disconnect();
    expect(seen.length).toBeGreaterThan(0);
    expect(seen).not.toContain(false);
  });

  it('ignores the second click of a double click on what has just opened', async () => {
    const user = open(fakeClient());
    await user.click(await button(/Mağaza/));
    const back = await button(/Uygulamalara dön/);
    fireEvent.click(back, { detail: 2 });
    expect(back).toBeVisible();
    fireEvent.click(back, { detail: 1 });
    const row = await button(/Mağaza/);
    fireEvent.click(row, { detail: 2 });
    expect(row).toBeVisible();
  });

  it('starts every new form with "Test"', async () => {
    const user = open(fakeClient());
    await user.click(await button('Uygulama ekle'));
    await user.click(screen.getByRole('combobox'));
    await user.click(await screen.findByTitle('Canlı'));
    expect(document.querySelector('.ant-select-selection-item')).toHaveTextContent('Canlı');
    await user.click(await button('İptal'));
    await user.click(await button('Uygulama ekle'));
    expect(document.querySelector('.ant-select-selection-item')).toHaveTextContent('Test');
  });

  it('takes "application added" away when its next step is done', async () => {
    const user = open(fakeClient());
    await user.click(await button('Uygulama ekle'));
    await user.type(screen.getByLabelText('Uygulama adı'), 'Yeni{Enter}');
    expect(await screen.findByText(/Uygulama eklendi/)).toBeVisible();
    await user.type(await screen.findByLabelText('Yeni adres'), 'https://b.example.test/x{Enter}');
    expect(await screen.findByText('Adres eklendi.')).toBeVisible();
    expect(screen.queryByText(/Uygulama eklendi/)).not.toBeInTheDocument();
  });

  it('keeps the name of an organization with an unknown result', async () => {
    const user = open(
      fakeClient({
        listOrganizations: () => Promise.resolve(listing()),
        createOrganization: () => Promise.reject(new ApiError({ kind: 'timeout', status: 0 })),
      }),
    );
    await user.type(await screen.findByLabelText('Kurum adı'), 'Yeni kurum{Enter}');
    expect(await screen.findByText(/sonucu bilinmiyor/)).toBeVisible();
    expect(await screen.findByLabelText('Kurum adı')).toHaveValue('Yeni kurum');
  });

  it('moves the focus only when the person opens the application on this page', async () => {
    window.history.replaceState(null, '', '/?organization=o1&application=c1');
    const user = open(fakeClient());
    const back = await button(/Uygulamalara dön/);
    expect(back).not.toHaveFocus();
    await user.click(back);
    await user.click(await button(/Mağaza/));
    expect(await button(/Uygulamalara dön/)).toHaveFocus();
  });

  it('reads every explanation with its field', async () => {
    const user = open(fakeClient());
    await user.click(await button('Uygulama ekle'));
    expect(screen.getByRole('combobox')).toHaveAccessibleDescription(
      /bu sayfada değiştiremezsiniz.*Deneme için/,
    );
    await user.click(await button('İptal'));
    await user.click(await button(/Mağaza/));
    expect(await screen.findByLabelText('Yeni adres')).toHaveAccessibleDescription(
      /bu adrese döner.*Örnek/,
    );
    expect(screen.getByLabelText('E-posta adresi')).toHaveAccessibleDescription(
      /ayarlarını yönetebilir.*Kişiye e-posta gider/,
    );
  });
});

describe('the place in the address of the page', () => {
  it('goes from the application back to the list with the browser button', async () => {
    const user = open(fakeClient());
    await user.click(await button(/Mağaza/));
    expect(window.location.search).toBe('?organization=o1&application=c1');
    expect(await screen.findByLabelText('Yeni adres')).toBeVisible();
    act(() => window.history.back());
    await waitFor(() => expect(screen.queryByLabelText('Yeni adres')).not.toBeInTheDocument());
    expect(await button(/Mağaza/)).toHaveFocus();
  });

  it('keeps the open application over a reload', async () => {
    const user = open(fakeClient());
    await user.click(await button(/Mağaza/));
    cleanup();
    open(fakeClient());
    expect(await screen.findByRole('heading', { name: 'Mağaza' })).toBeVisible();
  });
});

describe('messages', () => {
  it('asks for a new sign-in when the session has no identity link', async () => {
    open(
      fakeClient({ listOrganizations: () => Promise.reject(refusal(403, 'IdentityLinkMissing')) }),
      { signOut: () => Promise.resolve() },
    );
    expect(await screen.findByText(/yeniden giriş yapmanız gerekiyor/)).toBeVisible();
    expect(await button('Oturumu kapat')).toBeVisible();
  });

  it('writes the free limit with its unit', async () => {
    open(fakeClient());
    expect(await screen.findByText(/^10[.,]000 kişi$/)).toBeVisible();
    expect(screen.getByText('Aylık ücretsiz sınır')).toBeVisible();
    expect(screen.getByText(/^8[.,]766 kişi$/)).toBeVisible();
  });

  it('writes one person in English', async () => {
    const usage = { month: '2026-12', active_users: 1, free_limit: 2, free_remaining: 1 };
    open(fakeClient({ getUsage: () => Promise.resolve(usage) }), { locale: 'en' });
    expect(await screen.findByText('1 person')).toBeVisible();
    expect(screen.getByText('2 people')).toBeVisible();
  });

  it('says "application added" in a live region that was already on the page', async () => {
    const user = open(fakeClient());
    await user.click(await button('Uygulama ekle'));
    const regions = screen.getAllByRole('status');
    await user.type(screen.getByLabelText('Uygulama adı'), 'Yeni{Enter}');
    const text = await screen.findByText(/Uygulama eklendi/);
    expect(regions).toContain(text.closest('[role="status"]'));
    expect(await button(/Uygulamalara dön/)).toHaveFocus();
    expect(text).toBeVisible();
  });

  it('draws no empty action row under a problem without an action', async () => {
    const user = open(fakeClient());
    await user.click(await button('Uygulama ekle'));
    await user.click(await button('Ekle'));
    await screen.findByText('Bu alanı doldurun.');
    const rows = Array.from(document.querySelectorAll('.module-actions'));
    expect(rows.filter((row) => !row.childElementCount)).toEqual([]);
  });
});

describe('reading the same record again', () => {
  const later = () => {
    let finish: (addresses: string[]) => void = () => undefined;
    let fail: (error: unknown) => void = () => undefined;
    const getApplication = vi
      .fn<IdentityClient['getApplication']>()
      .mockResolvedValueOnce({ ...SHOP, redirect_uris: ['https://a.example.test/x'] })
      .mockImplementation(
        () =>
          new Promise((resolve, reject) => {
            finish = (redirect_uris) => resolve({ ...SHOP, redirect_uris });
            fail = reject;
          }),
      );
    return { getApplication, finish: (x: string[]) => finish(x), fail: (e: unknown) => fail(e) };
  };
  const add = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await button(/Mağaza/));
    await screen.findByText('https://a.example.test/x');
    await user.type(screen.getByLabelText('Yeni adres'), 'https://b.example.test/x{Enter}');
    await screen.findByText('Adres eklendi.');
  };

  it('keeps the old list until the new reply comes', async () => {
    const { getApplication, finish } = later();
    const user = open(fakeClient({ getApplication }));
    await add(user);
    expect(getApplication).toHaveBeenCalledTimes(2);
    expect(screen.getByText('https://a.example.test/x')).toBeVisible();
    expect(screen.queryByText(/yükleniyor/i)).not.toBeInTheDocument();
    await act(async () => finish(['https://b.example.test/x']));
    expect(screen.getByText('https://b.example.test/x')).toBeVisible();
    expect(screen.queryByText('https://a.example.test/x')).not.toBeInTheDocument();
  });

  it('drops the old list when the server refuses the new read', async () => {
    const { getApplication, fail } = later();
    const user = open(fakeClient({ getApplication }));
    await add(user);
    await act(async () => fail(refusal(403, 'IdentityConsoleForbidden')));
    expect(screen.queryByText('https://a.example.test/x')).not.toBeInTheDocument();
    expect(screen.queryByText('Mağaza')).not.toBeInTheDocument();
  });

  it.each([
    ['another application', '?organization=o1&application=c2'],
    ['another organization', '?organization=o2&application=c2'],
  ])('drops the old data at once for %s', async (_name, search) => {
    const getApplication = vi
      .fn<IdentityClient['getApplication']>()
      .mockResolvedValueOnce({ ...SHOP, redirect_uris: ['https://a.example.test/x'] })
      .mockReturnValue(new Promise(() => undefined));
    const listInvitations = vi
      .fn<IdentityClient['listInvitations']>()
      .mockResolvedValueOnce([
        { email: 'kisi@example.test', status: 'Invited', email_failed: false },
      ])
      .mockReturnValue(new Promise(() => undefined));
    const second = { ...SHOP, client_id: 'c2', application_name: 'İkinci uygulama' };
    const user = open(
      fakeClient({
        listOrganizations: () => Promise.resolve(listing(ONE, TWO)),
        listApplications: () => Promise.resolve([SHOP, second]),
        getApplication,
        listInvitations,
      }),
    );
    await user.click(await button(/Mağaza/));
    await screen.findByText('https://a.example.test/x');
    await user.type(screen.getByLabelText('Yeni adres'), 'yarım');
    // The browser's back and forward buttons can go straight from one application to another.
    act(() => {
      window.history.pushState(null, '', `/${search}`);
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(await screen.findByRole('heading', { name: 'İkinci uygulama' })).toBeVisible();
    expect(screen.queryByText('https://a.example.test/x')).not.toBeInTheDocument();
    expect(screen.queryByText('kisi@example.test')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Yeni adres')).toHaveValue('');
  });
});
