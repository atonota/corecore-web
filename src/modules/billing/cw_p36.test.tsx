import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, it, expect, vi } from 'vitest';
import BillingDemoPage from './demo/BillingDemoPage';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'clipboard');
  delete window.__billingRequests;
});

function openBilling() {
  render(<BillingDemoPage />);
  fireEvent.click(screen.getByText('English'));
}

it('CW-P36-A requires confirmation before removing the default card', async () => {
  openBilling();
  const row = within(await screen.findByRole('row', { name: /4242/ }));
  fireEvent.click(row.getByRole('button', { name: 'Remove card' }));
  const cancel = await screen.findByRole('button', { name: 'Cancel' });
  expect(window.__billingRequests ?? []).toEqual([]);
  fireEvent.click(cancel);
  expect(window.__billingRequests ?? []).toEqual([]);
  fireEvent.click(row.getByRole('button', { name: 'Remove card' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Confirm removal' }));
  await waitFor(() =>
    expect(window.__billingRequests).toEqual([{ method: 'remove_payment_method', body: 'card-a' }]),
  );
});

it('CW-P36-B copies the server reference and announces success', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  openBilling();
  fireEvent.click(await screen.findByText('Bank transfer and EFT'));
  fireEvent.click(await screen.findByText('Copy reference'));
  expect(await screen.findByText('Reference copied.')).toHaveAttribute('role', 'status');
  expect(writeText).toHaveBeenCalledWith('PRS-4821');
});

it('updates the default card and saves a valid TRY budget', async () => {
  openBilling();
  fireEvent.click(await screen.findByText('Make default'));
  await screen.findByText(/5678 Default/);
  fireEvent.change(screen.getByLabelText('Budget alert (TRY)'), { target: { value: '6000' } });
  fireEvent.click(screen.getByText('Save budget'));
  expect(window.__billingRequests).toEqual([{ method: 'set_as_default', body: 'card-b' }]);
  fireEvent.change(screen.getByLabelText('Budget alert (TRY)'), { target: { value: '3000' } });
  fireEvent.click(screen.getByText('Save budget'));
  await screen.findByText('Budget saved.');
  expect(window.__billingRequests?.at(-1)).toEqual({
    method: 'saveBudget',
    body: { limitTry: 5000, warningTry: 3000 },
  });
});
