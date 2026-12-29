// CW-P66: the permission forms offer a search for technical names and a summary before saving.
// The page is rendered where the product calls it: the "User permissions and rules" section.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LanguageProvider } from '@/app/locale';
import { DisplayNamesContext } from '@/shell/display-names';
import { displayNamesFrom } from '@/shell/nav';
import { ApiError } from '../../api';
import PermissionsAndRules from '../administration/PermissionsAndRules';
import { ModuleProvider, type AdminClient } from '../runtime';

const BRANCH = 'Örnek Şube';
const ROLE = 'Örnek Satış Rolü';

/** Synthetic rows. Two users and two branches share a title; only the technical name differs. */
const ROWS: Record<string, { value: string; label?: string; description?: string }[]> = {
  User: [
    { value: 'ornek.kisi@example.test', label: 'Örnek Kişi' },
    { value: 'ornek.kisi.2@example.test', label: 'Örnek Kişi' },
  ],
  DocType: [{ value: BRANCH }, { value: 'Customer' }, { value: 'Custom Field' }],
  [BRANCH]: [
    { value: 'SUBE-0001', label: BRANCH, description: 'İstanbul' },
    { value: 'SUBE-0002', label: BRANCH, description: 'Ankara' },
  ],
  'Custom Field': [{ value: 'CF-0001', label: 'Örnek alan' }],
};

function forbidden() {
  return new ApiError({ kind: 'forbidden', status: 403, code: 'PermissionError' });
}

function fakeAdmin(): AdminClient {
  return {
    listRoles: vi.fn().mockResolvedValue({ data: [{ name: ROLE, desk_access: 0, disabled: 0 }] }),
    listRolePermissions: vi.fn(),
    setRolePermission: vi.fn(),
    listPermissionLogs: vi.fn(),
    listUserPermissions: vi.fn().mockResolvedValue({ data: [] }),
    createUserPermission: vi.fn().mockResolvedValue({ name: 'UP-00001' }),
    deleteUserPermission: vi.fn(),
    listAccessRules: vi.fn().mockResolvedValue({ data: [] }),
    createAccessRule: vi.fn().mockResolvedValue({ name: 'AR-00001' }),
    // The server refuses the search on a type the account cannot read ("Customer" here).
    searchLink: vi.fn(async ({ doctype, txt }: { doctype: string; txt: string }) => {
      const rows = ROWS[doctype];
      if (!rows) throw forbidden();
      const word = txt.toLocaleLowerCase('tr');
      return {
        message: rows.filter((row) =>
          `${row.value} ${row.label ?? ''}`.toLocaleLowerCase('tr').includes(word),
        ),
      };
    }),
  } as unknown as AdminClient;
}

function renderPage(admin: AdminClient) {
  return render(
    <LanguageProvider initialLanguage="tr">
      <ModuleProvider
        value={{ tenant: 'example-site', user: 'yonetici', mode: 'example', client: { admin } }}
      >
        <PermissionsAndRules />
      </ModuleProvider>
    </LanguageProvider>,
  );
}

async function choose(dialog: HTMLElement, label: string, title: string) {
  const input = within(dialog).getByLabelText(label);
  fireEvent.mouseDown(input);
  fireEvent.click(await screen.findByTitle(title));
}

async function openUserPermission(admin: AdminClient) {
  renderPage(admin);
  fireEvent.click(await screen.findByRole('button', { name: 'İzin ekle' }));
  return screen.findByRole('dialog');
}

afterEach(cleanup);

describe('CW-P66 user permission form', () => {
  it('A: tells two similar records apart and sends the chosen technical name', async () => {
    const admin = fakeAdmin();
    const dialog = await openUserPermission(admin);
    fireEvent.mouseDown(within(dialog).getByLabelText('Kullanıcı'));
    // Both users share one title. The technical name tells them apart.
    expect(await screen.findByTitle('Örnek Kişi · ornek.kisi@example.test')).toBeTruthy();
    fireEvent.click(await screen.findByTitle('Örnek Kişi · ornek.kisi.2@example.test'));
    await choose(dialog, 'Kayıt türü', BRANCH);
    fireEvent.mouseDown(within(dialog).getByLabelText('Değer'));
    expect(await screen.findByTitle(`${BRANCH} · SUBE-0001 · İstanbul`)).toBeTruthy();
    fireEvent.click(await screen.findByTitle(`${BRANCH} · SUBE-0002 · Ankara`));

    const summary = within(dialog).getByRole('region', { name: 'Kaydetmeden önce özet' });
    expect(summary.textContent).toContain('Örnek Kişi · ornek.kisi.2@example.test');
    expect(summary.textContent).toContain(`${BRANCH} · SUBE-0002`);
    expect(summary.textContent).toContain('Kesin erişim kararını kayıtta sunucu verir.');

    fireEvent.click(within(dialog).getByRole('button', { name: 'İzni kaydet' }));
    await waitFor(() => expect(admin.createUserPermission).toHaveBeenCalled());
    expect(vi.mocked(admin.createUserPermission).mock.calls[0]?.[0]).toMatchObject({
      user: 'ornek.kisi.2@example.test',
      allow: BRANCH,
      for_value: 'SUBE-0002',
    });
  });

  it('A: a chosen type keeps its technical name when another type has that display name', async () => {
    const admin = fakeAdmin();
    render(
      <LanguageProvider initialLanguage="tr">
        <DisplayNamesContext.Provider
          value={displayNamesFrom([], 'tr', null, { Customer: 'Custom Field' })}
        >
          <ModuleProvider
            value={{ tenant: 'example-site', user: 'yonetici', mode: 'example', client: { admin } }}
          >
            <PermissionsAndRules />
          </ModuleProvider>
        </DisplayNamesContext.Provider>
      </LanguageProvider>,
    );
    fireEvent.click(await screen.findByRole('tab', { name: 'Erişim kuralları' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Kural ekle' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Başlık'), { target: { value: 'Örnek' } });
    await choose(dialog, 'Kayıt türü', 'Custom Field');
    await choose(dialog, 'Kuralın rolü', ROLE);
    await choose(dialog, 'Kapsam', 'Bütün kayıtlar');
    fireEvent.click(within(dialog).getByRole('button', { name: /kaydet/i }));
    await waitFor(() => expect(admin.createAccessRule).toHaveBeenCalled());
    expect(vi.mocked(admin.createAccessRule).mock.calls[0]?.[0]).toMatchObject({
      document_type: 'Custom Field',
    });
  });

  it('B: a new record type clears the old value and says so', async () => {
    const admin = fakeAdmin();
    const dialog = await openUserPermission(admin);
    await choose(dialog, 'Kullanıcı', 'Örnek Kişi · ornek.kisi@example.test');
    await choose(dialog, 'Kayıt türü', BRANCH);
    await choose(dialog, 'Değer', `${BRANCH} · SUBE-0001 · İstanbul`);
    await choose(dialog, 'Kayıt türü', 'Custom Field');

    expect(await within(dialog).findByRole('status')).toHaveTextContent(
      'Kayıt türü değişti. SUBE-0001 değeri eski türe aitti ve temizlendi. Yeni bir değer seçin.',
    );
    expect(within(dialog).getByRole('button', { name: 'İzni kaydet' })).toBeDisabled();
    expect(within(dialog).queryByTitle(`${BRANCH} · SUBE-0001`)).toBeNull();
  });

  it('a type the account cannot search asks for the name and shows the format', async () => {
    const admin = fakeAdmin();
    const dialog = await openUserPermission(admin);
    await choose(dialog, 'Kayıt türü', 'Customer');
    const value = await within(dialog).findByRole('textbox', { name: 'Değer' });
    expect(value).toHaveAccessibleDescription(
      'Bu alanda arama kullanılamıyor. Teknik adı tam yazın. Örnek: CUST-0001.',
    );
  });
});

describe('CW-P66 access rule form', () => {
  it('C: the summary follows the scope and the operations', async () => {
    renderPage(fakeAdmin());
    fireEvent.click(await screen.findByRole('tab', { name: 'Erişim kuralları' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Kural ekle' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByText('Önizleme henüz bağlı değil.')).toBeNull();

    await choose(dialog, 'Kayıt türü', 'Custom Field');
    await choose(dialog, 'Kuralın rolü', ROLE);
    await choose(dialog, 'Kapsam', 'Ekibinin kayıtları');
    const summary = within(dialog).getByRole('region', { name: 'Kaydetmeden önce özet' });
    expect(summary).toHaveTextContent('Yok. Kural hiçbir işleme izin vermez.');
    expect(summary).toHaveTextContent('Sınırlı: Ekibinin kayıtları');

    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Okuma' }));
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Düzenleme' }));
    await choose(dialog, 'Kapsam', 'Bütün kayıtlar');
    expect(summary).toHaveTextContent('Okuma, Düzenleme');
    expect(summary).toHaveTextContent('Bu türün bütün kayıtları. Sınır yok.');
    expect(summary).not.toHaveTextContent('Sınırlı:');
    expect(summary).toHaveTextContent('Custom Field');
    expect(summary).toHaveTextContent(ROLE);
  });

  it('C: the rule summary shows the display name of the role', async () => {
    const admin = fakeAdmin();
    render(
      <LanguageProvider initialLanguage="tr">
        <DisplayNamesContext.Provider
          value={displayNamesFrom([], 'tr', null, {}, { [ROLE]: 'Örnek rol adı' })}
        >
          <ModuleProvider
            value={{ tenant: 'example-site', user: 'yonetici', mode: 'example', client: { admin } }}
          >
            <PermissionsAndRules />
          </ModuleProvider>
        </DisplayNamesContext.Provider>
      </LanguageProvider>,
    );
    fireEvent.click(await screen.findByRole('tab', { name: 'Erişim kuralları' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Kural ekle' }));
    const dialog = await screen.findByRole('dialog');
    await choose(dialog, 'Kuralın rolü', 'Örnek rol adı');
    const summary = within(dialog).getByRole('region', { name: 'Kaydetmeden önce özet' });
    expect(summary).toHaveTextContent('Örnek rol adı');
    expect(summary).not.toHaveTextContent(ROLE);
  });
});
