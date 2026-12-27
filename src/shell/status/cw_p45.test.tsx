import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ViewDataProvider } from '../view-data';
import { UnreadNotifications } from './UnreadNotifications';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function open(permission = 'granted') {
  const requestPermission = vi.fn().mockResolvedValue(permission);
  vi.stubGlobal('Notification', { permission: 'default', requestPermission });
  vi.stubGlobal('PushManager', Object);
  const unsubscribe = vi.fn().mockResolvedValue(true);
  const subscription = { unsubscribe };
  const subscribe = vi.fn().mockResolvedValue(subscription);
  const unregister = vi.fn().mockResolvedValue(true);
  const register = vi
    .fn()
    .mockResolvedValue({ active: { state: 'activated' }, pushManager: { subscribe }, unregister });
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { register, getRegistrations: async () => [] },
  });
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  const push = { applicationServerKey: 'test-key', save: vi.fn(), remove: vi.fn() };
  render(
    <ViewDataProvider value={{ notifications: { loadUnreadCount: async () => 0, push } }}>
      <UnreadNotifications />
    </ViewDataProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Notification settings' }));
  const toggle = await screen.findByRole('switch', {}, { timeout: 5000 });
  await waitFor(() => expect(toggle).toBeEnabled());
  expect(toggle).toHaveAttribute('aria-checked', 'false');
  expect(requestPermission).not.toHaveBeenCalled();
  expect(register).not.toHaveBeenCalled();
  return {
    toggle,
    requestPermission,
    register,
    subscribe,
    subscription,
    push,
    unsubscribe,
    unregister,
  };
}

it('saves only after opt-in and removes both subscription and worker on opt-out', async () => {
  const x = await open();
  fireEvent.click(x.toggle);
  await waitFor(() => expect(x.toggle).toHaveAttribute('aria-checked', 'true'));
  expect(x.requestPermission).toHaveBeenCalledOnce();
  expect(x.subscribe).toHaveBeenCalledWith({
    userVisibleOnly: true,
    applicationServerKey: 'test-key',
  });
  expect(x.push.save).toHaveBeenCalledWith(x.subscription);
  fireEvent.click(x.toggle);
  await waitFor(() => expect(x.unregister).toHaveBeenCalledOnce());
  expect(x.push.remove).toHaveBeenCalledWith(x.subscription);
  expect(x.unsubscribe).toHaveBeenCalledOnce();
});
it('keeps permission denial visible without asking again', async () => {
  const x = await open('denied');
  fireEvent.click(x.toggle);
  await screen.findByText(/permission was denied/i);
  expect(x.toggle).toBeDisabled();
  expect(x.requestPermission).toHaveBeenCalledOnce();
  expect(x.register).not.toHaveBeenCalled();
});

it('rolls back the browser subscription if the service refuses it', async () => {
  const x = await open();
  x.push.save.mockRejectedValueOnce(new Error('Unavailable'));
  fireEvent.click(x.toggle);
  await screen.findByText(/could not update notifications/i);
  expect(x.unsubscribe).toHaveBeenCalledOnce();
  expect(x.unregister).toHaveBeenCalledOnce();
  expect(x.toggle).toHaveAttribute('aria-checked', 'false');
});

it.each(['remove', 'unsubscribe', 'unregister'] as const)(
  'retries only failed %s without subscribing again',
  async (step) => {
    const x = await open();
    const actions = { remove: x.push.remove, unsubscribe: x.unsubscribe, unregister: x.unregister };
    actions[step].mockRejectedValueOnce(new Error('Unavailable'));
    fireEvent.click(x.toggle);
    await waitFor(() => expect(x.toggle).toBeChecked());
    fireEvent.click(x.toggle);
    const retry = await screen.findByRole('button', { name: 'Retry removal' });
    expect(x.toggle).toBeDisabled();
    fireEvent.click(retry);
    await waitFor(() => expect(retry).not.toBeInTheDocument());
    expect(x.toggle).not.toBeChecked();
    for (const [key, action] of Object.entries(actions))
      expect(action).toHaveBeenCalledTimes(key === step ? 2 : 1);
    expect(x.subscribe).toHaveBeenCalledOnce();
    expect(x.push.save).toHaveBeenCalledOnce();
  },
);
