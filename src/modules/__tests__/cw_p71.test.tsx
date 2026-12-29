import { ConfigProvider } from 'antd';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/app/locale';
import PermissionsAndRules from '../administration/PermissionsAndRules';
import { ModuleProvider, type AdminClient } from '../runtime';

const rows = ['A', 'B'].map((name) => ({
  name,
  user: 'example',
  allow: 'Company',
  for_value: 'Example ' + name,
  apply_to_all_doctypes: 1,
}));

afterEach(cleanup);

function setup() {
  let finish!: () => void;
  let disconnect!: () => void;
  const response = new Promise<void>((resolve, reject) => {
    finish = resolve;
    disconnect = () => reject(new Error('offline'));
  });
  const list = vi.fn().mockResolvedValue({ data: rows });
  const remove = vi.fn().mockReturnValue(response);
  const admin = {
    listUserPermissions: list,
    deleteUserPermission: remove,
  } as unknown as AdminClient;
  function view(tenant: string) {
    return (
      <LanguageProvider initialLanguage="tr">
        <ModuleProvider value={{ tenant, user: 'admin', mode: 'example', client: { admin } }}>
          <ConfigProvider theme={{ token: { motion: false } }}>
            <PermissionsAndRules />
          </ConfigProvider>
        </ModuleProvider>
      </LanguageProvider>
    );
  }
  const { rerender } = render(view('first'));
  return { list, remove, finish, disconnect, switchTenant: () => rerender(view('second')) };
}

async function open(index = 0) {
  fireEvent.click((await screen.findAllByRole('button', { name: 'Sil' }))[index]!);
  return within(await screen.findByRole('dialog')).getByRole('button', { name: 'İzni sil' });
}

it('sends one delete for two rapid confirmations', async () => {
  const { remove } = setup();
  const confirm = await open();
  act(() => {
    confirm.click();
    confirm.click();
  });
  expect(remove).toHaveBeenCalledTimes(1);
  expect(remove).toHaveBeenCalledWith('A', expect.anything());
  expect(confirm).toBeDisabled();
  expect(screen.getByRole('status')).toHaveTextContent('İşleniyor');
});

for (const outcome of ['finish', 'disconnect'] as const) {
  it('isolates B from a late A ' + outcome, async () => {
    const request = setup();
    fireEvent.click(await open());
    fireEvent.click(screen.getByRole('button', { name: 'Vazgeç' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await open(1);
    await act(async () => request[outcome]());
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Example B');
    expect(within(dialog).queryByRole('alert')).toBeNull();
  });
}

for (const result of ['absent', 'present', 'failed']) {
  it('reads after a disconnect when verification is ' + result, async () => {
    const { list, remove, disconnect } = setup();
    fireEvent.click(await open());
    if (result === 'failed') list.mockRejectedValueOnce(new Error('offline'));
    else list.mockResolvedValueOnce({ data: result === 'absent' ? rows.slice(1) : rows });
    await act(async () => disconnect());
    expect(list).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    if (result === 'failed') {
      expect(screen.getByRole('alert')).toBeVisible();
      expect(screen.queryByRole('button', { name: 'Sil' })).toBeNull();
    } else if (result === 'absent') expect(screen.queryByText('Company: Example A')).toBeNull();
    else expect(await open()).toBeEnabled();
    expect(remove).toHaveBeenCalledTimes(1);
  });
}

it('discards the previous tenant response', async () => {
  const { switchTenant, finish, list } = setup();
  fireEvent.click(await open());
  switchTenant();
  await open();
  await act(async () => finish());
  expect(screen.getByRole('dialog')).toHaveTextContent('Example A');
  expect(list).toHaveBeenCalledTimes(2);
});

it('does not offer removal after a forbidden read', async () => {
  const { list, remove, disconnect } = setup();
  fireEvent.click(await open());
  list.mockRejectedValueOnce({ kind: 'forbidden' });
  await act(async () => disconnect());
  expect(await screen.findByText('Bu bölümü görme yetkiniz yok.')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Sil' })).toBeNull();
  expect(remove).toHaveBeenCalledTimes(1);
});
