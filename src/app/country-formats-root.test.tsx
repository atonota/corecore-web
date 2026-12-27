import { render, screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';

import { createPlatformSession } from '@/auth';
import { SAMPLE_CSRF_TOKEN, sampleBootstrap } from '@/mocks/fixtures';
import { resetMockState } from '@/mocks/handlers';
import { mockServer } from '@/mocks/node';

import { useFormat } from './locale';
import { Root } from './Root';

vi.mock('./App', () => {
  function Amount() {
    return <output aria-label="Tutar">{useFormat().currency(1234.5)}</output>;
  }
  return { AppContent: Amount };
});

const SITE = 'https://kiraci.example.test';

beforeAll(() => mockServer.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  mockServer.resetHandlers();
  resetMockState();
  vi.restoreAllMocks();
});
afterAll(() => mockServer.close());

it.each([
  ['ülke biçimi varsa', { number_format: '#.###,##', currency: 'BRL' }, '€1.234,50'],
  ['formats yoksa region ile', undefined, '€1.234,50', 'DE'],
  ['ikisi de yoksa bugünkü gibi', undefined, '€1,234.50', ''],
  ['eski sunucuda', undefined, '€1,234.50'],
])(
  '%s ekrandaki tutar doğru yazılır; para birimi işlemindir',
  async (_name, formats, shown, region?: string) => {
    const platform = createPlatformSession({
      env: { VITE_SITE_URL: SITE },
      origin: SITE,
      document,
      navigate: vi.fn(),
      currentPath: () => '/',
      csrfToken: SAMPLE_CSRF_TOKEN,
    });
    const boot = {
      ...sampleBootstrap,
      user: { ...sampleBootstrap.user, language: 'en' },
      formatting: { ...sampleBootstrap.formatting, currency: 'EUR' },
      ...((formats || region !== undefined) && { locale: { formats, region } }),
    };
    vi.spyOn(platform.api, 'getBootstrap').mockResolvedValue(
      boot as unknown as typeof sampleBootstrap,
    );
    render(<Root session={platform} engines={false} />);
    await waitFor(() =>
      expect(screen.getByRole('status', { name: 'Tutar' })).toHaveTextContent(shown),
    );
  },
);
