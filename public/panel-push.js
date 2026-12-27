/* global self */
const script = new URL(self.location.href);
const panel = new URL('./', script);

self.addEventListener('push', (event) => {
  let record;
  try {
    record = event.data?.json()?.record;
  } catch {
    // An unreadable payload still gets a generic notification.
  }
  const valid =
    Array.isArray(record) &&
    record.length === 3 &&
    record.every(
      (value) =>
        typeof value === 'string' && value && !['.', '..'].includes(value) && !/[\\/]/.test(value),
    );
  const target = valid ? new URL(record.map(encodeURIComponent).join('/'), panel) : panel;
  event.waitUntil(
    self.registration.showNotification(script.searchParams.get('title'), { data: target.href }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data, panel);
  if (target.href.startsWith(panel.href)) event.waitUntil(self.clients.openWindow(target.href));
});
