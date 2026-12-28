// CW-P36: payment methods, credit balance, bank transfer, budget and consent history (G-96).
// The demo page is the place where the product mounts the billing page with the fake payment client.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ApiClient } from '@/api';

import { createModuleClient } from '../client';
import { ModuleProvider } from '../runtime';
import BillingDemoPage from './demo/BillingDemoPage';
import { isIyzicoCheckout } from './model';
import BillingPage from './Page';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'clipboard');
  delete window.__billingRequests;
  window.history.replaceState(null, '', '/');
});

function openBilling(search = '') {
  window.history.replaceState(null, '', `/_demo/billing?lang=en-GB${search}`);
  render(<BillingDemoPage />);
}

/** A card is a list row. A tap opens the shared bottom sheet. */
async function openCard(name: string) {
  // The first render loads the catalogue and the page lazily, so it may take longer under load.
  fireEvent.click(await screen.findByRole('button', { name }, { timeout: 3000 }));
  return within(await screen.findByRole('dialog', { name }));
}

describe('CW-P36 payment methods', () => {
  it('CW-P36-A asks for confirmation before the default card is removed', async () => {
    openBilling();
    let sheet = await openCard('Card ending in 4242, default');
    fireEvent.click(sheet.getByRole('button', { name: 'Remove card' }));
    const confirm = await screen.findByRole('dialog', { name: 'Remove the card ending in 4242?' });
    expect(within(confirm).getByText('This is your default card.')).toBeInTheDocument();
    expect(window.__billingRequests ?? []).toEqual([]);

    fireEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect(window.__billingRequests ?? []).toEqual([]);

    sheet = await openCard('Card ending in 4242, default');
    fireEvent.click(sheet.getByRole('button', { name: 'Remove card' }));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove card' }),
    );
    await waitFor(() =>
      expect(window.__billingRequests).toEqual([
        { method: 'remove_payment_method', body: 'card-a' },
      ]),
    );
  });

  it('CW-P36-B copies the PRS- reference with one tap and announces it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    openBilling();
    fireEvent.click(await screen.findByText('Bank transfer and EFT'));
    fireEvent.click(screen.getByRole('button', { name: 'Copy reference' }));
    const status = await screen.findByText('Reference copied.');
    expect(status.closest('[role="status"]')).not.toBeNull();
    expect(writeText).toHaveBeenCalledWith('PRS-4821');
  });

  it('CW-P36-C shows the suspension warning that leads to the payment section', async () => {
    openBilling('&suspended=1');
    const alert = await screen.findByRole('alert');
    const link = within(alert).getByRole('link', { name: 'Go to payments' });
    expect(link).toHaveAttribute('href', '#billing-payments');
    fireEvent.click(link);
    expect(document.activeElement).toHaveAttribute('id', 'billing-payments');
  });

  it('shows only the last four digits, the credit in its currency and the TRY budget', async () => {
    openBilling();
    expect(
      await screen.findByRole('button', { name: 'Card ending in 4242, default' }),
    ).toBeVisible();
    expect(screen.getByText(/1,250\.00/)).toBeInTheDocument();
    expect(screen.getByText(/Limit .*5,000\.00.*Alert at .*4,000\.00/)).toBeInTheDocument();
    expect(screen.getByText('Terms of use, version 1')).toBeInTheDocument();
  });

  it('makes another card default and saves only a valid budget', async () => {
    openBilling();
    const sheet = await openCard('Card ending in 5678');
    fireEvent.click(sheet.getByRole('button', { name: 'Make default' }));
    expect(
      await screen.findByRole('button', { name: 'Card ending in 5678, default' }),
    ).toBeVisible();

    fireEvent.change(screen.getByLabelText('Budget alert (TRY)'), { target: { value: '6000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save budget' }));
    expect(
      await screen.findByText('Enter an alert amount from zero up to your spending limit.'),
    ).toBeInTheDocument();
    expect(window.__billingRequests).toEqual([{ method: 'set_as_default', body: 'card-b' }]);

    fireEvent.change(screen.getByLabelText('Budget alert (TRY)'), { target: { value: '3000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save budget' }));
    await screen.findByText('Budget saved.');
    expect(window.__billingRequests?.at(-1)).toEqual({
      method: 'saveBudget',
      body: { limitTry: 5000, warningTry: 3000 },
    });
  });

  it('sends the customer only to an https iyzico page', () => {
    expect(isIyzicoCheckout('https://sandbox-cpp.iyzico.com/checkout?token=x')).toBe(true);
    expect(isIyzicoCheckout('https://iyzico.com.example.test/')).toBe(false);
    expect(isIyzicoCheckout('http://cpp.iyzico.com/')).toBe(false);
    expect(isIyzicoCheckout('https://user:pass@cpp.iyzico.com/')).toBe(false);
    expect(isIyzicoCheckout('not a url')).toBe(false);
  });

  it('keeps the live client without payment calls, so no payment request is sent', async () => {
    const send = vi.fn<typeof fetch>();
    const client = createModuleClient({} as ApiClient, {
      billing: { origin: 'https://press.example.test' },
      fetch: send,
    });
    const billing = await client.billing?.();
    expect(billing && 'listPaymentMethods' in billing).toBe(false);
    render(
      <ModuleProvider value={{ tenant: 't', user: 'u', mode: 'live', locale: 'en', client: {} }}>
        <BillingPage />
      </ModuleProvider>,
    );
    expect(screen.queryByText('Payment methods')).toBeNull();
    expect(send).not.toHaveBeenCalled();
  });
});
