import { fireEvent, render, screen } from '@testing-library/react';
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
  const view = openProduct('/en-gb/');
  await screen.findByText(messages.en.lead, {}, { timeout: 4000 });
  expect(document.documentElement.lang).toBe('en-GB');
  const links = Array.from(document.head.querySelectorAll<HTMLLinkElement>('link[hreflang]'));
  expect(Object.fromEntries(links.map((link) => [link.hreflang, link.href]))).toEqual({
    'tr-TR': location.origin + '/tr/',
    'en-GB': location.origin + '/en-gb/',
    'x-default': location.origin + '/en-gb/',
  });
  expect(links).toHaveLength(3);
  expect(document.head.querySelector<HTMLLinkElement>('link[rel=canonical]')?.href).toBe(
    location.origin + '/en-gb/',
  );
  view.unmount();
  expect(document.head.querySelector('link[hreflang],link[rel=canonical]')).toBeNull();
});

it('offers only the two product languages in the switch', async () => {
  openProduct('/tr/');
  await screen.findByText(messages.tr.lead, {}, { timeout: 4000 });
  fireEvent.mouseDown(screen.getByRole('combobox'));
  await screen.findByText('English (UK)', { selector: '.ant-select-item-option-content' });
  const names = Array.from(document.querySelectorAll('.ant-select-item-option-content'));
  expect(names.map((item) => item.textContent)).toEqual(['English (UK)', 'Türkçe']);
});

it.each([
  ['en-US', ['English (UK)']],
  ['de-DE', []],
])('a %s browser on the Turkish page is offered %j', async (language, names) => {
  vi.spyOn(navigator, 'language', 'get').mockReturnValue(language);
  openProduct('/tr/');
  await screen.findByText(messages.tr.lead, {}, { timeout: 4000 });
  const links = Array.from(document.querySelectorAll('.product-suggestion a'));
  expect(links.map((link) => link.textContent)).toEqual(names);
});
