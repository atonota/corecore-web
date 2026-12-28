// Billing form, tax number status and terms acceptance (AJA-1785, AJA-1733, CW-P16, CW-P17).
// Contract: atonota/corecore `contracts/billing_identity.schema.json` and
// `contracts/terms_acceptance.schema.json` (AJA-1776).
import { createHash } from 'node:crypto';

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/app/locale';
import { ModuleProvider, type ModuleEnvironment } from '../runtime';
import { serverCountryFormat } from './demo/fake-billing-server';
import type { BillingDetailsClient, TermsQuery, TermsText } from './model';
import BillingPage from './Page';

afterEach(cleanup);

const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

function sample(locale: string, text: string): TermsText {
  return {
    terms_id: 'terms-of-use',
    terms_version: '2026-11-01',
    jurisdiction: 'TR',
    locale,
    document_type: 'terms_of_use',
    text,
    text_sha256: sha256(text),
  };
}

const terms: Record<'en' | 'tr', TermsText> = {
  en: sample('en-GB', 'You use the service under these terms.'),
  tr: sample('tr', 'Hizmeti bu koşullarla kullanırsınız.'),
};
const LANGUAGE_TAGS = { en: 'en-GB', tr: 'tr-TR' } as const;
const textFor = (query: TermsQuery) => terms[query.locale.startsWith('tr') ? 'tr' : 'en'];

function fakeClient(overrides: Partial<BillingDetailsClient> = {}): BillingDetailsClient {
  return {
    getCountryFormat: vi.fn((country: string) => Promise.resolve(serverCountryFormat(country))),
    saveBillingDraft: vi.fn().mockResolvedValue({ tax_id_check: null }),
    getTerms: vi.fn((_id: string, query: TermsQuery) => Promise.resolve(textFor(query))),
    acceptTerms: vi.fn().mockImplementation((body) =>
      Promise.resolve({
        acceptance_id: 'acc-0001',
        ...body,
        user: 'example-sub',
        accepted_at: '2026-11-27T09:30:00Z',
      }),
    ),
    ...overrides,
  };
}

function env(billing: BillingDetailsClient, locale: 'en' | 'tr'): ModuleEnvironment {
  return {
    tenant: 'example-site',
    user: 'example-user',
    mode: 'example',
    locale,
    languageTag: LANGUAGE_TAGS[locale],
    client: { billing: () => Promise.resolve(billing) },
  };
}

function renderPage(billing: BillingDetailsClient, locale: 'en' | 'tr' = 'tr') {
  const view = render(
    <LanguageProvider initialLanguage={locale}>
      <ModuleProvider value={env(billing, locale)}>
        <BillingPage />
      </ModuleProvider>
    </LanguageProvider>,
  );
  return {
    ...view,
    setLocale: (next: 'en' | 'tr') =>
      view.rerender(
        <LanguageProvider initialLanguage={locale}>
          <ModuleProvider value={env(billing, next)}>
            <BillingPage />
          </ModuleProvider>
        </LanguageProvider>,
      ),
  };
}

/** Picks an option of the branded Select without a keyboard. */
async function choose(label: string | RegExp, option: string) {
  fireEvent.mouseDown(await screen.findByLabelText(label));
  const items = await screen.findAllByText(option, {
    selector: '.ant-select-item-option-content',
  });
  fireEvent.click(items[items.length - 1]!);
}

function type(label: string | RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe('billing address follows the billing country', () => {
  it('Türkiye: il alanı görünür ve zorunludur, başka ülkede il alanı zorunlu değildir', async () => {
    const billing = fakeClient();
    // The screen language is English. The Turkish format still asks for a province.
    renderPage(billing, 'en');
    await choose('Country or region', 'Türkiye');
    const province = await screen.findByLabelText(/^Province/);
    expect(province).toHaveAttribute('aria-required', 'true');

    type(/^Name or company title/, 'Madonna');
    type(/^Street address/, 'Örnek Sokak 1');
    type(/^District/, 'Kadıköy');
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText('Enter the province.')).toBeInTheDocument();
    expect(billing.saveBillingDraft).not.toHaveBeenCalled();

    await choose('Country or region', 'United Kingdom');
    await screen.findByLabelText(/^City/);
    expect(screen.queryByLabelText(/^Province/)).not.toBeInTheDocument();
    type(/^City/, 'London');
    type(/^Postal code/, 'SW1A 1AA');
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(billing.saveBillingDraft).toHaveBeenCalledTimes(1));
    const [body] = vi.mocked(billing.saveBillingDraft).mock.calls[0]!;
    expect(body.billing_address).toMatchObject({
      billing_country: 'GB',
      city: 'London',
      postal_code: 'SW1A 1AA',
    });
    expect(body.billing_address).not.toHaveProperty('province');
  });

  it('an empty form moves the focus to the first wrong field', async () => {
    const billing = fakeClient();
    renderPage(billing, 'en');
    const name = await screen.findByLabelText(/^Name or company title/);
    const save = screen.getByRole('button', { name: 'Save draft' });
    save.focus();
    fireEvent.click(save);
    await waitFor(() => expect(name).toHaveFocus());
    type(/^Name or company title/, 'Madonna');
    save.focus();
    fireEvent.click(save);
    await waitFor(() => expect(screen.getByLabelText('Country or region')).toHaveFocus());
    expect(billing.saveBillingDraft).not.toHaveBeenCalled();
  });

  it('the saved message goes away when a field changes after or during the save', async () => {
    let finish: () => void = () => undefined;
    const billing = fakeClient();
    renderPage(billing, 'en');
    await choose('Country or region', 'United Kingdom');
    await screen.findByLabelText(/^City/);
    type(/^Name or company title/, 'Madonna');
    type(/^Street address/, 'Example Street 1');
    type(/^City/, 'London');
    type(/^Postal code/, 'SW1A 1AA');
    const save = screen.getByRole('button', { name: 'Save draft' });
    fireEvent.click(save);
    expect(await screen.findByText(/The draft was saved/)).toBeInTheDocument();
    type(/^City/, 'Leeds');
    expect(screen.queryByText(/The draft was saved/)).not.toBeInTheDocument();

    vi.mocked(billing.saveBillingDraft).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ tax_id_check: null });
        }),
    );
    fireEvent.click(save);
    type(/^City/, 'York');
    await act(async () => finish());
    expect(save).toHaveTextContent('Save draft');
    expect(screen.queryByText(/The draft was saved/)).not.toBeInTheDocument();
  });

  it('tek parçalı ad formu durdurmaz', async () => {
    const billing = fakeClient();
    renderPage(billing, 'tr');
    await choose('Ülke veya bölge', 'Türkiye');
    await screen.findByLabelText(/^Adres$/);
    type(/^Ad ya da şirket unvanı/, 'Madonna');
    type(/^Adres$/, 'Örnek Sokak 1');
    type(/^İlçe/, 'Kadıköy');
    await choose(/^İl$/, 'İstanbul');
    fireEvent.click(screen.getByRole('button', { name: 'Taslağı kaydet' }));
    await waitFor(() => expect(billing.saveBillingDraft).toHaveBeenCalledTimes(1));
    const [body] = vi.mocked(billing.saveBillingDraft).mock.calls[0]!;
    expect(body.party).toMatchObject({ kind: 'person', name: 'Madonna' });
    expect(await screen.findByText('Taslak kaydedildi.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('tax number status', () => {
  it('vergi servisi kapalıyken "numara yanlış" demez ve taslağı korur', async () => {
    const billing = fakeClient({
      saveBillingDraft: vi.fn().mockResolvedValue({
        tax_id_check: {
          result: 'unavailable',
          checked_at: '2026-11-27T09:30:00Z',
          billing_country: 'TR',
        },
      }),
    });
    renderPage(billing, 'tr');
    await choose('Ülke veya bölge', 'Türkiye');
    await screen.findByLabelText(/^Adres$/);
    type(/^Ad ya da şirket unvanı/, 'Örnek Anonim Şirketi');
    type(/^Vergi numarası/, '1234567890');
    type(/^Adres$/, 'Örnek Sokak 1');
    type(/^İlçe/, 'Kadıköy');
    await choose(/^İl$/, 'İstanbul');
    fireEvent.click(screen.getByRole('button', { name: 'Taslağı kaydet' }));

    expect(await screen.findByText(/şu an denetlenemedi/)).toBeInTheDocument();
    expect(screen.queryByText(/yanlış/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^Vergi numarası/)).toHaveValue('1234567890');
    expect(screen.getByLabelText(/^Ad ya da şirket unvanı/)).toHaveValue('Örnek Anonim Şirketi');
  });

  it('servis numarayı reddederse numaranın yanlış olduğunu söyler', async () => {
    const billing = fakeClient({
      saveBillingDraft: vi.fn().mockResolvedValue({
        tax_id_check: { result: 'invalid', checked_at: '2026-11-27T09:30:00Z' },
      }),
    });
    renderPage(billing, 'tr');
    await choose('Ülke veya bölge', 'Türkiye');
    await screen.findByLabelText(/^Adres$/);
    type(/^Ad ya da şirket unvanı/, 'Madonna');
    type(/^Vergi numarası/, '1234567890');
    type(/^Adres$/, 'Örnek Sokak 1');
    type(/^İlçe/, 'Kadıköy');
    await choose(/^İl$/, 'İstanbul');
    fireEvent.click(screen.getByRole('button', { name: 'Taslağı kaydet' }));
    expect(await screen.findByText(/Vergi numarası yanlış/)).toBeInTheDocument();
    expect(screen.queryByText(/denetlenemedi/)).not.toBeInTheDocument();
  });
});

describe('terms acceptance', () => {
  it('dil kayıt sırasında değişince istek gösterilen metnin dilini ve sürümünü taşır', async () => {
    const billing = fakeClient();
    const view = renderPage(billing, 'tr');
    await choose('Ülke veya bölge', 'Türkiye');
    expect(await screen.findByText('Hizmeti bu koşullarla kullanırsınız.')).toBeInTheDocument();

    act(() => view.setLocale('en'));
    expect(await screen.findByText('You use the service under these terms.')).toBeInTheDocument();
    expect(billing.getTerms).toHaveBeenLastCalledWith(
      'terms-of-use',
      { country: 'TR', locale: 'en-GB' },
      expect.anything(),
    );

    fireEvent.click(screen.getByRole('checkbox', { name: /I have read the terms/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Accept the terms' }));
    await waitFor(() => expect(billing.acceptTerms).toHaveBeenCalledTimes(1));
    expect(billing.acceptTerms).toHaveBeenCalledWith(
      {
        terms_id: 'terms-of-use',
        terms_version: '2026-11-01',
        jurisdiction: 'TR',
        shown_locale: 'en-GB',
        text_sha256: sha256('You use the service under these terms.'),
      },
      expect.anything(),
    );
    expect(await screen.findByText(/You accepted version 2026-11-01/)).toBeInTheDocument();
  });

  it('yeni dildeki metin gelmeden kabul düğmesi çalışmaz', async () => {
    let release: (value: TermsText) => void = () => undefined;
    const billing = fakeClient({
      getTerms: vi.fn((_id: string, query: TermsQuery) =>
        query.locale.startsWith('tr')
          ? Promise.resolve(terms.tr)
          : new Promise<TermsText>((resolve) => {
              release = resolve;
            }),
      ),
    });
    const view = renderPage(billing, 'tr');
    await choose('Ülke veya bölge', 'Türkiye');
    await screen.findByText('Hizmeti bu koşullarla kullanırsınız.');
    act(() => view.setLocale('en'));
    // The Turkish text is gone. Nothing can be accepted until the English text arrives.
    expect(screen.queryByText('Hizmeti bu koşullarla kullanırsınız.')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accept the terms' })).not.toBeInTheDocument();
    await act(async () => release(terms.en));
    expect(await screen.findByRole('button', { name: 'Accept the terms' })).toBeDisabled();
    expect(billing.acceptTerms).not.toHaveBeenCalled();
  });
});
