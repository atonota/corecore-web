// CC-P361: the company administrator gives, sees and takes back the support report permission.
import { LanguageProvider } from '@/app/locale';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, type ApiClient } from '../../api';
import { ModuleProvider, type ModuleClient } from '../runtime';
import AdministrationPage from './Page';

type Request = Parameters<ApiClient['requestDocument']>[0];
type Reply = Awaited<ReturnType<ApiClient['requestDocument']>>;

const TITLE = 'Destek çalışanına rapor izni';
const REASON = 'Örnek giriş sorununu incele.';

function approval(seconds = 3600, reason = REASON, id = 'SUP-1') {
  const now = Date.now() / 1000;
  return {
    approval_id: id,
    operator: 'destek@example.test',
    reason,
    requested_at: now,
    expires_at: now + seconds,
    approved_by: 'yonetici@example.test',
  };
}
const ok = (message: unknown): Reply => ({
  ok: true,
  status: 200,
  etag: undefined,
  body: { message },
});
const refuse = (kind: ApiError['kind'], status: number): Reply => ({
  ok: false,
  error: new ApiError({ kind, status }),
  body: undefined,
});

/** A server with one list of approvals. `write` answers the next writes. */
function server(first: unknown[] = []) {
  const state = {
    list: first,
    read: undefined as Reply | undefined,
    write: undefined as (() => Reply | Promise<Reply>) | undefined,
    writes: [] as Request[],
    reads: 0,
  };
  const requestDocument = vi.fn(async (request: Request): Promise<Reply> => {
    if (request.path.endsWith('list_operator_audit_report_approvals')) {
      state.reads += 1;
      return state.read ?? ok(state.list);
    }
    state.writes.push(request);
    if (state.write) return state.write();
    const { reason, hours = 1 } = (request.body ?? {}) as { reason?: string; hours?: number };
    state.list = request.path.endsWith('allow_operator_audit_report')
      ? [approval(hours * 3600, reason, `SUP-${state.writes.length + 1}`)]
      : [];
    return ok(state.list);
  });
  return { state, requestDocument };
}

function open(requestDocument: ApiClient['requestDocument'], roles = ['Tenant Admin']) {
  const client: ModuleClient = { records: { requestDocument } };
  render(
    <LanguageProvider initialLanguage="tr">
      <ModuleProvider
        value={{
          tenant: 'example-site',
          user: 'yonetici@example.test',
          mode: 'example',
          client,
          profile: { fullName: 'Örnek Kişi', roles },
        }}
      >
        <AdministrationPage />
      </ModuleProvider>
    </LanguageProvider>,
  );
}

const section = () => screen.findByRole('region', { name: TITLE });
async function openForm(button = 'İzin ver') {
  const opener = await screen.findByRole('button', { name: button });
  await waitFor(() => expect(opener).toBeEnabled());
  fireEvent.click(opener);
  return screen.findByRole('dialog', { name: 'Destek çalışanına rapor izni ver' });
}
/** antd adds "loading" to the button name until its icon motion ends. */
function submit(dialog: HTMLElement) {
  fireEvent.click(within(dialog).getByRole('button', { name: /[İi]zin ver$/ }));
}
/** jsdom runs no CSS motion, so the test ends the closing motion. An open dialog has no such class. */
const dialogGone = () =>
  waitFor(() => {
    const closing = document.querySelector('.ant-modal.ant-zoom-leave-active');
    // The event name that antd listens to depends on the styles jsdom knows.
    for (const name of ['animationend', 'webkitAnimationEnd', 'transitionend'])
      if (closing) fireEvent(closing, new Event(name, { bubbles: true }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
const type = (dialog: HTMLElement, value: string) =>
  fireEvent.change(within(dialog).getByLabelText('Gerekçe'), { target: { value } });

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  },
);

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('support report permission (CC-P361)', () => {
  it('says what the support person sees and that no permission is open', async () => {
    open(server().requestDocument);
    const area = screen.getByRole('region', { name: TITLE });
    expect(within(area).getByText('Kayıtlar yükleniyor.')).toBeVisible();
    expect(area).toHaveTextContent(
      'Destek çalışanı yalnız erişim raporunu okur. Şirket yöneticisi izin vermezse',
    );
    expect(area).toHaveTextContent('Destek çalışanı kişi adlarını ve bağlantı (IP) adreslerini');
    expect(area).toHaveTextContent('Destek çalışanı bu sürede eski kayıtları da okuyabilir.');
    expect(await within(area).findByText(/^Açık izin yok/)).toBeVisible();
    expect(within(area).queryByRole('button', { name: 'İzni geri al' })).toBeNull();
  });

  it('gives a permission, then shows who, why and until when', async () => {
    const { state, requestDocument } = server();
    open(requestDocument);
    const dialog = await openForm();
    expect(within(dialog).getByRole('button', { name: 'İzin ver' })).toBeDisabled();
    type(dialog, `  ${REASON} `);
    submit(dialog);
    const area = await section();
    expect(await within(area).findByText('destek@example.test')).toBeVisible();
    expect(within(area).getByText(REASON)).toBeVisible();
    expect(within(area).getByText('yonetici@example.test')).toBeVisible();
    expect(area.querySelector('time')).toHaveAttribute('datetime');
    expect(within(area).getByText('İzin verdiniz.')).toBeVisible();
    expect(state.writes).toHaveLength(1);
    expect(state.writes[0]).toMatchObject({ method: 'POST', body: { reason: REASON, hours: 1 } });
  });

  it('sends one request when the button is pressed twice', async () => {
    const { state, requestDocument } = server();
    let finish: (reply: Reply) => void = () => undefined;
    state.write = () => new Promise((resolve) => (finish = resolve));
    open(requestDocument);
    const dialog = await openForm();
    type(dialog, REASON);
    const form = dialog.querySelector('form') as HTMLFormElement;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(state.writes).toHaveLength(1);
    await act(async () => finish(ok(approval())));
  });

  it.each([
    ['invalid_request', 400, /^Bir gerekçe yazın/],
    ['forbidden', 403, /^Sunucu izin vermedi.*hizmet sağlayıcınızdan/],
    ['unavailable', 503, /^Yeni izin listede görünmüyor/],
  ] as const)('keeps the reason after %s and can send again', async (kind, status, text) => {
    const { state, requestDocument } = server();
    state.write = () => refuse(kind, status);
    open(requestDocument);
    const dialog = await openForm();
    type(dialog, REASON);
    submit(dialog);
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(text);
    expect(within(dialog).getByLabelText('Gerekçe')).toHaveValue(REASON);
    // The result can be unknown, so the list is read again. A bad input changed nothing.
    await waitFor(() => expect(state.reads).toBe(status === 400 ? 1 : 2));
    state.write = undefined;
    submit(dialog);
    expect(await screen.findByText('destek@example.test')).toBeVisible();
    expect(state.writes).toHaveLength(2);
  });

  it('takes the permission back and keeps the keyboard focus in the section', async () => {
    const { state, requestDocument } = server([approval()]);
    open(requestDocument);
    const button = await screen.findByRole('button', { name: 'İzni geri al' });
    button.focus();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(await screen.findByText(/^İzin kapandı/)).toBeVisible();
    expect(state.writes.map((request) => request.path)).toEqual([
      expect.stringContaining('revoke_operator_audit_report'),
    ]);
    await waitFor(() => expect(button).not.toBeInTheDocument());
    expect(screen.getByRole('heading', { name: TITLE })).toHaveFocus();
  });

  it('says that the permission is still open when the server could not close it', async () => {
    const { state, requestDocument } = server([approval()]);
    state.write = () => refuse('unavailable', 503);
    open(requestDocument);
    fireEvent.click(await screen.findByRole('button', { name: 'İzni geri al' }));
    const area = await section();
    expect(await within(area).findByText(/^İzin hâlâ açık/)).toBeVisible();
    expect(within(area).queryByText(/doğrulayamadık/)).toBeNull();
    expect(within(area).queryByText(/^İzin kapandı/)).toBeNull();
    expect(within(area).getByRole('button', { name: /İzni geri al$/ })).toBeVisible();
    // An old revoke error is not an error of the form.
    const dialog = await openForm('Yeni izin ver');
    expect(within(dialog).queryByRole('alert')).toBeNull();
  });

  it('keeps the form open while the request waits', async () => {
    const { state, requestDocument } = server();
    let finish: (reply: Reply) => void = () => undefined;
    state.write = () => new Promise((resolve) => (finish = resolve));
    open(requestDocument);
    const dialog = await openForm();
    type(dialog, REASON);
    submit(dialog);
    const cancel = within(dialog).getByRole('button', { name: 'Vazgeç' });
    expect(cancel).toBeDisabled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    fireEvent.keyDown(dialog, { key: 'Escape', keyCode: 27 });
    await act(async () => new Promise((resolve) => setTimeout(resolve, 400)));
    expect(screen.getByRole('dialog')).toBe(dialog);
    await act(async () => finish(refuse('invalid_request', 400)));
    await waitFor(() => expect(cancel).toBeEnabled());
  });

  it('forgets the old error when the form opens again', async () => {
    const { state, requestDocument } = server();
    state.write = () => refuse('invalid_request', 400);
    open(requestDocument);
    const dialog = await openForm();
    type(dialog, REASON);
    submit(dialog);
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Vazgeç' }));
    await dialogGone();
    const again = await openForm();
    expect(within(again).queryByRole('alert')).toBeNull();
    expect(within(again).getByLabelText('Gerekçe')).toHaveValue(REASON);
  });

  it('says that the result is unknown until the list can be read', async () => {
    const { state, requestDocument } = server();
    open(requestDocument);
    const dialog = await openForm();
    type(dialog, REASON);
    state.write = () => {
      state.list = [approval()];
      return refuse('unavailable', 503);
    };
    state.read = refuse('unavailable', 503);
    submit(dialog);
    expect(await within(dialog).findByText(/^İznin açıldığını doğrulayamadık/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Vazgeç' }));
    await dialogGone();
    const area = await section();
    expect(within(area).getByText(/^İznin açıldığını doğrulayamadık/)).not.toHaveTextContent(
      /pencere/i,
    );
    state.read = undefined;
    fireEvent.click(within(area).getByRole('button', { name: 'Yeniden dene' }));
    // The list has the new permission, so the result is known.
    expect(await within(area).findByText('İzin verdiniz.')).toBeVisible();
    expect(within(area).queryByText(/doğrulayamadık/)).toBeNull();
  });

  it('closes the form when the list shows that the permission did open', async () => {
    const { state, requestDocument } = server();
    open(requestDocument);
    const dialog = await openForm();
    type(dialog, REASON);
    state.write = () => {
      state.list = [approval()];
      return refuse('timeout', 0);
    };
    submit(dialog);
    expect(await screen.findByText('İzin verdiniz.')).toBeVisible();
    await dialogGone();
  });

  it('replaces the open permission and says so before', async () => {
    const { state, requestDocument } = server([approval(3600, 'Eski gerekçe')]);
    open(requestDocument);
    const dialog = await openForm('Yeni izin ver');
    expect(dialog).toHaveTextContent('Yeni izin, açık olan iznin yerine geçer.');
    type(dialog, REASON);
    fireEvent.mouseDown(within(dialog).getByLabelText('İzin süresi'));
    fireEvent.click(await screen.findByTitle('12 saat'));
    submit(dialog);
    expect(await screen.findByText('İzin verdiniz.')).toBeVisible();
    expect(await screen.findByText(REASON, { selector: 'dd' })).toBeVisible();
    expect(screen.queryByText('Eski gerekçe')).toBeNull();
    expect(state.writes[0]).toMatchObject({ body: { hours: 12 } });
  });

  it('offers to take the permission back when the list cannot be read', async () => {
    const { state, requestDocument } = server([approval()]);
    state.read = refuse('unavailable', 503);
    open(requestDocument);
    const button = await screen.findByRole('button', { name: 'İzni geri al' });
    const dialog = await openForm();
    expect(dialog).toHaveTextContent('Açık bir izin varsa yeni izin onun yerine geçer.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Vazgeç' }));
    fireEvent.click(button);
    expect(await screen.findByText(/^İzin kapandı/)).toBeVisible();
    expect(state.writes).toHaveLength(1);
  });

  it('explains it when the right is lost after the first read', async () => {
    const { state, requestDocument } = server([approval()]);
    open(requestDocument);
    const button = await screen.findByRole('button', { name: 'İzni geri al' });
    state.write = () => refuse('forbidden', 403);
    state.read = refuse('forbidden', 403);
    button.focus();
    fireEvent.click(button);
    const area = await section();
    expect(await within(area).findByText(/^Artık yetkiniz yok/)).toBeVisible();
    expect(within(area).queryByRole('button')).toBeNull();
    expect(within(area).getByRole('heading', { name: TITLE })).toHaveFocus();
  });

  it('does not say that the time is over before the list confirms it', async () => {
    const { state, requestDocument } = server([approval(0.3)]);
    open(requestDocument);
    const button = await screen.findByRole('button', { name: 'İzni geri al' });
    button.focus();
    state.list = [];
    state.read = refuse('unavailable', 503);
    const area = await section();
    expect(await within(area).findByRole('alert')).toBeVisible();
    expect(within(area).queryByText(/süresi doldu/)).toBeNull();
    let answer: (reply: Reply) => void = () => undefined;
    requestDocument.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    fireEvent.click(within(area).getByRole('button', { name: 'Yeniden dene' }));
    expect(await within(area).findByText('Kayıtlar yükleniyor.')).toBeVisible();
    expect(within(area).queryByText(/süresi doldu/)).toBeNull();
    await act(async () => answer(ok([])));
    expect(await within(area).findByText(/^İznin süresi doldu/)).toBeVisible();
  });

  it('moves the focus to the title when the time ends on the revoke button', async () => {
    const { state, requestDocument } = server([approval(0.3)]);
    open(requestDocument);
    (await screen.findByRole('button', { name: 'İzni geri al' })).focus();
    state.list = [];
    expect(await screen.findByText(/^İznin süresi doldu/)).toBeVisible();
    expect(screen.getByRole('heading', { name: TITLE })).toHaveFocus();
  });

  it('reads the list again at the end time and says that the time is over', async () => {
    const { state, requestDocument } = server([approval(0.3)]);
    open(requestDocument);
    expect(await screen.findByText('destek@example.test')).toBeVisible();
    state.list = [];
    expect(await screen.findByText(/^İznin süresi doldu/)).toBeVisible();
    expect(screen.queryByText('destek@example.test')).toBeNull();
    expect(state.reads).toBe(2);
  });

  it('shows a read error with a retry button', async () => {
    const { state, requestDocument } = server();
    state.read = refuse('unavailable', 503);
    open(requestDocument);
    const area = await section();
    expect(await within(area).findByRole('alert')).toBeVisible();
    state.read = undefined;
    fireEvent.click(within(area).getByRole('button', { name: 'Yeniden dene' }));
    expect(await within(area).findByText(/^Açık izin yok/)).toBeVisible();
  });

  it('hides the section when the server answers 403', async () => {
    const { state, requestDocument } = server();
    state.read = refuse('forbidden', 403);
    open(requestDocument);
    await waitFor(() => expect(screen.queryByRole('region', { name: TITLE })).toBeNull());
    expect(state.reads).toBe(1);
  });

  it('sends no request and shows nothing to a person without the role', async () => {
    const { requestDocument } = server();
    open(requestDocument, ['Employee']);
    expect(await screen.findByRole('heading', { name: 'Değişiklik kaydı' })).toBeVisible();
    expect(screen.queryByRole('region', { name: TITLE })).toBeNull();
    expect(requestDocument).not.toHaveBeenCalled();
  });

  /** Fake time for the waits of 30 seconds. `step` also lets the pending answers arrive. */
  const step = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));
  const fakeTime = () => vi.useFakeTimers({ shouldAdvanceTime: true });

  it('forgets "still open" when the time of the permission ends', async () => {
    const { state, requestDocument } = server([approval(1.5)]);
    state.write = () => refuse('unavailable', 503);
    open(requestDocument);
    fireEvent.click(await screen.findByRole('button', { name: 'İzni geri al' }));
    expect(await screen.findByText(/^İzin hâlâ açık.*“İzni geri al” düğmesine/)).toBeVisible();
    state.list = [];
    state.read = refuse('unavailable', 503);
    const retry = await screen.findByRole('button', { name: 'Yeniden dene' }, { timeout: 4000 });
    // Without a list nobody knows that it is open.
    expect(screen.queryByText(/^İzin hâlâ açık/)).toBeNull();
    state.read = undefined;
    fireEvent.click(retry);
    expect(await screen.findByText(/^İznin süresi doldu/)).toBeVisible();
    expect(screen.queryByText(/^İzin hâlâ açık/)).toBeNull();
  });

  it.each(['timeout', 'network'] as const)(
    'reads the list a second time before it gives up after %s',
    async (kind) => {
      fakeTime();
      const { state, requestDocument } = server();
      state.write = () => refuse(kind, 0);
      open(requestDocument);
      const dialog = await openForm();
      type(dialog, REASON);
      submit(dialog);
      expect(await within(dialog).findByText(/^İzin birazdan açılabilir/)).toBeInTheDocument();
      expect(state.reads).toBe(2);
      fireEvent.click(within(dialog).getByRole('button', { name: 'Vazgeç' }));
      await dialogGone();
      expect(within(await section()).getByText(/^İzin birazdan açılabilir/)).toBeVisible();
      // The open form shows it too.
      expect(within(await openForm()).getByRole('alert')).toHaveTextContent(/birazdan/);
      if (kind === 'timeout') state.list = [approval()];
      await step(30_000);
      expect(state.reads).toBe(3);
      expect(screen.queryByText(/birazdan/)).toBeNull();
      expect(
        await screen.findByText(kind === 'timeout' ? 'İzin verdiniz.' : /^Yeni izin listede görün/),
      ).toBeInTheDocument();
      await step(60_000);
      expect(state.reads).toBe(3);
    },
  );

  it('does not call a late revoke a failure after one read', async () => {
    fakeTime();
    const { state, requestDocument } = server([approval()]);
    state.write = () => refuse('timeout', 0);
    open(requestDocument);
    fireEvent.click(await screen.findByRole('button', { name: 'İzni geri al' }));
    expect(await screen.findByText(/^İzin birazdan kapanabilir/)).toBeVisible();
    state.list = [];
    await step(30_000);
    expect(await screen.findByText(/^İzin kapandı/)).toBeVisible();
  });

  it('reads the list again from the form when the result is unknown', async () => {
    const { state, requestDocument } = server();
    open(requestDocument);
    const dialog = await openForm();
    type(dialog, REASON);
    state.write = () => refuse('unavailable', 503);
    state.read = refuse('unavailable', 503);
    submit(dialog);
    expect(await within(dialog).findByText(/^İznin açıldığını doğrulayamadık/)).toBeInTheDocument();
    const again = within(dialog).getByRole('button', { name: /Listeyi yeniden oku$/ });
    await waitFor(() => expect(again).not.toHaveClass('ant-btn-loading'));
    let answer: (reply: Reply) => void = () => undefined;
    requestDocument.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    again.focus();
    fireEvent.click(again);
    expect(await within(dialog).findByText('Listeyi okuyoruz.')).toBeInTheDocument();
    expect(within(dialog).queryByText(/doğrulayamadık/)).toBeNull();
    expect(again).toHaveFocus();
    await act(async () => answer(ok([])));
    expect(await within(dialog).findByText(/^Yeni izin listede görünmüyor/)).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Gerekçe')).toHaveFocus();
  });

  it('starts again with one hour after a permission', async () => {
    const { requestDocument } = server();
    open(requestDocument);
    const dialog = await openForm();
    type(dialog, REASON);
    fireEvent.mouseDown(within(dialog).getByLabelText('İzin süresi'));
    fireEvent.click(await screen.findByTitle('12 saat'));
    submit(dialog);
    expect(await screen.findByText('İzin verdiniz.')).toBeVisible();
    await dialogGone();
    const again = await openForm('Yeni izin ver');
    expect(again.querySelector('.ant-select-selection-item')).toHaveTextContent('1 saat');
  });

  it.each([
    ['another time span', () => approval(7200, REASON, 'SUP-2'), false],
    ['another reason', () => approval(3600, 'Başka gerekçe', 'SUP-2'), false],
    ['other spaces', () => approval(3600, 'Örnek giriş\r\nsorununu  incele.', 'SUP-2'), true],
    [
      'a wrong clock on this device',
      () => {
        const row = approval(3600, REASON, 'SUP-2');
        return { ...row, requested_at: row.requested_at - 9e3, expires_at: row.expires_at - 9e3 };
      },
      true,
    ],
  ])('compares the new permission with the request: %s', async (_, row, found) => {
    const { state, requestDocument } = server([approval(3600, REASON)]);
    open(requestDocument);
    const dialog = await openForm('Yeni izin ver');
    type(dialog, 'Örnek giriş\nsorununu incele.');
    state.write = () => {
      state.list = [row()];
      return refuse('unavailable', 503);
    };
    submit(dialog);
    expect(
      await screen.findByText(found ? 'İzin verdiniz.' : /^Yeni izin listede görünmüyor/),
    ).toBeInTheDocument();
  });

  it('does not take an old permission for the new one when the first list was unreadable', async () => {
    const { state, requestDocument } = server();
    state.read = refuse('unavailable', 503);
    open(requestDocument);
    const dialog = await openForm();
    type(dialog, REASON);
    state.write = () => {
      const old = approval();
      state.read = undefined;
      state.list = [
        { ...old, requested_at: old.requested_at - 1800, expires_at: old.expires_at - 1800 },
      ];
      return refuse('unavailable', 503);
    };
    submit(dialog);
    expect(await within(dialog).findByText(/^Yeni izin listede görünmüyor/)).toBeInTheDocument();
  });

  it('keeps the button off until the first list arrives', async () => {
    const { requestDocument } = server();
    let answer: (reply: Reply) => void = () => undefined;
    requestDocument.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    open(requestDocument);
    const button = await screen.findByRole('button', { name: 'İzin ver' });
    expect(button).toBeDisabled();
    await act(async () => answer(ok([])));
    expect(button).toBeEnabled();
  });

  it('says that it waits, and opens the buttons when no answer comes', async () => {
    fakeTime();
    const { state, requestDocument } = server();
    // The request layer has its own time limit, but WebKit can lose it.
    state.write = () => new Promise(() => undefined);
    open(requestDocument);
    const dialog = await openForm();
    expect(within(dialog).queryByText(/^Yanıt bekliyoruz/)).toBeNull();
    type(dialog, REASON);
    submit(dialog);
    expect(await within(dialog).findByText(/^Yanıt bekliyoruz/)).toBeInTheDocument();
    await step(40_000);
    expect(within(dialog).queryByText(/^Yanıt bekliyoruz/)).toBeNull();
    expect(within(dialog).getByText(/^İzin birazdan açılabilir/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Vazgeç' })).toBeEnabled();
    submit(dialog);
    await waitFor(() => expect(state.writes).toHaveLength(2));
  });

  it('reads the list again when the person comes back to the tab', async () => {
    const { state, requestDocument } = server([approval()]);
    open(requestDocument);
    expect(await screen.findByText('destek@example.test')).toBeVisible();
    let answer: (reply: Reply) => void = () => undefined;
    requestDocument.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    fireEvent(document, new Event('visibilitychange'));
    await waitFor(() => expect(requestDocument).toHaveBeenCalledTimes(2));
    expect(screen.getByText('destek@example.test')).toBeVisible();
    await act(async () => answer(ok([])));
    expect(await screen.findByText(/^Açık izin yok/)).toBeVisible();
    expect(state.writes).toHaveLength(0);
  });

  it('takes several permissions back with one press', async () => {
    const { state, requestDocument } = server([
      approval(),
      approval(7200, 'İkinci gerekçe', 'SUP-2'),
    ]);
    open(requestDocument);
    const area = await section();
    expect(await within(area).findAllByRole('listitem')).toHaveLength(2);
    fireEvent.click(within(area).getByRole('button', { name: 'Bütün izinleri geri al' }));
    expect(await within(area).findByText(/^İzin kapandı/)).toBeVisible();
    expect(state.writes).toHaveLength(1);
  });

  it('shows the state and the buttons before the explanation', async () => {
    open(server().requestDocument);
    const area = await section();
    const button = await within(area).findByRole('button', { name: 'İzin ver' });
    const about = within(area).getByText(/^Destek çalışanı yalnız erişim raporunu okur/);
    expect(button.compareDocumentPosition(about)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('closes the form and moves the focus when the right is lost', async () => {
    const { state, requestDocument } = server();
    open(requestDocument);
    const dialog = await openForm();
    type(dialog, REASON);
    state.write = () => refuse('forbidden', 403);
    state.read = refuse('forbidden', 403);
    submit(dialog);
    expect(
      await screen.findByText(/^Artık yetkiniz yok.*başka bir şirket yöneticisi/),
    ).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(screen.getByRole('heading', { name: TITLE })).toHaveFocus());
  });
});
