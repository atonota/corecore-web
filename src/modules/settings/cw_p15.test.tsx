import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { closedPurposes, type ApiClient } from '@/api/client';
import ProductPage from '@/auth/product/ProductPage';
import { PRODUCT_TAGS } from '@/app/locale/language';
import { CONSENT_STORAGE_KEY, readConsent, saveConsent } from '@/analytics';
import messages from './consent.json';

const record = {
  consent_id: 'visitor_preference_12345',
  purposes: closedPurposes,
  has_record: false,
  withdrawn_at: null,
  updated_at: null,
};
afterEach(() => {
  localStorage.removeItem('consent.visitor.id');
  localStorage.removeItem(CONSENT_STORAGE_KEY);
});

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

it.each(['Reddet', 'Rızamı geri al'])(
  '"%s" also stops the measurement vendors allowed in this browser',
  async (name) => {
    saveConsent({ ga4: true, criteo: true });
    const saved = { ...record, has_record: true };
    const request = vi
      .fn<ApiClient['consent']>()
      .mockResolvedValueOnce(name === 'Reddet' ? record : saved)
      .mockResolvedValue(saved);
    localStorage.setItem('consent.visitor.id', record.consent_id);
    render(<ProductPage consent={request} />);
    const button = await screen.findByRole('button', { name });
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.setup().click(button);
    expect(readConsent()).toMatchObject({ ga4: false, criteo: false });
  },
);

it('stops the vendors even if the server does not confirm the withdrawal', async () => {
  saveConsent({ ga4: true });
  const request = vi
    .fn<ApiClient['consent']>()
    .mockResolvedValueOnce({ ...record, has_record: true })
    .mockRejectedValue(new Error('offline'));
  render(<ProductPage consent={request} />);
  await userEvent.setup().click(await screen.findByRole('button', { name: 'Rızamı geri al' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(messages['tr-TR'].error);
  expect(readConsent().ga4).toBe(false);
});

it('accepting the purposes does not allow a vendor by itself', async () => {
  const saved = { ...record, has_record: true, purposes: { ...closedPurposes } };
  for (const key of Object.keys(saved.purposes))
    saved.purposes[key as keyof typeof closedPurposes] = true;
  const request = vi
    .fn<ApiClient['consent']>()
    .mockResolvedValueOnce(record)
    .mockResolvedValue(saved);
  render(<ProductPage consent={request} />);
  const accept = screen.getByRole('button', { name: 'Kabul et' });
  await waitFor(() => expect(accept).toBeEnabled());
  await userEvent.setup().click(accept);
  expect(await screen.findByText(messages['tr-TR'].saved)).toBeVisible();
  expect(readConsent()).toEqual({});
});

it('stops the vendors if the person withdrew on another device', async () => {
  saveConsent({ ga4: true, 'meta-pixel': true });
  const request = vi.fn<ApiClient['consent']>().mockResolvedValue({
    ...record,
    has_record: true,
    withdrawn_at: '2026-12-28T09:00:00Z',
  });
  render(<ProductPage consent={request} />);
  await waitFor(() => expect(readConsent()).toMatchObject({ ga4: false, 'meta-pixel': false }));
  expect(request).toHaveBeenCalledTimes(1);
});

it('still sends the refusal if the browser does not allow storage', async () => {
  saveConsent({ ga4: true });
  const user = userEvent.setup();
  const request = vi.fn<ApiClient['consent']>().mockResolvedValue(record);
  render(<ProductPage consent={request} />);
  const reject = screen.getByRole('button', { name: 'Reddet' });
  await waitFor(() => expect(reject).toBeEnabled());
  const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('blocked', 'QuotaExceededError');
  });
  try {
    await user.click(reject);
    await waitFor(() => expect(request).toHaveBeenCalledWith(closedPurposes, record.consent_id));
    expect(reject).toBeEnabled();
    expect(readConsent().ga4).not.toBe(true);
  } finally {
    blocked.mockRestore();
  }
});
