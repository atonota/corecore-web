import { LanguageProvider } from '@/app/locale';
// AJA-3608: a 403 for a single record type does not fail the whole role matrix.
// AJA-3762: a 404 for a type missing on the server does not fail the whole matrix either.
// AJA-3947: a note appears when a starting type hidden by a 404 is added by hand.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api';
import { moduleRegistrations } from '../registry';
import { ModuleProvider, type AdminClient } from '../runtime';
import { RoleMatrix } from './RoleMatrix';

const ROLE = 'Örnek Satış Rolü';
const CLOSED = 'Reseller Customer Link';
const NO_ACCESS = 'Bu bölümü görme yetkiniz yok.';

function forbidden() {
  return new ApiError({ kind: 'forbidden', status: 403, code: 'PermissionError' });
}

function missing() {
  return new ApiError({ kind: 'not_found', status: 404, code: 'DoesNotExistError' });
}

function fakeAdmin(
  closed: Set<string>,
  overrides: Partial<AdminClient> = {},
  absent = new Set<string>(),
): AdminClient {
  return {
    listRoles: vi.fn().mockResolvedValue({ data: [{ name: ROLE, desk_access: 0, disabled: 0 }] }),
    listRolePermissions: vi.fn(async (doctype: string) => {
      if (closed.has(doctype)) throw forbidden();
      if (absent.has(doctype)) throw missing();
      return {
        doctype,
        stored: true,
        rows: [{ role: ROLE, permlevel: 0, if_owner: 0, read: 1 }],
      };
    }),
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

async function chooseRole() {
  const select = await screen.findByLabelText('Rol');
  fireEvent.mouseDown(select);
  fireEvent.click(await screen.findByTitle(ROLE));
}

// jsdom has no ResizeObserver. The matrix measures only for the scroll note.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe = vi.fn();
    disconnect = vi.fn();
  },
);

afterEach(cleanup);

describe('role matrix and closed record types (AJA-3608)', () => {
  it('the starting list asks for the reseller link type', () => {
    // This test pins the bug's condition. If the list changes, the tests below stay valid.
    expect(moduleRegistrations.flatMap((entry) => entry.requires ?? [])).toContain(CLOSED);
  });

  it('a 403 on one type hides only that type', async () => {
    renderMatrix(fakeAdmin(new Set([CLOSED])));
    await chooseRole();
    const matrix = await screen.findByRole('region', { name: `Rol matrisi: ${ROLE}` });
    expect(within(matrix).getByRole('rowheader', { name: 'Leave Application' })).toBeVisible();
    expect(within(matrix).queryByRole('rowheader', { name: CLOSED })).toBeNull();
    expect(screen.queryByText('Bu işlem için yetkiniz yok.')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('saves a change after a closed type was hidden', async () => {
    const admin = fakeAdmin(new Set([CLOSED]));
    renderMatrix(admin);
    await chooseRole();
    const matrix = await screen.findByRole('region', { name: `Rol matrisi: ${ROLE}` });
    fireEvent.click(
      within(matrix).getByRole('checkbox', { name: 'Leave Application, düzey 0, Silme' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Değişiklikleri kaydet' }));
    expect(await screen.findByText('Değişiklikler kaydedildi.')).toBeVisible();
    expect(admin.setRolePermission).toHaveBeenCalledWith(
      { role: ROLE, doctype: 'Leave Application', permlevel: 0, permissions: { delete: true } },
      {},
    );
  });

  it('tells the admin when a type they added is closed', async () => {
    renderMatrix(fakeAdmin(new Set([CLOSED, 'Kapalı Tür'])));
    await chooseRole();
    await screen.findByRole('region', { name: `Rol matrisi: ${ROLE}` });
    fireEvent.change(screen.getByLabelText('Kayıt türü ekle'), { target: { value: 'Kapalı Tür' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ekle' }));
    expect(
      await screen.findByText('Bu kayıt türünün izinlerini yönetemezsiniz: Kapalı Tür.'),
    ).toBeVisible();
    // No warning for a closed type from the starting list.
    expect(screen.queryByText(new RegExp(CLOSED))).toBeNull();
  });

  it('still fails the matrix on an error that is not 403', async () => {
    const admin = fakeAdmin(new Set(), {
      listRolePermissions: vi.fn(async (doctype: string) => {
        if (doctype === CLOSED) throw new ApiError({ kind: 'unavailable', status: 503 });
        return { doctype, stored: true, rows: [] };
      }),
    });
    renderMatrix(admin);
    await chooseRole();
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: `Rol matrisi: ${ROLE}` })).toBeNull(),
    );
    expect(await screen.findByRole('button', { name: 'Yeniden dene' })).toBeVisible();
  });

  it('a 404 on one starting type hides only that type (AJA-3762)', async () => {
    renderMatrix(fakeAdmin(new Set(), {}, new Set([CLOSED])));
    await chooseRole();
    const matrix = await screen.findByRole('region', { name: `Rol matrisi: ${ROLE}` });
    expect(within(matrix).getByRole('rowheader', { name: 'Leave Application' })).toBeVisible();
    expect(within(matrix).queryByRole('rowheader', { name: CLOSED })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    // No note for a missing type from the starting list.
    expect(screen.queryByText(new RegExp(CLOSED))).toBeNull();
  });

  it('tells the admin when a type they added does not exist (AJA-3762)', async () => {
    renderMatrix(fakeAdmin(new Set([CLOSED]), {}, new Set(['Olmayan Tür'])));
    await chooseRole();
    await screen.findByRole('region', { name: `Rol matrisi: ${ROLE}` });
    fireEvent.change(screen.getByLabelText('Kayıt türü ekle'), {
      target: { value: 'Olmayan Tür' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ekle' }));
    expect(await screen.findByText('Bu kayıt türü bulunamadı: Olmayan Tür.')).toBeVisible();
    const matrix = screen.getByRole('region', { name: `Rol matrisi: ${ROLE}` });
    expect(within(matrix).getByRole('rowheader', { name: 'Leave Application' })).toBeVisible();
    expect(within(matrix).queryByRole('rowheader', { name: 'Olmayan Tür' })).toBeNull();
  });

  it('tells the admin when they add a hidden starting type that does not exist (AJA-3947)', async () => {
    // A starting-list type hidden by a 404. A note appears when the admin types the same name.
    renderMatrix(fakeAdmin(new Set(), {}, new Set([CLOSED])));
    await chooseRole();
    const matrix = await screen.findByRole('region', { name: `Rol matrisi: ${ROLE}` });
    expect(screen.queryByText(new RegExp(CLOSED))).toBeNull();
    const input = screen.getByLabelText<HTMLInputElement>('Kayıt türü ekle');
    fireEvent.change(input, { target: { value: ` ${CLOSED} ` } });
    fireEvent.click(screen.getByRole('button', { name: 'Ekle' }));
    expect(await screen.findByText(`Bu kayıt türü bulunamadı: ${CLOSED}.`)).toBeVisible();
    expect(input.value).toBe('');
    expect(within(matrix).getByRole('rowheader', { name: 'Leave Application' })).toBeVisible();
    expect(within(matrix).queryByRole('rowheader', { name: CLOSED })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    // When the same name is added a second time, the note is written once.
    fireEvent.change(input, { target: { value: CLOSED } });
    fireEvent.click(screen.getByRole('button', { name: 'Ekle' }));
    expect(screen.getAllByText(`Bu kayıt türü bulunamadı: ${CLOSED}.`)).toHaveLength(1);
  });

  it('adding a starting type that exists shows no note (AJA-3947)', async () => {
    renderMatrix(fakeAdmin(new Set(), {}, new Set([CLOSED])));
    await chooseRole();
    const matrix = await screen.findByRole('region', { name: `Rol matrisi: ${ROLE}` });
    fireEvent.change(screen.getByLabelText('Kayıt türü ekle'), {
      target: { value: 'Leave Application' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ekle' }));
    await waitFor(() =>
      expect(screen.getByLabelText<HTMLInputElement>('Kayıt türü ekle').value).toBe(''),
    );
    expect(screen.queryByRole('status')).toBeNull();
    expect(within(matrix).getAllByRole('rowheader', { name: 'Leave Application' })).toHaveLength(1);
  });

  it('adding a hidden starting type that is closed still shows no note (AJA-3947)', async () => {
    // The 403 behaviour does not change: no note for a closed type from the starting list.
    renderMatrix(fakeAdmin(new Set([CLOSED])));
    await chooseRole();
    await screen.findByRole('region', { name: `Rol matrisi: ${ROLE}` });
    fireEvent.change(screen.getByLabelText('Kayıt türü ekle'), { target: { value: CLOSED } });
    fireEvent.click(screen.getByRole('button', { name: 'Ekle' }));
    await waitFor(() =>
      expect(screen.getByLabelText<HTMLInputElement>('Kayıt türü ekle').value).toBe(''),
    );
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByText(new RegExp(CLOSED))).toBeNull();
  });

  it('still fails the matrix on a 500 next to a 404 (AJA-3762)', async () => {
    const admin = fakeAdmin(new Set(), {
      listRolePermissions: vi.fn(async (doctype: string) => {
        if (doctype === CLOSED) throw missing();
        throw new ApiError({ kind: 'unknown', status: 500 });
      }),
    });
    renderMatrix(admin);
    await chooseRole();
    expect(await screen.findByRole('button', { name: 'Yeniden dene' })).toBeVisible();
    expect(screen.queryByRole('region', { name: `Rol matrisi: ${ROLE}` })).toBeNull();
  });

  it('opens an empty matrix when every starting type is missing (AJA-3762)', async () => {
    // ProPR finding: when every type returns 404, the add-record-type form must not disappear.
    const admin = fakeAdmin(new Set(), {
      listRolePermissions: vi.fn(async (doctype: string) => {
        if (doctype !== 'Var Olan Tür') throw missing();
        return { doctype, stored: true, rows: [{ role: ROLE, permlevel: 0, read: 1 }] };
      }),
    });
    renderMatrix(admin);
    await chooseRole();
    const matrix = await screen.findByRole('region', { name: `Rol matrisi: ${ROLE}` });
    expect(within(matrix).queryAllByRole('rowheader')).toHaveLength(0);
    expect(screen.getByText('Gösterilecek kayıt türü yok.')).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Yeniden dene' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Kayıt türü ekle'), {
      target: { value: 'Var Olan Tür' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ekle' }));
    expect(await screen.findByRole('rowheader', { name: 'Var Olan Tür' })).toBeVisible();
    expect(screen.queryByText('Gösterilecek kayıt türü yok.')).toBeNull();
  });

  it('still fails the matrix when every starting type is closed', async () => {
    const admin = fakeAdmin(new Set(), {
      listRolePermissions: vi.fn(async () => {
        throw forbidden();
      }),
    });
    renderMatrix(admin);
    await chooseRole();
    expect(await screen.findByText(NO_ACCESS)).toBeVisible();
    expect(screen.queryByRole('region', { name: `Rol matrisi: ${ROLE}` })).toBeNull();
  });

  it('still fails the matrix when the types are only closed or missing (AJA-3762)', async () => {
    // If every existing type is closed, the 403 behaviour applies.
    const admin = fakeAdmin(new Set(), {
      listRolePermissions: vi.fn(async (doctype: string) => {
        if (doctype === CLOSED) throw missing();
        throw forbidden();
      }),
    });
    renderMatrix(admin);
    await chooseRole();
    expect(await screen.findByText(NO_ACCESS)).toBeVisible();
    expect(screen.queryByRole('region', { name: `Rol matrisi: ${ROLE}` })).toBeNull();
  });
});
