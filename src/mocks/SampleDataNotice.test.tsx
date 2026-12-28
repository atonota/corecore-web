import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';

import { SampleDataNotice } from './SampleDataNotice';

afterEach(() => document.documentElement.removeAttribute('lang'));

test('the notice follows the page language without a reload', async () => {
  document.documentElement.lang = 'en-GB';
  render(<SampleDataNotice />);
  expect(screen.getByRole('status')).toHaveTextContent(
    'Sample data. This screen is not connected to the real server.',
  );
  await act(async () => {
    document.documentElement.lang = 'tr-TR';
    await Promise.resolve();
  });
  expect(screen.getByRole('status')).toHaveTextContent(
    'Örnek veri. Bu ekran gerçek sunucuya bağlı değil.',
  );
});
