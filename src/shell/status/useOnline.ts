import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

const read = () => navigator.onLine;
// The server render has no connection state. It assumes a connection; the browser corrects it.
const readOnServer = () => true;

/**
 * The browser's connection state. `false` means the browser has no network.
 * `true` does not prove the server answers. Request errors still show their own message.
 */
export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, read, readOnServer);
}
