import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Root } from '@/app/Root';
import { createPlatformSession } from '@/auth';
import messages from './messages.json';

function openProduct(pathname: string) {
  const session = createPlatformSession({
    env: { VITE_SITE_URL: location.origin },
    origin: location.origin,
    document,
    navigate: vi.fn(),
    currentPath: () => pathname,
    csrfToken: 'test',
  });
  return render(<Root session={session} engines={false} pathname={pathname} />);
}

it('serves the English product catalogue at the prefixed product URL', async () => {
  openProduct('/en-gb/atonota-login');
  expect(await screen.findByText(messages.en.lead, {}, { timeout: 4000 })).toBeVisible();
});

it('publishes reciprocal product addresses and removes them on unmount', async () => {
  const view = openProduct('/ru/');
  await screen.findByText(messages.en.lead, {}, { timeout: 4000 });
  expect(document.documentElement.lang).toBe('ru-RU');
  const links = Array.from(document.head.querySelectorAll<HTMLLinkElement>('link[hreflang]'));
  expect(new Set(links.map((link) => link.hreflang)).size).toBe(17);
  expect(links.find((link) => link.hreflang === 'ru-RU')?.href).toBe(location.origin + '/ru/');
  view.unmount();
  expect(document.head.querySelector('link[hreflang],link[rel=canonical]')).toBeNull();
});
