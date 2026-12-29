// CW-P36: payment methods, credit balance, bank transfer, budget and consent history (G-96).
// The demo page is the place where the product mounts the billing page with the fake payment client.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ApiClient } from '@/api';

import { createModuleClient } from '../client';
import { ModuleProvider } from '../runtime';
import BillingDemoPage from './demo/BillingDemoPage';
import {
  isIyzicoCheckout,
  type PaymentClient,
  type PaymentSummary,
  type StoredCard,
} from './model';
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
    expect(screen.getByRole('heading', { name: 'Payment methods' })).toHaveFocus();
  });

  it('shows only the last four digits, the credit in its currency and the TRY budget', async () => {
    openBilling();
    expect(
      await screen.findByRole('button', { name: 'Card ending in 4242, default' }),
    ).toBeVisible();
    expect(screen.getByText(/1,250\.00/)).toBeInTheDocument();
    expect(
      screen.getByText(/Your limit is .*5,000\.00.*We alert you when spending reaches .*4,000\.00/),
    ).toBeInTheDocument();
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
      await screen.findByText('The alert amount cannot be more than the spending limit.'),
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

/** A payment client under test control: writes can fail and each read can be held back. */
function openPayments(override: Partial<PaymentClient> = {}, suspended = false) {
  let cards: StoredCard[] = [
    { id: 'a', last4: '4242', isDefault: true },
    { id: 'b', last4: '5678', isDefault: false },
  ];
  const summary: PaymentSummary = {
    suspended,
    credit: 10,
    currency: 'TRY',
    limitTry: 5000,
    warningTry: 4000,
    transfer: { bank: 'Bank', beneficiary: 'Company', iban: 'X', reference: 'PRS-1' },
    consents: [],
  };
  let held: (() => void) | null = null;
  let hold = false;
  const billing: PaymentClient = {
    listPaymentMethods: async () => {
      if (hold) await new Promise<void>((resolve) => (held = resolve));
      return cards;
    },
    paymentSummary: async () => ({ ...summary }),
    setDefaultPaymentMethod: async (id) => {
      cards = cards.map((card) => ({ ...card, isDefault: card.id === id }));
    },
    removePaymentMethod: async (id) => {
      cards = cards.filter((card) => card.id !== id);
    },
    saveBudget: async () => undefined,
    startCardRegistration: async () => 'https://not-the-provider.example.test/',
    ...override,
  };
  document.documentElement.lang = 'en-GB';
  const client = { billing: () => Promise.resolve(billing) };
  const page = (using: typeof client) => (
    <ModuleProvider
      value={{ tenant: 't', user: 'u', mode: 'example', locale: 'en', client: using }}
    >
      <BillingPage />
    </ModuleProvider>
  );
  const { rerender } = render(page(client));
  return {
    /** Another organisation brings another client. Its reads do not answer. */
    change: () => {
      const other = { ...billing, paymentSummary: () => new Promise<never>(() => undefined) };
      rerender(page({ billing: () => Promise.resolve(other) }));
    },
    hold: () => (hold = true),
    release: () => act(async () => held?.()),
  };
}

const offline = () => Promise.reject(new Error('offline'));

describe('CW-P36 payment feedback', () => {
  it('shows a failed "Make default" inside the open sheet', async () => {
    openPayments({ setDefaultPaymentMethod: offline });
    const sheet = await openCard('Card ending in 5678');
    fireEvent.click(sheet.getByRole('button', { name: 'Make default' }));
    expect(await sheet.findByRole('alert')).toHaveTextContent(
      'Check the current state before you try again.',
    );
    expect(screen.getAllByRole('alert')).toHaveLength(1);

    // The message belongs to this attempt. It does not wait in the next sheet or on the page.
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows a late failure on the page when the sheet is already closed', async () => {
    let fail: () => void = () => undefined;
    openPayments({
      setDefaultPaymentMethod: () =>
        new Promise((_, reject) => (fail = () => reject(new Error('offline')))),
    });
    const sheet = await openCard('Card ending in 5678');
    fireEvent.click(sheet.getByRole('button', { name: 'Make default' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fail();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Check the current state before you try again.',
    );
  });

  it('keeps the removal dialog open with its error', async () => {
    openPayments({ removePaymentMethod: offline });
    const sheet = await openCard('Card ending in 5678');
    fireEvent.click(sheet.getByRole('button', { name: 'Remove card' }));
    const dialog = within(
      await screen.findByRole('dialog', { name: 'Remove the card ending in 5678?' }),
    );
    fireEvent.click(dialog.getByRole('button', { name: 'Remove card' }));
    expect(await dialog.findByRole('alert')).toHaveTextContent(
      'Check the current state before you try again.',
    );
  });

  it('keeps the content, the warning and the focus while the cards are read again', async () => {
    const reads = openPayments({}, true);
    const sheet = await openCard('Card ending in 5678');
    const row = screen
      .getByText('Card ending in 5678', { selector: 'li > button *' })
      .closest('button');
    const warning = screen.getByText(/Your team is suspended/);
    reads.hold();
    fireEvent.click(sheet.getByRole('button', { name: 'Make default' }));
    const done = await screen.findByText('Your default card has changed.');
    expect(done).toHaveAttribute('role', 'status');
    expect(row).toHaveFocus();
    expect(screen.queryByText('Loading records.')).toBeNull();
    await reads.release();
    expect(await screen.findByRole('button', { name: 'Card ending in 5678, default' })).toBe(row);
    expect(row).toHaveFocus();
    expect(screen.getByText(/Your team is suspended/)).toBe(warning);
  });

  it('moves the focus to the section title after a card is removed', async () => {
    openPayments();
    const sheet = await openCard('Card ending in 5678');
    fireEvent.click(sheet.getByRole('button', { name: 'Remove card' }));
    const dialog = await screen.findByRole('dialog', { name: 'Remove the card ending in 5678?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove card' }));
    expect(await screen.findByText('Card removed.')).toHaveAttribute('role', 'status');
    await waitFor(() => expect(screen.queryByText('Card ending in 5678')).toBeNull());
    expect(screen.getByRole('heading', { name: 'Payment methods' })).toHaveFocus();
  });

  it('keeps the warning and offers a retry when the new read fails', async () => {
    let reads = 0;
    openPayments({ listPaymentMethods: () => (reads++ ? offline() : Promise.resolve([])) }, true);
    await screen.findByText('You have no saved cards.');
    fireEvent.click(screen.getByRole('button', { name: 'Save budget' }));
    await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByText(/Your team is suspended/)).toBeInTheDocument();
    expect(document.body).not.toHaveFocus();
  });

  it('keeps the warning through two failed reads until a read says otherwise', async () => {
    let reads = 0;
    openPayments(
      { listPaymentMethods: () => (reads++ % 3 ? offline() : Promise.resolve([])) },
      true,
    );
    await screen.findByText('You have no saved cards.');
    const warning = screen.getByText(/Your team is suspended/);
    fireEvent.click(screen.getByRole('button', { name: 'Save budget' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(screen.getByText('Loading records.')).toBeInTheDocument();
    expect(warning).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(warning).toBeInTheDocument();
    await screen.findByText('You have no saved cards.');
    expect(warning).toBeInTheDocument();
  });

  it('takes the warning away with another client', async () => {
    const { change } = openPayments({}, true);
    await screen.findByText(/Your team is suspended/);
    change();
    await waitFor(() => expect(screen.queryByText(/Your team is suspended/)).toBeNull());
  });

  it.each([
    ['a success', false, 'Your default card has changed.'],
    ['a failure', true, 'The result is unknown.'],
  ])('keeps %s of one card out of the sheet of another card', async (_, fails, text) => {
    let finish: () => void = () => undefined;
    openPayments({
      setDefaultPaymentMethod: () =>
        new Promise((resolve, reject) => {
          finish = () => (fails ? reject(new Error('offline')) : resolve());
        }),
    });
    const sheet = await openCard('Card ending in 5678');
    fireEvent.click(sheet.getByRole('button', { name: 'Make default' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const other = await openCard('Card ending in 4242, default');
    await act(async () => {
      finish();
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(screen.getByRole('dialog', { name: 'Card ending in 4242, default' })).toBeVisible();
    expect(other.queryByText(new RegExp(text))).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(await screen.findByText(new RegExp(text))).toBeInTheDocument();
  });

  it.each([
    ['Remove card', 'Card removed.'],
    ['Save budget', 'Budget saved.'],
  ])('"%s" keeps its success when the next read fails', async (action, text) => {
    let reads = 0;
    openPayments({
      listPaymentMethods: () =>
        reads++ ? offline() : Promise.resolve([{ id: 'b', last4: '5678', isDefault: false }]),
    });
    const sheet = await openCard('Card ending in 5678');
    if (action === 'Remove card') {
      fireEvent.click(sheet.getByRole('button', { name: action }));
      const dialog = await screen.findByRole('dialog', { name: 'Remove the card ending in 5678?' });
      fireEvent.click(within(dialog).getByRole('button', { name: action }));
    } else {
      fireEvent.keyDown(document, { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      fireEvent.click(screen.getByRole('button', { name: action }));
    }
    expect(await screen.findByText(text)).toHaveAttribute('role', 'status');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('shows the wait only on the used button and starts nothing else', async () => {
    const startCardRegistration = vi.fn(() => new Promise<string>(() => undefined));
    openPayments({ saveBudget: () => new Promise(() => undefined), startCardRegistration });
    const save = await screen.findByRole('button', { name: 'Save budget' }, { timeout: 3000 });
    const add = screen.getByRole('button', { name: 'Add a card with iyzico' });
    fireEvent.click(save);
    await waitFor(() => expect(save).toHaveClass('ant-btn-loading'));
    add.focus();
    fireEvent.click(add);
    expect(add).not.toHaveClass('ant-btn-loading');
    expect(add).toHaveAttribute('aria-disabled', 'true');
    expect(add).toBeEnabled();
    expect(add).toHaveFocus();
    expect(startCardRegistration).not.toHaveBeenCalled();

    const sheet = await openCard('Card ending in 5678');
    const remove = sheet.getByRole('button', { name: 'Remove card' });
    expect(remove).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(remove);
    expect(screen.queryByRole('dialog', { name: /^Remove the card/ })).toBeNull();
  });

  it.each([
    ['en-GB', '3,000.50', 3000.5],
    ['en-GB', '3,000', 3000],
    ['tr', '3.000', 3000],
    ['tr', '3.000,50', 3000.5],
    ['tr', '3000', 3000],
    ['tr', '3000,5', 3000.5],
  ])('in %s the typed amount "%s" is saved as %s', async (lang, text, amount) => {
    window.history.replaceState(null, '', `/_demo/billing?app=${lang}`);
    render(<BillingDemoPage />);
    const names =
      lang === 'tr'
        ? (['Bütçe uyarısı (TRY)', 'Bütçeyi kaydedin', 'Bütçe kaydedildi.'] as const)
        : (['Budget alert (TRY)', 'Save budget', 'Budget saved.'] as const);
    const field = await screen.findByLabelText(names[0], {}, { timeout: 3000 });
    fireEvent.change(field, { target: { value: text } });
    fireEvent.click(screen.getByRole('button', { name: names[1] }));
    await screen.findByText(names[2]);
    expect(window.__billingRequests).toEqual([
      { method: 'saveBudget', body: { limitTry: 5000, warningTry: amount } },
    ]);
  });

  it.each(['3.00', '1.23.4', 'abc', '-5', '10,555'])(
    'in Turkish the text "%s" is not saved and its field says why',
    async (text) => {
      window.history.replaceState(null, '', '/_demo/billing?app=tr');
      render(<BillingDemoPage />);
      const field = await screen.findByLabelText('Harcama sınırı (TRY)', {}, { timeout: 3000 });
      fireEvent.change(field, { target: { value: text } });
      fireEvent.click(screen.getByRole('button', { name: 'Bütçeyi kaydedin' }));
      await waitFor(() => expect(field).toHaveAttribute('aria-invalid', 'true'));
      expect(field).toHaveAccessibleDescription(/^Harcama sınırı \(TRY\) alanı/);
      expect(field).toHaveFocus();
      expect(field).toHaveValue(text);
      expect(screen.getByLabelText('Bütçe uyarısı (TRY)')).not.toHaveAttribute('aria-invalid');
      expect(window.__billingRequests ?? []).toEqual([]);
    },
  );

  it('takes the old error and the old success away when a field changes', async () => {
    openPayments();
    const warning = await screen.findByLabelText('Budget alert (TRY)', {}, { timeout: 3000 });
    const limit = screen.getByLabelText('Spending limit (TRY)');
    const save = screen.getByRole('button', { name: 'Save budget' });
    fireEvent.change(warning, { target: { value: '6000' } });
    fireEvent.click(save);
    await waitFor(() => expect(warning).toHaveAttribute('aria-invalid', 'true'));
    // The error compares both amounts, so a new limit clears it too.
    fireEvent.change(limit, { target: { value: '7000' } });
    expect(warning).not.toHaveAttribute('aria-invalid');
    fireEvent.click(save);
    await screen.findByText('Budget saved.');
    fireEvent.change(warning, { target: { value: '10' } });
    expect(screen.queryByText('Budget saved.')).toBeNull();
  });

  it('keeps the typed budget and shows the current cards after an unknown result', async () => {
    let cards = [
      { id: 'a', last4: '4242', isDefault: true },
      { id: 'b', last4: '5678', isDefault: false },
    ];
    openPayments({
      listPaymentMethods: () => Promise.resolve(cards),
      // The server did the work, but its answer was lost.
      setDefaultPaymentMethod: (id) => {
        cards = cards.map((card) => ({ ...card, isDefault: card.id === id }));
        return offline();
      },
    });
    const field = await screen.findByLabelText('Budget alert (TRY)', {}, { timeout: 3000 });
    fireEvent.change(field, { target: { value: '1234' } });
    const sheet = await openCard('Card ending in 5678');
    fireEvent.click(sheet.getByRole('button', { name: 'Make default' }));
    fireEvent.click(await sheet.findByRole('button', { name: 'Show the current state' }));
    const row = await screen.findByRole('button', { name: 'Card ending in 5678, default' });
    expect(await screen.findByText('This is the current state.')).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(row).toHaveFocus();
    expect(field).toBeInTheDocument();
    expect(field).toHaveValue('1,234.00');
  });

  it('keeps the focus in the form when its unknown result is checked', async () => {
    openPayments({ saveBudget: offline });
    const save = await screen.findByRole('button', { name: 'Save budget' }, { timeout: 3000 });
    fireEvent.click(save);
    fireEvent.click(await screen.findByRole('button', { name: 'Show the current state' }));
    expect(await screen.findByText('This is the current state.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(save).toHaveFocus();
  });

  it('shows that a card opens, but not a consent', async () => {
    openBilling();
    const row = await screen.findByRole(
      'button',
      { name: 'Card ending in 5678' },
      { timeout: 3000 },
    );
    expect(row.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(
      screen.getByText('Terms of use, version 1').closest('li')?.querySelector('svg'),
    ).toBeNull();
  });

  it('ties a budget error to its field and explains an empty field', async () => {
    openPayments();
    const warning = await screen.findByLabelText('Budget alert (TRY)', {}, { timeout: 3000 });
    const limit = screen.getByLabelText('Spending limit (TRY)');
    const save = screen.getByRole('button', { name: 'Save budget' });
    fireEvent.change(warning, { target: { value: '6000' } });
    fireEvent.click(save);
    await waitFor(() => expect(warning).toHaveAttribute('aria-invalid', 'true'));
    expect(warning).toHaveAccessibleDescription(
      'The alert amount cannot be more than the spending limit.',
    );
    expect(warning).toHaveFocus();
    expect(limit).not.toHaveAttribute('aria-invalid');

    fireEvent.change(limit, { target: { value: '' } });
    fireEvent.click(save);
    await waitFor(() =>
      expect(limit).toHaveAccessibleDescription('Enter an amount of zero or more.'),
    );
    expect(limit).toHaveFocus();
    expect(warning).not.toHaveAttribute('aria-invalid');
  });

  it('says next to the button what to do when the card page does not open', async () => {
    openPayments();
    const add = await screen.findByRole(
      'button',
      { name: 'Add a card with iyzico' },
      { timeout: 3000 },
    );
    fireEvent.click(add);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Use the same button again');
    expect(alert.parentElement).toContainElement(add);
  });

  it('puts the other parts next to the payment methods, not inside them', async () => {
    openPayments();
    await screen.findByRole('button', { name: 'Save budget' }, { timeout: 3000 });
    const methods = screen.getByRole('region', { name: 'Payment methods' });
    for (const name of ['Credit balance', 'Spending limit and budget alert', 'Consent history'])
      expect(methods).not.toContainElement(screen.getByRole('region', { name }));
    expect(within(methods).getByText('Bank transfer and EFT')).toBeInTheDocument();
  });

  it('gives the spending limit its own heading', async () => {
    openPayments();
    const section = await screen.findByRole(
      'region',
      { name: 'Spending limit and budget alert' },
      { timeout: 3000 },
    );
    expect(within(section).getByRole('button', { name: 'Save budget' })).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Credit balance' })).queryByRole('button'),
    ).toBeNull();
  });
});
