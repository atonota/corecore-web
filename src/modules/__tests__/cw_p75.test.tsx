// CW-P75: saving an AI connection while the provider, account or form changes.
// A: changing the provider during a save does not mix with the pending write; one write goes out.
// B: a late answer of an earlier save does not clear or "succeed" the new draft after a reopen.
// C: an unknown outcome hides the secret and sends no automatic second write.
import { LanguageProvider } from '@/app/locale';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/errors';
import type { SavedConnection } from '@/api/provider-client';
import { sampleProviderCatalog } from '@/mocks/fixtures';
import { ModuleProvider, type AiProviderClient } from '../runtime';
import ProvidersPage from '../ai-providers/Page';

const listing = {
  apis: [{ name: 'API-1', api_name: 'Mevcut', account: 'H1', connection_status: 'connected' }],
  accounts: [{ name: 'H1', account_name: 'Örnek hesap', provider: 'OpenAI' }],
  providers: [{ name: 'OpenAI', provider_name: 'OpenAI', catalog_provider: 'openai' }],
};

const SAVED: SavedConnection = {
  provider: 'Anthropic',
  account: 'H2',
  api: 'API-2',
  connection_status: 'not_checked',
};

/** A save request the test answers by hand. */
function deferredSave() {
  let resolve: (value: SavedConnection) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const save = vi.fn(
    () =>
      new Promise<SavedConnection>((ok, fail) => {
        resolve = ok;
        reject = fail;
      }),
  );
  return { save, resolve: (value = SAVED) => resolve(value), reject: (e: unknown) => reject(e) };
}

function renderPage(overrides: Partial<AiProviderClient>) {
  const fake: AiProviderClient = {
    listProviderCatalog: vi.fn().mockResolvedValue(sampleProviderCatalog),
    listAiConnections: vi.fn().mockResolvedValue(listing),
    saveProviderConnection: vi.fn().mockResolvedValue(SAVED),
    checkProviderConnection: vi.fn(),
    ...overrides,
  };
  render(
    <LanguageProvider initialLanguage="tr">
      <ModuleProvider
        value={{
          tenant: 'example-site',
          user: 'example-user',
          mode: 'example',
          client: { aiProviders: () => Promise.resolve(fake) },
        }}
      >
        <ProvidersPage />
      </ModuleProvider>
    </LanguageProvider>,
  );
  return fake;
}

async function choose(label: string, option: string) {
  fireEvent.mouseDown(screen.getByLabelText(label));
  const items = await screen.findAllByText(option, { selector: '.ant-select-item-option-content' });
  fireEvent.click(items[items.length - 1]!);
}

async function fillDraft(apiName: string, secret: string) {
  fireEvent.click(await screen.findByRole('button', { name: 'API ekle' }));
  await choose('Kategori', 'AI LLM');
  await choose('Sağlayıcı', 'Anthropic');
  fireEvent.change(screen.getByLabelText(/^Hesap adı/), { target: { value: 'Ana hesap' } });
  fireEvent.change(screen.getByLabelText(/^Bağlantı adı/), { target: { value: apiName } });
  fireEvent.change(screen.getByLabelText(/^API anahtarı/), { target: { value: secret } });
}

const form = () => screen.getByRole('region', { name: 'Yeni bağlantı' });

afterEach(cleanup);

describe('CW-P75 AI connection save', () => {
  it('A: locks the draft while saving and names the provider and account of the write', async () => {
    const pending = deferredSave();
    const fake = renderPage({ saveProviderConnection: pending.save });
    await fillDraft('Birincil', 'ornek-gizli-a');
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
    await waitFor(() => expect(pending.save).toHaveBeenCalledTimes(1));

    // The pending write says which connection, provider and account it belongs to.
    const status = await within(form()).findByRole('status', { name: 'Kayıt durumu' });
    expect(status).toHaveTextContent('Bağlantı kaydediliyor.');
    expect(within(status).getByText('Anthropic')).toBeVisible();
    expect(within(status).getByText('Ana hesap')).toBeVisible();
    expect(within(status).getByText('Birincil')).toBeVisible();

    // Every input of the draft is locked but stays readable; the provider cannot change.
    for (const label of ['Kategori', 'Sağlayıcı', 'Hesap']) {
      fireEvent.mouseDown(screen.getByLabelText(label));
      expect(screen.getByLabelText(label)).toHaveAttribute('aria-expanded', 'false');
    }
    expect(screen.getByLabelText(/^Bağlantı adı/)).toHaveAttribute('readonly');
    expect(screen.getByLabelText(/^API anahtarı/)).toHaveAttribute('readonly');
    fireEvent.change(screen.getByLabelText(/^Bağlantı adı/), { target: { value: 'Değişti' } });
    expect(screen.getByLabelText(/^Bağlantı adı/)).toHaveValue('Birincil');
    // A click on a provider option left in the closed dropdown changes nothing either.
    fireEvent.mouseDown(screen.getByLabelText('Sağlayıcı'));
    for (const item of screen.queryAllByText('OpenAI', {
      selector: '.ant-select-item-option-content',
    }))
      fireEvent.click(item);
    expect(screen.getByLabelText(/^API anahtarı/)).toHaveValue('ornek-gizli-a');
    expect(screen.queryByLabelText(/^Kurum kimliği/)).toBeNull();

    // A second submit during the write sends nothing.
    fireEvent.submit(screen.getByRole('button', { name: /Kaydediliyor|Kaydet/ }).closest('form')!);
    fireEvent.submit(screen.getByRole('button', { name: /Kaydediliyor|Kaydet/ }).closest('form')!);
    expect(pending.save).toHaveBeenCalledTimes(1);
    expect(fake.saveProviderConnection).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'anthropic', api_name: 'Birincil' }),
      expect.anything(),
    );

    pending.resolve();
    // Saving and checking are reported apart. The summary names provider and account.
    const saved = await within(form()).findByRole('status', { name: 'Kayıt sonucu' });
    expect(within(saved).getByText('Bağlantı kaydedildi.')).toBeVisible();
    expect(within(saved).getByText('Anthropic')).toBeVisible();
    expect(within(saved).getByText('Ana hesap')).toBeVisible();
    expect(within(saved).getByText('Birincil')).toBeVisible();
    expect(within(form()).getByText('Bağlantı henüz denenmedi.')).toBeVisible();
    expect(within(saved).queryByText('Bağlantı henüz denenmedi.')).toBeNull();
    expect(document.body.innerHTML).not.toContain('ornek-gizli-a');
  });

  it('B: a late answer of the closed form does not touch the reopened draft', async () => {
    const pending = deferredSave();
    const fake = renderPage({ saveProviderConnection: pending.save });
    await fillDraft('Eski taslak', 'ornek-gizli-a');
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
    await waitFor(() => expect(pending.save).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: 'Formu kapat' }));
    await fillDraft('Yeni taslak', 'ornek-gizli-b');
    pending.resolve();

    // The list is read again, so the earlier write shows up there.
    await waitFor(() => expect(fake.listAiConnections).toHaveBeenCalledTimes(2));
    // The new draft stays as typed and nothing claims it was saved.
    expect(screen.getByLabelText(/^Bağlantı adı/)).toHaveValue('Yeni taslak');
    expect(screen.getByLabelText(/^API anahtarı/)).toHaveValue('ornek-gizli-b');
    expect(screen.getByLabelText(/^API anahtarı/)).not.toHaveAttribute('readonly');
    expect(screen.queryByText('Bağlantı kaydedildi.')).toBeNull();
    expect(within(form()).queryByRole('status', { name: 'Kayıt sonucu' })).toBeNull();
    expect(within(form()).getByRole('button', { name: 'Kaydet' })).toBeEnabled();
  });

  it('B: a late unknown outcome of the closed form does not clear the new secret', async () => {
    const pending = deferredSave();
    renderPage({ saveProviderConnection: pending.save });
    await fillDraft('Eski taslak', 'ornek-gizli-a');
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
    await waitFor(() => expect(pending.save).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: 'Formu kapat' }));
    await fillDraft('Yeni taslak', 'ornek-gizli-b');
    pending.reject(new ApiError({ kind: 'timeout', status: 0 }));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(screen.getByLabelText(/^API anahtarı/)).toHaveValue('ornek-gizli-b');
    expect(within(form()).queryByRole('alert')).toBeNull();
  });

  it('C: an unknown outcome hides the secret and sends no second write by itself', async () => {
    const save = vi.fn().mockRejectedValue(new ApiError({ kind: 'unavailable', status: 503 }));
    const fake = renderPage({ saveProviderConnection: save });
    await fillDraft('Birincil', 'ornek-gizli-c');
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));

    const alert = await within(form()).findByRole('alert');
    expect(alert).toHaveTextContent(/^İşlem sonucu bilinmiyor\./);
    // The outcome names the write it belongs to.
    expect(within(alert).getByText('Anthropic')).toBeVisible();
    expect(within(alert).getByText('Ana hesap')).toBeVisible();
    await waitFor(() => expect(screen.getByLabelText(/^API anahtarı/)).toHaveValue(''));
    await waitFor(() => expect(fake.listAiConnections).toHaveBeenCalledTimes(2));
    expect(document.body.innerHTML).not.toContain('ornek-gizli-c');
    // The draft is open again for the admin, but no write goes out by itself.
    expect(screen.getByLabelText(/^Bağlantı adı/)).not.toHaveAttribute('readonly');
    expect(save).toHaveBeenCalledTimes(1);
    // The check is not offered for an unconfirmed record.
    expect(within(form()).queryByRole('button', { name: 'Bağlantıyı dene' })).toBeNull();
  });
});
