// CW-P16: the terms follow the billing country and the UI language. The acceptance carries the
// SHA-256 digest of the text drawn on the screen (backend task CC-P294,
// `contracts/terms_acceptance.schema.json` 0.2.0 in atonota/corecore).
import { createHash } from 'node:crypto';

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ModuleProvider, type ModuleEnvironment } from '../runtime';
import { serverCountryFormat } from './demo/fake-billing-server';
import type { BillingDetailsClient, TermsQuery, TermsText } from './model';
import BillingPage from './Page';

afterEach(cleanup);

const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

function published(jurisdiction: string, locale: string, text: string, version = '2026-12-01') {
  return {
    terms_id: 'terms-of-use',
    terms_version: version,
    jurisdiction,
    locale,
    document_type: 'terms_of_use',
    text,
    text_sha256: sha256(text),
  } satisfies TermsText;
}

const DE_TEXT = 'Sie nutzen den Dienst zu diesen Bedingungen.\nZweiter Absatz: Ä Ö Ü ß.';
const GB_TEXT = 'You use the service under these terms.';

function fakeClient(getTerms: BillingDetailsClient['getTerms']): BillingDetailsClient {
  return {
    getCountryFormat: vi.fn((country: string) => Promise.resolve(serverCountryFormat(country))),
    saveBillingDraft: vi.fn().mockResolvedValue({ tax_id_check: null }),
    getTerms: vi.fn(getTerms),
    acceptTerms: vi.fn().mockImplementation((body) =>
      Promise.resolve({
        acceptance_id: 'acc-0001',
        ...body,
        user: 'example-sub',
        accepted_at: '2026-12-26T09:30:00Z',
      }),
    ),
  };
}

function env(billing: BillingDetailsClient, languageTag: string): ModuleEnvironment {
  return {
    tenant: 'example-site',
    user: 'example-user',
    mode: 'example',
    locale: 'en',
    languageTag,
    client: { billing: () => Promise.resolve(billing) },
  };
}

function renderPage(billing: BillingDetailsClient, languageTag: string) {
  return render(
    <ModuleProvider value={env(billing, languageTag)}>
      <BillingPage />
    </ModuleProvider>,
  );
}

async function chooseCountry(option: string) {
  fireEvent.mouseDown(await screen.findByLabelText('Country or region'));
  const items = await screen.findAllByText(option, {
    selector: '.ant-select-item-option-content',
  });
  fireEvent.click(items[items.length - 1]!);
}

const termsTitle = () => screen.getByRole('heading', { name: 'Terms of use' });

async function acceptShownText() {
  fireEvent.click(screen.getByRole('checkbox', { name: /I have read the terms/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Accept the terms' }));
}

describe('CW-P16 terms by billing country and UI language', () => {
  it('CW-P16-A: the request carries country=DE and locale=de-DE', async () => {
    const billing = fakeClient(async () => published('DE', 'de-DE', DE_TEXT));
    renderPage(billing, 'de-DE');
    await chooseCountry('Germany');
    await waitFor(() =>
      expect(billing.getTerms).toHaveBeenLastCalledWith(
        'terms-of-use',
        { country: 'DE', locale: 'de-DE' } satisfies TermsQuery,
        expect.anything(),
      ),
    );
    expect(await screen.findByText(/Sie nutzen den Dienst/)).toBeInTheDocument();
    // Same language as asked: no notice about another language.
    expect(screen.queryByText(/not available in/)).not.toBeInTheDocument();
  });

  it('CW-P16-B: the acceptance carries the digest of the shown text, equal to the server digest', async () => {
    const billing = fakeClient(async () => published('DE', 'de-DE', DE_TEXT));
    renderPage(billing, 'de-DE');
    await chooseCountry('Germany');
    await screen.findByText(/Sie nutzen den Dienst/);
    await acceptShownText();
    await waitFor(() => expect(billing.acceptTerms).toHaveBeenCalledTimes(1));
    expect(billing.acceptTerms).toHaveBeenCalledWith(
      {
        terms_id: 'terms-of-use',
        terms_version: '2026-12-01',
        jurisdiction: 'DE',
        shown_locale: 'de-DE',
        text_sha256: sha256(DE_TEXT),
      },
      expect.anything(),
    );
    expect(await screen.findByText(/You accepted version 2026-12-01/)).toBeInTheDocument();
  });

  it('CW-P16-B: a shown text that does not match the server digest is not accepted', async () => {
    const wrong = { ...published('DE', 'de-DE', DE_TEXT), text_sha256: sha256('other text') };
    const billing = fakeClient(async () => wrong);
    renderPage(billing, 'de-DE');
    await chooseCountry('Germany');
    await screen.findByText(/Sie nutzen den Dienst/);
    await acceptShownText();
    expect(await screen.findByText(/does not match the published text/)).toBeInTheDocument();
    expect(billing.acceptTerms).not.toHaveBeenCalled();
  });

  it('CW-P16-C: no fi-FI text, the server returns en-GB, the screen says the text is in English', async () => {
    const billing = fakeClient(async () => published('GB', 'en-GB', GB_TEXT));
    renderPage(billing, 'fi-FI');
    await chooseCountry('United Kingdom');
    expect(await screen.findByText(GB_TEXT)).toBeInTheDocument();
    expect(billing.getTerms).toHaveBeenLastCalledWith(
      'terms-of-use',
      { country: 'GB', locale: 'fi-FI' },
      expect.anything(),
    );
    expect(
      screen.getByText('The terms are not available in Finnish. The text below is in English.'),
    ).toBeInTheDocument();
    await acceptShownText();
    await waitFor(() => expect(billing.acceptTerms).toHaveBeenCalledTimes(1));
    expect(vi.mocked(billing.acceptTerms).mock.calls[0]![0]).toMatchObject({
      jurisdiction: 'GB',
      shown_locale: 'en-GB',
      text_sha256: sha256(GB_TEXT),
    });
  });

  it('a new text resets the old tick: the old accept button does not send', async () => {
    let next: (text: TermsText) => void = () => undefined;
    const billing = fakeClient(async (_id, query) =>
      query.country === 'DE'
        ? published('DE', 'de-DE', DE_TEXT)
        : new Promise<TermsText>((resolve) => {
            next = resolve;
          }),
    );
    renderPage(billing, 'de-DE');
    await chooseCountry('Germany');
    await screen.findByText(/Sie nutzen den Dienst/);
    fireEvent.click(screen.getByRole('checkbox', { name: /I have read the terms/ }));
    expect(screen.getByRole('button', { name: 'Accept the terms' })).toBeEnabled();

    await chooseCountry('United Kingdom');
    // The German text and its button are gone at once.
    expect(screen.queryByText(/Sie nutzen den Dienst/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accept the terms' })).not.toBeInTheDocument();
    await act(async () => next(published('GB', 'en-GB', GB_TEXT)));
    expect(await screen.findByText(GB_TEXT)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /I have read the terms/ })).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Accept the terms' })).toBeDisabled();
    expect(billing.acceptTerms).not.toHaveBeenCalled();
  });

  it('keeps the previous approval hidden while a return request is pending', async () => {
    const billing = fakeClient(() => new Promise<TermsText>(() => undefined));
    vi.mocked(billing.getTerms).mockResolvedValueOnce(published('DE', 'de-DE', DE_TEXT));
    renderPage(billing, 'de-DE');
    await chooseCountry('Germany');
    await screen.findByText(/Sie nutzen den Dienst/);
    fireEvent.click(screen.getByRole('checkbox', { name: /I have read the terms/ }));
    await chooseCountry('United Kingdom');
    await chooseCountry('Germany');
    expect(billing.getTerms).toHaveBeenCalledTimes(3);
    expect(screen.queryByText(/Sie nutzen den Dienst/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accept the terms' })).not.toBeInTheDocument();
  });

  it('a tick does not come back when the user returns to an earlier text', async () => {
    const billing = fakeClient(async (_id, query) =>
      query.country === 'DE'
        ? published('DE', 'de-DE', DE_TEXT)
        : published('GB', 'en-GB', GB_TEXT),
    );
    renderPage(billing, 'de-DE');
    await chooseCountry('Germany');
    await screen.findByText(/Sie nutzen den Dienst/);
    fireEvent.click(screen.getByRole('checkbox', { name: /I have read the terms/ }));
    await chooseCountry('United Kingdom');
    await screen.findByText(GB_TEXT);
    await chooseCountry('Germany');
    await screen.findByText(/Sie nutzen den Dienst/);
    expect(screen.getByRole('checkbox', { name: /I have read the terms/ })).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Accept the terms' })).toBeDisabled();
  });

  it('after a digest mismatch, loading the same text again gives a new tick and button', async () => {
    // The server sends the same text twice. The reload must still give the user a new try.
    const wrong = { ...published('DE', 'de-DE', DE_TEXT), text_sha256: sha256('other text') };
    const billing = fakeClient(async () => wrong);
    renderPage(billing, 'de-DE');
    await chooseCountry('Germany');
    await screen.findByText(/Sie nutzen den Dienst/);
    await acceptShownText();
    fireEvent.click(await screen.findByRole('button', { name: 'Load the terms again' }));
    expect(
      await screen.findByRole('checkbox', { name: /I have read the terms/ }),
    ).not.toBeChecked();
    expect(billing.getTerms).toHaveBeenCalledTimes(2);
    expect(billing.acceptTerms).not.toHaveBeenCalled();
  });

  it('a pending acceptance is cancelled when the text changes', async () => {
    const signals: AbortSignal[] = [];
    const billing = fakeClient(async (_id, query) =>
      query.country === 'DE'
        ? published('DE', 'de-DE', DE_TEXT)
        : published('GB', 'en-GB', GB_TEXT),
    );
    billing.acceptTerms = vi.fn((_body, options) => {
      if (options.signal) signals.push(options.signal);
      return new Promise<never>(() => undefined);
    });
    renderPage(billing, 'de-DE');
    await chooseCountry('Germany');
    await screen.findByText(/Sie nutzen den Dienst/);
    await acceptShownText();
    await waitFor(() => expect(billing.acceptTerms).toHaveBeenCalledTimes(1));
    await chooseCountry('United Kingdom');
    await screen.findByText(GB_TEXT);
    expect(signals).toHaveLength(1);
    expect(signals[0]!.aborted).toBe(true);
  });

  it('the tick cannot change while the acceptance is sent, then the focus goes to the section title', async () => {
    let finish: () => void = () => undefined;
    const billing = fakeClient(async () => published('DE', 'de-DE', DE_TEXT));
    const answer = billing.acceptTerms;
    billing.acceptTerms = vi.fn(async (...args: Parameters<typeof answer>) => {
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      return answer(...args);
    });
    renderPage(billing, 'de-DE');
    await chooseCountry('Germany');
    await screen.findByText(/Sie nutzen den Dienst/);
    fireEvent.click(screen.getByRole('checkbox', { name: /I have read the terms/ }));
    const button = screen.getByRole('button', { name: 'Accept the terms' });
    button.focus();
    fireEvent.click(button);
    await waitFor(() => expect(billing.acceptTerms).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('checkbox', { name: /I have read the terms/ })).toBeDisabled();
    expect(button).toHaveFocus();
    await act(async () => finish());
    expect(await screen.findByText(/You accepted version 2026-12-01/)).toBeInTheDocument();
    expect(termsTitle()).toHaveFocus();
  });

  it('the focus goes to the section title after a mismatch, a reload and a retry', async () => {
    const wrong = { ...published('DE', 'de-DE', DE_TEXT), text_sha256: sha256('other text') };
    const billing = fakeClient(async () => wrong);
    vi.mocked(billing.getTerms).mockRejectedValueOnce(new Error('network'));
    renderPage(billing, 'de-DE');
    await chooseCountry('Germany');
    const retry = await screen.findByRole('button', { name: 'Try again' });
    // A first load moves no focus: the user is still in the country field.
    expect(termsTitle()).not.toHaveFocus();
    retry.focus();
    fireEvent.click(retry);
    await screen.findByText(/Sie nutzen den Dienst/);
    expect(termsTitle()).toHaveFocus();

    fireEvent.click(screen.getByRole('checkbox', { name: /I have read the terms/ }));
    const button = screen.getByRole('button', { name: 'Accept the terms' });
    button.focus();
    fireEvent.click(button);
    const reload = await screen.findByRole('button', { name: 'Load the terms again' });
    await waitFor(() => expect(termsTitle()).toHaveFocus());
    reload.focus();
    fireEvent.click(reload);
    await screen.findByRole('checkbox', { name: /I have read the terms/ });
    expect(termsTitle()).toHaveFocus();
  });

  it('asks for the billing country before it loads the terms', async () => {
    const billing = fakeClient(async () => published('DE', 'de-DE', DE_TEXT));
    renderPage(billing, 'de-DE');
    expect(
      await screen.findByText('Choose the billing country to see the terms.'),
    ).toBeInTheDocument();
    expect(billing.getTerms).not.toHaveBeenCalled();
  });
});
