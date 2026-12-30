import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createApiClient, createCsrfStore, type ApiConfig } from '@/api';
import { LanguageProvider, type SiteFormatting } from '@/app/locale';

import AdministrationPage from '../administration/Page';
import { createUserAdminClient } from '../administration/users-client';
import CustomersPage from '../customers/Page';
import {
  ModuleProvider,
  type ModuleClient,
  type ResellerClient,
  type UserAdminClient,
} from '../runtime';

function fakeUserAdmin(): UserAdminClient {
  return {
    listUsers: vi.fn().mockResolvedValue({ users: [], hasNext: false }),
    getUser: vi.fn(),
    listRoleProfiles: vi.fn().mockResolvedValue([]),
    getRoleProfile: vi.fn(),
    previewInvite: vi.fn().mockResolvedValue({
      digest: 'd'.repeat(64),
      operations: [
        { operation: 'create_user', target: 'kullanıcı@örnek.com.tr', destructive: false },
      ],
    }),
    sendInvite: vi.fn().mockResolvedValue(undefined),
    setRoleProfiles: vi.fn(),
  };
}

function fakeReseller(): ResellerClient {
  return {
    listCustomers: vi.fn().mockResolvedValue([]),
    customerStatus: vi.fn(),
    requestCustomer: vi.fn().mockResolvedValue({ name: 'RCR-0001' }),
  };
}

afterEach(cleanup);

describe('CW-P18 module forms international person name and Unicode e-mail', () => {
  it('CW-P18-A & CW-P18-C: user invitation orders name fields by country rule, includes reading, saves a single name and accepts Unicode e-mail', async () => {
    const admin = fakeUserAdmin();
    const client: ModuleClient = { userAdmin: () => Promise.resolve(admin) };
    const initialFormatting = { region: 'GB', country_code: 'JP' } as SiteFormatting;

    render(
      createElement(LanguageProvider, {
        initialLanguage: 'tr',
        initialFormatting,
        children: createElement(ModuleProvider, {
          value: {
            tenant: 'example-site',
            user: 'yonetici@example.test',
            mode: 'example',
            locale: 'tr',
            client,
          },
          children: createElement(AdministrationPage),
        }),
      }),
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Davet et' }));

    const emailInput = screen.getByLabelText(/^E-posta/);
    const surnameInput = screen.getByLabelText('Soyad');
    const givenNameInput = screen.getByLabelText('Ad');
    const readingInput = screen.getByLabelText('Okunuş');

    expect(emailInput).toHaveAttribute('type', 'text');
    expect(emailInput).toHaveAttribute('inputmode', 'email');
    expect(
      surnameInput.compareDocumentPosition(givenNameInput) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      givenNameInput.compareDocumentPosition(readingInput) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    expect(emailInput).toHaveAttribute('autocapitalize', 'none');
    expect(emailInput).toHaveAttribute('autocorrect', 'off');
    expect(emailInput).toHaveAttribute('spellcheck', 'false');

    fireEvent.change(emailInput, { target: { value: 'kullanıcı@örnek.com.tr' } });
    fireEvent.change(surnameInput, { target: { value: 'Soyad' } });
    fireEvent.change(givenNameInput, { target: { value: 'Örnek' } });
    fireEvent.click(screen.getByRole('button', { name: 'Daveti gönder' }));
    expect(await screen.findByText('Ad soyad: Soyad Örnek')).toBeVisible();
    expect(admin.previewInvite).toHaveBeenLastCalledWith(
      expect.objectContaining({ lastName: 'Soyad', nameOrder: 'family_first' }),
      expect.anything(),
    );
    fireEvent.change(surnameInput, { target: { value: '' } });

    fireEvent.change(givenNameInput, { target: { value: 'Örnek' } });
    fireEvent.change(readingInput, { target: { value: 'örnek' } });
    fireEvent.click(screen.getByRole('button', { name: 'Daveti gönder' }));

    expect(await screen.findByText('Ad soyad: Örnek')).toBeVisible();
    expect(await screen.findByText('Davet şu işlemleri yapacak:')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Onayla ve gönder' }));
    expect(await screen.findByText('Davet gönderildi.')).toBeVisible();

    expect(admin.previewInvite).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'kullanıcı@örnek.com.tr',
        firstName: 'Örnek',
        lastName: '',
        pronunciation: 'örnek',
      }),
      expect.anything(),
    );
    expect(admin.sendInvite).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'kullanıcı@örnek.com.tr',
        firstName: 'Örnek',
        lastName: '',
        pronunciation: 'örnek',
      }),
      'd'.repeat(64),
      expect.anything(),
    );
  });

  it('CW-P18-C: customer request form replaces browser type="email" with custom Unicode e-mail validation', async () => {
    const reseller = fakeReseller();
    const client: ModuleClient = {
      getProfile: vi.fn().mockResolvedValue({
        name: 'bayi@example.test',
        fullName: 'Örnek Bayi',
        roles: ['Website User', 'Reseller Admin'],
      }),
      resellers: () => Promise.resolve(reseller),
    };

    render(
      createElement(LanguageProvider, {
        initialLanguage: 'tr',
        children: createElement(ModuleProvider, {
          value: {
            tenant: 'bayi.example.test',
            user: 'bayi@example.test',
            mode: 'example',
            locale: 'tr',
            client,
          },
          children: createElement(CustomersPage),
        }),
      }),
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Yeni müşteri isteği' }));
    const customerInput = screen.getByLabelText('Müşteri adı');
    const emailInput = screen.getByLabelText('İletişim adresi');

    expect(emailInput).toHaveAttribute('type', 'text');
    expect(emailInput).toHaveAttribute('inputmode', 'email');
    expect(emailInput).toHaveAttribute('autocapitalize', 'none');
    expect(emailInput).toHaveAttribute('autocorrect', 'off');
    expect(emailInput).toHaveAttribute('spellcheck', 'false');

    fireEvent.change(customerInput, { target: { value: 'Örnek Müşteri' } });
    fireEvent.change(emailInput, { target: { value: 'kullanıcı@tekalan' } });
    fireEvent.click(screen.getByRole('button', { name: 'İsteği gönder' }));

    expect(reseller.requestCustomer).not.toHaveBeenCalled();
    expect(emailInput).toHaveAttribute('aria-invalid', 'true');

    expect(screen.getByRole('alert')).toHaveTextContent('E-posta adresini kontrol edin.');

    fireEvent.change(emailInput, { target: { value: 'kullanıcı@örnek.com.tr' } });
    expect(emailInput).not.toHaveAttribute('aria-invalid');
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'İsteği gönder' }));

    await waitFor(() =>
      expect(reseller.requestCustomer).toHaveBeenCalledWith(
        { customer_name: 'Örnek Müşteri', contact_email: 'kullanıcı@örnek.com.tr' },
        expect.anything(),
      ),
    );
  });

  it('sends pronunciation to the identity invitation endpoint (CC-P264)', async () => {
    const sentBodies: Record<string, unknown>[] = [];
    const fetchMock = vi.fn(async (request: Request) => {
      const body = (await request.json()) as Record<string, unknown>;
      sentBodies.push(body);
      return new Response(
        JSON.stringify({
          message: {
            display_name: 'Soyad Örnek',
            dry_run: body['dry_run'],
            subject: body['dry_run'] ? null : 'kc-sub-1',
            preview_digest: 'e'.repeat(64),
            previews: [
              { operation: 'create_user', target: String(body['email']), destructive: false },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const config: ApiConfig = {
        siteUrl: 'https://kiraci.example.test',
        credentials: 'same-origin',
        timeoutMs: 1_000,
        modelTimeoutMs: 2_000,
        idpUrl: 'https://kimlik.example.test',
        idpRealm: 'platform',
        aiRoute: 'ornek-rota',
        csrfMetaName: 'csrf-token',
      };
      const api = createApiClient({
        config,
        csrf: createCsrfStore('ornek-csrf'),
        onSessionExpired: () => undefined,
      });
      const admin = createUserAdminClient(api);
      const preview = await admin.previewInvite({
        email: 'kullanıcı@örnek.com.tr',
        firstName: 'Örnek',
        lastName: 'Soyad',
        pronunciation: 'örnek',
        nameOrder: 'family_first',
      });

      expect(preview.digest).toBe('e'.repeat(64));
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(sentBodies[0]).toMatchObject({
        pronunciation: 'örnek',
        first_name: 'Örnek',
        name_order: 'family_first',
      });
      const sentRequest = fetchMock.mock.calls[0]?.[0];
      expect(sentRequest?.url).toContain('/api/method/platform_core.api.identity.invite_user');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
