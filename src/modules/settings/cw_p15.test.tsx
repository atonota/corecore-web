import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { closedPurposes, type ApiClient } from '@/api/client';
import ProductPage from '@/auth/product/ProductPage';
import { PRODUCT_TAGS } from '@/app/locale/language';
import messages from './consent.json';

const record = {
  consent_id: 'visitor_preference_12345',
  purposes: closedPurposes,
  has_record: false,
  withdrawn_at: null,
  updated_at: null,
};
afterEach(() => localStorage.removeItem('consent.visitor.id'));

it('reopens a rejected visitor choice and sends its id for withdrawal', async () => {
  const user = userEvent.setup();
  const saved = { ...record, has_record: true };
  const request = vi
    .fn<ApiClient['consent']>()
    .mockResolvedValueOnce(record)
    .mockResolvedValue(saved);
  const page = render(<ProductPage consent={request} />);
  const reject = screen.getByRole('button', { name: 'Reddet' });
  await waitFor(() => expect(reject).toBeEnabled());
  await user.click(reject);
  expect(await screen.findByText(messages['tr-TR'].saved)).toBeVisible();
  expect(request).toHaveBeenCalledWith(closedPurposes, record.consent_id);
  page.unmount();
  render(<ProductPage consent={request} />);
  await user.click(await screen.findByRole('button', { name: 'Rızamı geri al' }));
  expect(request).toHaveBeenCalledWith('read', record.consent_id, expect.any(AbortSignal));
  expect(request).toHaveBeenCalledWith('withdraw', record.consent_id);
});

it('keeps choices editable if the server does not confirm acceptance', async () => {
  const request = vi.fn<ApiClient['consent']>().mockResolvedValue(record);
  const user = userEvent.setup();
  render(<ProductPage consent={request} />);
  const accept = screen.getByRole('button', { name: 'Kabul et' });
  await waitFor(() => expect(accept).toBeEnabled());
  await user.click(accept);
  expect(await screen.findByRole('alert')).toHaveTextContent(messages['tr-TR'].error);
  expect(accept).toBeEnabled();
  expect(request).toHaveBeenCalledWith(
    {
      performance: true,
      product_analytics: true,
      advertising_measurement: true,
      personalization: true,
    },
    record.consent_id,
  );
});

it('provides every consent label for every public locale', () => {
  for (const tag of Object.values(PRODUCT_TAGS)) {
    expect(Object.keys(messages[tag]).sort()).toEqual(Object.keys(messages['tr-TR']).sort());
    expect(Object.values(messages[tag]).every((label) => label.trim())).toBe(true);
  }
});
