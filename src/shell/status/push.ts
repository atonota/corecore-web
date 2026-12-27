import type { ShellNotificationData } from '../view-data';

export type PushService = NonNullable<ShellNotificationData['push']>;
export interface ActivePush {
  registration: ServiceWorkerRegistration;
  subscription: PushSubscription;
}

const panel = new URL(import.meta.env.BASE_URL, location.origin);
const worker = new URL('panel-push.js', panel);
const scope =
  import.meta.env.MODE === 'e2e' || import.meta.env.DEV || import.meta.env.VITE_API_MOCKS === 'on'
    ? new URL('panel-push/', panel)
    : panel;

export async function currentPush(): Promise<ActivePush | null> {
  const registrations = await navigator.serviceWorker.getRegistrations();
  const registration = registrations.find(
    (r) =>
      r.scope === scope.href &&
      r.active &&
      new URL(r.active.scriptURL).pathname === worker.pathname,
  );
  if (!registration) return null;
  const subscription = await registration.pushManager.getSubscription();
  return subscription ? { registration, subscription } : null;
}

async function activated(registration: ServiceWorkerRegistration) {
  const sw = registration.active ?? registration.waiting ?? registration.installing;
  if (!sw) throw new Error('Missing push worker');
  if (sw.state === 'activated') return;
  await new Promise<void>((resolve, reject) => {
    const check = () => {
      if (sw.state !== 'activated' && sw.state !== 'redundant') return;
      sw.removeEventListener('statechange', check);
      if (sw.state === 'activated') resolve();
      else reject(new Error('Push worker failed'));
    };
    sw.addEventListener('statechange', check);
    check();
  });
}

export async function enablePush(service: PushService, title: string): Promise<ActivePush> {
  const url = new URL(worker);
  url.searchParams.set('title', title);
  const registration = await navigator.serviceWorker.register(url.href, { scope: scope.href });
  let subscription;
  try {
    await activated(registration);
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: service.applicationServerKey,
    });
    await service.save(subscription);
    return { registration, subscription };
  } catch (error) {
    try {
      await subscription?.unsubscribe();
    } finally {
      await registration.unregister();
    }
    throw error;
  }
}

type RemovalStep = 'server' | 'browser' | 'worker';
interface Removal {
  active: ActivePush;
  remaining: Set<RemovalStep>;
  running: Promise<void> | null;
}

// Keep retry details in memory for this service only, including across dialog reopenings.
const removals = new WeakMap<PushService, Removal>();

export function pendingRemoval(service: PushService) {
  return removals.get(service);
}

export async function disablePush(service: PushService, active: ActivePush) {
  const removal: Removal = removals.get(service) ?? {
    active,
    remaining: new Set(['server', 'browser', 'worker']),
    running: null,
  };
  if (removal.running) return removal.running;
  removals.set(service, removal);
  removal.running = removeRemaining(service, removal);
  await removal.running;
  removal.running = null;
  if (!removal.remaining.size) removals.delete(service);
}

async function removeRemaining(service: PushService, removal: Removal) {
  const { subscription, registration } = removal.active;
  const actions = {
    server: () => service.remove(subscription),
    browser: () => subscription.unsubscribe(),
    worker: () => registration.unregister(),
  };
  for (const step of removal.remaining) {
    try {
      await actions[step]();
      removal.remaining.delete(step);
    } catch {
      // Continue local cleanup even if the server is unavailable.
    }
  }
}
