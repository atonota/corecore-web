import { LanguageProvider } from '@/app/locale';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api';
import AdministrationPage from '../administration/Page';
import {
  ModuleProvider,
  type ModuleClient,
  type UserAdminClient,
  type UserRecord,
} from '../runtime';

// CW-P77: after a failed role profile assignment the dialog reads the current roles again.
// An applied write is shown and never sent twice. A write that did not happen needs a new
// review and a new confirmation. Without a right or a read, writing stays closed.
const SELF = 'yonetici@example.test';
const OTHER = 'ornek.calisan@example.test';
const SALES = 'Satış Çalışanı';
const LEAVE = 'İzin Onaycısı';

const record = (roleProfiles: string[], roles: string[]): UserRecord => ({
  name: OTHER,
  fullName: 'Örnek Çalışan',
  enabled: true,
  lastLogin: null,
  roleProfiles,
  roles,
});

const lost = () => new ApiError({ kind: 'network', status: 0 });

function fakeClient(overrides: Partial<UserAdminClient> = {}): UserAdminClient {
  return {
    listUsers: vi.fn().mockResolvedValue({
      users: [{ name: OTHER, fullName: 'Örnek Çalışan', enabled: true, lastLogin: null }],
      hasNext: false,
    }),
    getUser: vi.fn().mockResolvedValue(record([SALES], ['Sales User'])),
    listRoleProfiles: vi.fn().mockResolvedValue([SALES, LEAVE]),
    getRoleProfile: vi.fn(async (name: string) => ({
      name,
      roles: name === LEAVE ? ['Leave Approver'] : ['Sales User'],
    })),
    previewInvite: vi.fn(),
    sendInvite: vi.fn(),
    setRoleProfiles: vi.fn().mockRejectedValue(lost()),
    ...overrides,
  };
}

function renderPage(admin: UserAdminClient) {
  const client: ModuleClient = { userAdmin: () => Promise.resolve(admin) };
  return render(
    <LanguageProvider initialLanguage="tr">
      <ModuleProvider value={{ tenant: 'example-site', user: SELF, mode: 'example', client }}>
        <AdministrationPage />
      </ModuleProvider>
    </LanguageProvider>,
  );
}

/** Opens the record, chooses the leave approver profile and confirms once. */
async function assignOnce() {
  fireEvent.click(await screen.findByRole('button', { name: /Örnek Çalışan/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Rol profilini değiştir' }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.mouseDown(within(dialog).getByRole('combobox'));
  fireEvent.click(await screen.findByTitle(LEAVE));
  expect(await within(dialog).findByText('Leave Approver')).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Profili ata' }));
  return dialog;
}

afterEach(cleanup);

describe('CW-P77 role profile assignment after a failure', () => {
  it('A: shows the applied profile after a lost response and does not write again', async () => {
    const getUser = vi
      .fn()
      .mockResolvedValueOnce(record([SALES], ['Sales User']))
      .mockResolvedValue(record([LEAVE], ['Leave Approver']));
    const admin = fakeClient({ getUser });
    renderPage(admin);
    const dialog = await assignOnce();

    expect(
      await within(dialog).findByText('Profil zaten atanmış. İstek yeniden gönderilmedi.'),
    ).toBeInTheDocument();
    expect(getUser).toHaveBeenCalledTimes(2);
    expect(within(dialog).queryByRole('button', { name: /ata$/ })).toBeNull();
    const close = within(dialog).getByRole('button', { name: 'Kapat' });
    await waitFor(() => expect(close).toHaveFocus());
    fireEvent.click(close);
    expect(await screen.findByText('Rol profili atandı.')).toBeVisible();
    expect(screen.getByText(LEAVE)).toBeVisible();
    expect(admin.setRoleProfiles).toHaveBeenCalledTimes(1);
  });

  it('says why the server refused the write and offers a new confirmation', async () => {
    const admin = fakeClient({
      setRoleProfiles: vi
        .fn()
        .mockRejectedValue(new ApiError({ kind: 'rate_limited', status: 429 })),
    });
    renderPage(admin);
    const dialog = await assignOnce();
    expect(
      await within(dialog).findByText(
        'Kısa sürede çok istek gönderdiniz. Biraz bekleyip tekrar deneyin.',
      ),
    ).toBeInTheDocument();
    expect(admin.setRoleProfiles).toHaveBeenCalledTimes(1);
  });

  it('closes writing when the server refuses the write for a missing right', async () => {
    const admin = fakeClient({
      setRoleProfiles: vi.fn().mockRejectedValue(new ApiError({ kind: 'forbidden', status: 403 })),
    });
    renderPage(admin);
    const dialog = await assignOnce();
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
    expect(within(dialog).queryByText(/yeniden onaylayın/)).toBeNull();
    expect(within(dialog).queryByRole('button', { name: /ata$/ })).toBeNull();
    expect(admin.setRoleProfiles).toHaveBeenCalledTimes(1);
  });

  it('B: offers one more write only after a fresh read and a new confirmation', async () => {
    // Another administrator changed the roles meanwhile. The new difference uses them.
    const getUser = vi
      .fn()
      .mockResolvedValueOnce(record([SALES], ['Sales User']))
      .mockResolvedValue(record([], ['Website User']));
    const setRoleProfiles = vi
      .fn()
      .mockRejectedValueOnce(lost())
      .mockResolvedValue({ roleProfiles: [LEAVE], roles: ['Leave Approver'] });
    const admin = fakeClient({ getUser, setRoleProfiles });
    renderPage(admin);
    const dialog = await assignOnce();

    expect(
      await within(dialog).findByText(
        'Profil atanmadı. Güncel farkı inceleyin ve yeniden onaylayın.',
      ),
    ).toBeInTheDocument();
    expect(getUser).toHaveBeenCalledTimes(2);
    expect(within(dialog).getByText('Website User kalkar.')).toBeInTheDocument();
    expect(within(dialog).queryByText('Sales User kalkar.')).toBeNull();
    expect(setRoleProfiles).toHaveBeenCalledTimes(1);

    const again = within(dialog).getByRole('button', { name: 'Onayla ve yeniden ata' });
    await waitFor(() => expect(again).toHaveFocus());
    expect(again).toBeEnabled();
    fireEvent.click(again);
    fireEvent.click(again);
    expect(await screen.findByText('Rol profili atandı.')).toBeVisible();
    expect(setRoleProfiles).toHaveBeenCalledTimes(2);
  });

  it('B: a second failure needs one more read before any write', async () => {
    const getUser = vi.fn().mockResolvedValue(record([SALES], ['Sales User']));
    const setRoleProfiles = vi.fn().mockRejectedValue(lost());
    const admin = fakeClient({ getUser, setRoleProfiles });
    renderPage(admin);
    const dialog = await assignOnce();
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Onayla ve yeniden ata' }));
    await waitFor(() => expect(getUser).toHaveBeenCalledTimes(3));
    expect(setRoleProfiles).toHaveBeenCalledTimes(2);
  });

  it('C: keeps writing closed and says why when the right is removed', async () => {
    const getUser = vi
      .fn()
      .mockResolvedValueOnce(record([SALES], ['Sales User']))
      .mockRejectedValue(new ApiError({ kind: 'forbidden', status: 403 }));
    const admin = fakeClient({ getUser });
    renderPage(admin);
    const dialog = await assignOnce();

    expect(
      await within(dialog).findByText(
        'Bu kullanıcının rol profilini artık değiştiremezsiniz. Yetkiniz kalkmış olabilir.',
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText('Pencereyi kapatın. Yetkinizi başka bir yöneticiye denetletin.'),
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /ata$/ })).toBeNull();
    expect(admin.setRoleProfiles).toHaveBeenCalledTimes(1);
  });

  it('C: treats a hidden role table on the fresh read as a removed right', async () => {
    const getUser = vi
      .fn()
      .mockResolvedValueOnce(record([SALES], ['Sales User']))
      .mockResolvedValue({
        name: OTHER,
        fullName: 'Örnek Çalışan',
        enabled: true,
        lastLogin: null,
      });
    renderPage(fakeClient({ getUser }));
    const dialog = await assignOnce();
    expect(
      await within(dialog).findByText(
        'Bu kullanıcının rol profilini artık değiştiremezsiniz. Yetkiniz kalkmış olabilir.',
      ),
    ).toBeInTheDocument();
  });

  it('C: keeps writing closed when the fresh read fails and lets the user read again', async () => {
    const getUser = vi
      .fn()
      .mockResolvedValueOnce(record([SALES], ['Sales User']))
      .mockRejectedValueOnce(lost())
      .mockResolvedValue(record([LEAVE], ['Leave Approver']));
    const admin = fakeClient({ getUser });
    renderPage(admin);
    const dialog = await assignOnce();

    expect(
      await within(dialog).findByText(
        'Güncel rolleri okuyamadık. Profil atanmış da olabilir, atanmamış da. Bu yüzden atama kapalı.',
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        'Rolleri yeniden okuyun. Denetim başarılı olmadan yeniden atamayın.',
      ),
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /ata$/ })).toBeNull();
    const reread = within(dialog).getByRole('button', { name: 'Rolleri yeniden oku' });
    await waitFor(() => expect(reread).toHaveFocus());
    fireEvent.click(reread);
    expect(
      await within(dialog).findByText('Profil zaten atanmış. İstek yeniden gönderilmedi.'),
    ).toBeInTheDocument();
    expect(admin.setRoleProfiles).toHaveBeenCalledTimes(1);
  });
});
