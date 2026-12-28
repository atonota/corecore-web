// @vitest-environment node
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it, vi } from 'vitest';

it('discards personal text and opens only a panel record', async () => {
  const handlers: Record<string, (event: unknown) => void> = {};
  const showNotification = vi.fn();
  const openWindow = vi.fn();
  runInNewContext(readFileSync('public/panel-push.js', 'utf8'), {
    URL,
    self: {
      location: { href: 'https://example.test/panel/panel-push.js?title=New%20notification' },
      registration: { showNotification },
      clients: { openWindow },
      addEventListener: (type: string, handler: (event: unknown) => void) => {
        handlers[type] = handler;
      },
    },
  });
  const waitUntil = vi.fn();
  handlers.push!({
    data: {
      json: () => ({
        title: 'Private name',
        body: 'Private message',
        record: ['sales', 'order', 'A 1'],
      }),
    },
    waitUntil,
  });
  expect(showNotification).toHaveBeenCalledWith('New notification', {
    data: 'https://example.test/panel/sales/order/A%201',
  });
  const close = vi.fn();
  handlers.notificationclick!({
    notification: { data: showNotification.mock.calls[0]![1].data, close },
    waitUntil,
  });
  expect(openWindow).toHaveBeenCalledWith('https://example.test/panel/sales/order/A%201');
  handlers.notificationclick!({ notification: { data: 'https://evil.test/', close }, waitUntil });
  expect(openWindow).toHaveBeenCalledOnce();
});
