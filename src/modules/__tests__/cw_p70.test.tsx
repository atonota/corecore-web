// CW-P70: the role matrix keeps the draft on a role switch and binds a save to the role it started on.
import { LanguageProvider } from '@/app/locale';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api';
import { RoleMatrix } from '../administration/RoleMatrix';
import { ModuleProvider, type AdminClient } from '../runtime';

const ROLE_A = 'Örnek Satış Rolü';
const ROLE_B = 'Örnek Destek Rolü';
const DELETE_BOX = 'Custom Field, düzey 0, Silme';
const WRITE_BOX = 'Workspace, düzey 0, Düzenleme';

function fakeAdmin(overrides: Partial<AdminClient> = {}): AdminClient {
  return {
    listRoles: vi.fn().mockResolvedValue({
      data: [
        { name: ROLE_A, desk_access: 0, disabled: 0 },
        { name: ROLE_B, desk_access: 0, disabled: 0 },
      ],
    }),
    listRolePermissions: vi.fn(async (doctype: string) => ({
      doctype,
      stored: true,
      rows: [
        { role: ROLE_A, permlevel: 0, if_owner: 0, read: 1 },
        { role: ROLE_B, permlevel: 0, if_owner: 0, read: 1 },
      ],
    })),
    setRolePermission: vi.fn().mockResolvedValue({}),
    listPermissionLogs: vi.fn(),
    listUserPermissions: vi.fn(),
    createUserPermission: vi.fn(),
    deleteUserPermission: vi.fn(),
    ...overrides,
  } as unknown as AdminClient;
}

function renderMatrix(admin: AdminClient) {
  return render(
    <LanguageProvider initialLanguage="tr">
      <ModuleProvider value={{ tenant: 'example-site', user: 'yonetici', mode: 'example' }}>
        <RoleMatrix admin={admin} />
      </ModuleProvider>
    </LanguageProvider>,
  );
}

async function pickRole(role: string) {
  fireEvent.mouseDown(await screen.findByLabelText('Rol'));
  const options = await screen.findAllByTitle(role);
  fireEvent.click(options[options.length - 1] as HTMLElement);
}

async function openMatrix(role: string) {
  await pickRole(role);
  return screen.findByRole('region', { name: `Rol matrisi: ${role}` });
}

/** antd removes a closed dialog after its closing motion. */
async function dialogGone() {
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), { timeout: 5000 });
}

async function startSave() {
  fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Değişiklikleri kaydet' }));
}

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe = vi.fn();
    disconnect = vi.fn();
  },
);

afterEach(cleanup);

describe('CW-P70 role switch keeps the draft and the save stays on its role', () => {
  it('CW-P70-A: cancelling a switch keeps role A and its draft; confirming opens B clean', async () => {
    renderMatrix(fakeAdmin());
    const matrixA = await openMatrix(ROLE_A);
    fireEvent.click(within(matrixA).getByRole('checkbox', { name: DELETE_BOX }));
    expect(screen.getByText('1 değişiklik var')).toBeVisible();

    await pickRole(ROLE_B);
    const ask = await screen.findByRole('dialog', {
      name: `${ROLE_A} rolündeki kaydedilmemiş değişiklikler silinsin mi?`,
    });
    fireEvent.click(within(ask).getByRole('button', { name: `${ROLE_A} rolünde kal` }));
    await dialogGone();
    const kept = screen.getByRole('region', { name: `Rol matrisi: ${ROLE_A}` });
    expect(within(kept).getByRole('checkbox', { name: DELETE_BOX })).toBeChecked();
    expect(screen.getByText('1 değişiklik var')).toBeVisible();

    await pickRole(ROLE_B);
    const again = await screen.findByRole('dialog', {
      name: `${ROLE_A} rolündeki kaydedilmemiş değişiklikler silinsin mi?`,
    });
    fireEvent.click(
      within(again).getByRole('button', { name: `Değişiklikleri sil ve ${ROLE_B} rolünü aç` }),
    );
    const matrixB = await screen.findByRole('region', { name: `Rol matrisi: ${ROLE_B}` });
    expect(within(matrixB).getByRole('checkbox', { name: DELETE_BOX })).not.toBeChecked();
    expect(screen.queryByText(/değişiklik var/)).toBeNull();
  });

  it('CW-P70-A: discarding the draft and leaving the review are named apart', async () => {
    renderMatrix(fakeAdmin());
    const matrix = await openMatrix(ROLE_A);
    fireEvent.click(within(matrix).getByRole('checkbox', { name: DELETE_BOX }));
    expect(screen.queryByRole('button', { name: 'Vazgeç' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
    const review = await screen.findByRole('dialog');
    fireEvent.click(within(review).getByRole('button', { name: 'Düzenlemeye devam et' }));
    await dialogGone();
    expect(screen.getByText('1 değişiklik var')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: `${ROLE_A} değişikliklerini sil` }));
    expect(screen.queryByText(/değişiklik var/)).toBeNull();
  });

  it('CW-P70-B: a slow save cannot be closed or moved to role B', async () => {
    let finish: (value: unknown) => void = () => undefined;
    const admin = fakeAdmin({
      setRolePermission: vi.fn(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      ),
    });
    renderMatrix(admin);
    const matrix = await openMatrix(ROLE_A);
    fireEvent.click(within(matrix).getByRole('checkbox', { name: DELETE_BOX }));
    await startSave();
    const review = screen.getByRole('dialog');
    expect(
      await screen.findByText(
        `${ROLE_A} rolünün değişiklikleri kaydediliyor. Kayıt bitince başka rol seçebilirsiniz.`,
      ),
    ).toBeInTheDocument();

    // Closing the review is refused while the request waits.
    fireEvent.click(within(review).getByRole('button', { name: 'Düzenlemeye devam et' }));
    fireEvent.keyDown(review, { key: 'Escape' });
    expect(screen.getByRole('dialog')).toBe(review);
    // The role cannot change while the request waits.
    const select = screen.getByLabelText('Rol').closest('.ant-select');
    expect(select).toHaveClass('ant-select-disabled');
    fireEvent.mouseDown(screen.getByLabelText('Rol'));
    expect(screen.getByLabelText('Rol')).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('region', { name: `Rol matrisi: ${ROLE_A}` })).toBeVisible();

    await act(async () => finish({}));
    expect(await screen.findByText(`${ROLE_A} rolündeki değişiklikler kaydedildi.`)).toBeVisible();
    expect(admin.setRolePermission).toHaveBeenCalledTimes(1);
    expect(admin.setRolePermission).toHaveBeenCalledWith(
      { role: ROLE_A, doctype: 'Custom Field', permlevel: 0, permissions: { delete: true } },
      {},
    );

    // The result of A is not shown on B.
    await openMatrix(ROLE_B);
    expect(screen.queryByText(new RegExp(`${ROLE_A} rolündeki`))).toBeNull();
    expect(screen.queryByText('Değişiklikler kaydedildi.')).toBeNull();
  });

  it('CW-P70-C: only the failed row is sent again, and only for role A', async () => {
    const setRolePermission = vi.fn(async (body: { doctype: string }) => {
      if (body.doctype === 'Workspace' && setRolePermission.mock.calls.length <= 2)
        throw new ApiError({ kind: 'unavailable', status: 503 });
      return {};
    });
    const admin = fakeAdmin({ setRolePermission } as unknown as Partial<AdminClient>);
    renderMatrix(admin);
    const matrix = await openMatrix(ROLE_A);
    fireEvent.click(within(matrix).getByRole('checkbox', { name: DELETE_BOX }));
    fireEvent.click(within(matrix).getByRole('checkbox', { name: WRITE_BOX }));
    await startSave();

    const failed = await screen.findByRole('alert');
    expect(failed).toHaveTextContent(`${ROLE_A} rolündeki bazı değişiklikler kaydedilmedi.`);
    expect(failed).toHaveTextContent('Bu satır kaydedilmedi: Workspace, düzey 0.');
    expect(screen.getByText('1 değişiklik var')).toBeVisible();
    expect(setRolePermission).toHaveBeenCalledTimes(2);

    await dialogGone();
    await startSave();
    expect(await screen.findByText(`${ROLE_A} rolündeki değişiklikler kaydedildi.`)).toBeVisible();
    expect(setRolePermission).toHaveBeenCalledTimes(3);
    expect(setRolePermission).toHaveBeenLastCalledWith(
      { role: ROLE_A, doctype: 'Workspace', permlevel: 0, permissions: { write: true } },
      {},
    );
  });
});
