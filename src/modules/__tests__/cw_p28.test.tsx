import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/app/locale';
import AccountPage from '../account/Page';
import { ModuleProvider } from '../runtime';

afterEach(cleanup);

function openAccount(required: boolean, status: string) {
  const requestGuardianConsent = vi
    .fn()
    .mockResolvedValue({ guardian_consent_required: true, status: 'pending' });
  const client = {
    getGuardianConsent: vi.fn().mockResolvedValue({ guardian_consent_required: required, status }),
    requestGuardianConsent,
  };
  render(
    <LanguageProvider initialLanguage="tr">
      <ModuleProvider
        value={{ tenant: 'https://example.test', user: 'example-user', mode: 'example', client }}
      >
        <AccountPage />
      </ModuleProvider>
    </LanguageProvider>,
  );
  return client;
}

it('CW-P28-A veli adresini gönderir ve onayı bekler', async () => {
  const client = openAccount(true, 'required');
  const email = await screen.findByLabelText('Velinizin e-posta adresi');
  fireEvent.change(email, { target: { value: 'parent@example.test' } });
  fireEvent.click(screen.getByRole('button', { name: 'Onay iste' }));
  expect(await screen.findByText('Velinizin onayını bekliyoruz.')).toBeVisible();
  expect(client.requestGuardianConsent).toHaveBeenCalledWith(
    'parent@example.test',
    expect.objectContaining({ signal: expect.anything() }),
  );
  expect(screen.queryByRole('textbox')).toBeNull();
});

it('CW-P28-B sunucu onay istemezse adımı açmaz', async () => {
  const client = openAccount(false, 'not_required');
  await act(async () => {
    await client.getGuardianConsent.mock.results[0]?.value;
  });
  expect(client.getGuardianConsent).toHaveBeenCalled();
  expect(screen.queryByRole('region', { name: 'Veli onayı' })).toBeNull();
});

it('CW-P28-C beklerken seçenekleri kapatır ve nedenini açıklar', async () => {
  openAccount(true, 'pending');
  for (const name of ['Ölçüm', 'Kişiselleştirme']) {
    const option = await screen.findByRole('checkbox', { name });
    expect(option).toBeDisabled();
    expect(option).not.toBeChecked();
    expect(option).toHaveAccessibleDescription(
      'Veliniz onay verene kadar bu seçenekler kapalı kalır.',
    );
  }
});
