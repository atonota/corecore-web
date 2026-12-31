import { LanguageProvider } from '@/app/locale';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api';
import AdministrationPage from '../administration/Page';
import {
  ModuleProvider,
  type InviteInput,
  type InvitePreview,
  type ModuleClient,
  type UserAdminClient,
} from '../runtime';

// CW-P69 (G-98): the invitation preview always matches the current recipient and form.
const SELF = 'yonetici@example.test';
const A = 'ilk.adres@example.test';
const B = 'yeni.adres@example.test';
const DIGEST_A = 'a'.repeat(64);
const DIGEST_B = 'b'.repeat(64);

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return { promise, resolve, reject };
}

const previewOf = (email: string, digest: string): InvitePreview => ({
  digest,
  operations: [{ operation: 'create_user', target: email, destructive: false }],
});

/** A client whose previews wait until the test answers them, one by one. */
function heldClient() {
  const calls: { input: InviteInput; answer: Deferred<InvitePreview> }[] = [];
  const admin: UserAdminClient = {
    listUsers: vi.fn().mockResolvedValue({ users: [], hasNext: false }),
    getUser: vi.fn(),
    listRoleProfiles: vi.fn().mockResolvedValue([]),
    getRoleProfile: vi.fn(),
    // The panel aborts a stale preview. A late server answer still arrives, so the fake ignores
    // the signal on purpose.
    previewInvite: vi.fn((input: InviteInput) => {
      const answer = deferred<InvitePreview>();
      calls.push({ input, answer });
      return answer.promise;
    }),
    sendInvite: vi.fn().mockResolvedValue(undefined),
    setRoleProfiles: vi.fn(),
  };
  return { admin, calls };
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

async function openInvite() {
  fireEvent.click(await screen.findByRole('button', { name: 'Davet et' }));
}

const email = () => screen.getByLabelText(/^E-posta/) as HTMLInputElement;
// antd keeps the loading icon in a leave motion that jsdom never ends, so the name may carry it.
const sendButton = () => screen.getByRole('button', { name: /Daveti gönder$/ });
const preview = () => fireEvent.click(sendButton());
const expectReady = () => expect(sendButton()).not.toHaveClass('ant-btn-loading');
const UNAVAILABLE = 'Davet hizmeti şu an çalışmıyor. Daha sonra yeniden deneyin.';

afterEach(cleanup);

describe('CW-P69 invitation preview matches the current form', () => {
  it('CW-P69-A a late preview of A does not open the send for B', async () => {
    const { admin, calls } = heldClient();
    renderPage(admin);
    await openInvite();
    fireEvent.change(email(), { target: { value: A } });
    preview();
    await waitFor(() => expect(calls).toHaveLength(1));
    fireEvent.change(email(), { target: { value: B } });
    await act(async () => calls[0]?.answer.resolve(previewOf(A, DIGEST_A)));

    expect(screen.queryByRole('button', { name: 'Onayla ve gönder' })).toBeNull();
    expect(screen.queryByText('Davet şu işlemleri yapacak:')).toBeNull();
    expect(email().value).toBe(B);
    // The preview of B can start at once. The edit released the stale request.
    expectReady();
    expect(admin.sendInvite).not.toHaveBeenCalled();
  });

  it('CW-P69-B a late error of the old name does not show, and the preview runs again', async () => {
    const { admin, calls } = heldClient();
    renderPage(admin);
    await openInvite();
    fireEvent.change(email(), { target: { value: B } });
    fireEvent.change(screen.getByLabelText('Ad'), { target: { value: 'Eski' } });
    preview();
    await waitFor(() => expect(calls).toHaveLength(1));
    fireEvent.change(screen.getByLabelText('Ad'), { target: { value: 'Yeni' } });
    await act(async () =>
      calls[0]?.answer.reject(
        new ApiError({ kind: 'unavailable', status: 503, code: 'IdentityServiceUnavailable' }),
      ),
    );
    expect(screen.queryByText(UNAVAILABLE)).toBeNull();
    expectReady();

    preview();
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]?.input).toEqual({
      email: B,
      firstName: 'Yeni',
      lastName: '',
      nameOrder: 'given_first',
    });
    await act(async () => calls[1]?.answer.resolve(previewOf(B, DIGEST_B)));
    expect(await screen.findByRole('button', { name: 'Onayla ve gönder' })).toBeVisible();
  });

  it('CW-P69-B an error that is already shown goes away on the next edit', async () => {
    const { admin, calls } = heldClient();
    renderPage(admin);
    await openInvite();
    fireEvent.change(email(), { target: { value: B } });
    preview();
    await waitFor(() => expect(calls).toHaveLength(1));
    await act(async () => calls[0]?.answer.reject({ kind: 'conflict', status: 409 }));
    expect(await screen.findByText('Bu e-posta ile bir kullanıcı zaten var.')).toBeVisible();

    fireEvent.change(screen.getByLabelText('Soyad'), { target: { value: 'Kişi' } });
    expect(screen.queryByText('Bu e-posta ile bir kullanıcı zaten var.')).toBeNull();
    expectReady();
  });

  it('CW-P69-C the confirmation names B and sends one request with B data and B digest', async () => {
    const { admin, calls } = heldClient();
    renderPage(admin);
    await openInvite();
    fireEvent.change(email(), { target: { value: A } });
    preview();
    await waitFor(() => expect(calls).toHaveLength(1));
    fireEvent.change(email(), { target: { value: B } });
    fireEvent.change(screen.getByLabelText('Ad'), { target: { value: 'Yeni' } });
    preview();
    await waitFor(() => expect(calls).toHaveLength(2));
    await act(async () => calls[1]?.answer.resolve(previewOf(B, DIGEST_B)));
    // The answer of A comes last. It must not replace the preview of B.
    await act(async () => calls[0]?.answer.resolve(previewOf(A, DIGEST_A)));

    const recipient = await screen.findByText(`Davet ${B} adresine gider.`);
    expect(recipient).toBeVisible();
    expect(screen.getByText('Ad soyad: Yeni')).toBeVisible();
    expect(screen.queryByText(`Davet ${A} adresine gider.`)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Onayla ve gönder' }));
    expect(await screen.findByText('Davet gönderildi.')).toBeVisible();
    expect(admin.sendInvite).toHaveBeenCalledTimes(1);
    expect(admin.sendInvite).toHaveBeenCalledWith(
      { email: B, firstName: 'Yeni', lastName: '', nameOrder: 'given_first' },
      DIGEST_B,
      expect.anything(),
    );
  });
});
