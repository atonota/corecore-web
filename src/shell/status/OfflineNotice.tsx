import { WifiSlash } from '@phosphor-icons/react';

import { useMessage } from '@/app/locale';

import { useOnline } from './useOnline';

/**
 * Offline notice of the shell (G-93).
 * The notice appears when the connection drops and goes away when it returns.
 * `role="status"` lets screen readers announce it without interrupting the user.
 */
export function OfflineNotice() {
  const online = useOnline();
  const m = useMessage();
  if (online) return null;
  return (
    <div className="shell-hd-err shell-offline" role="status">
      <WifiSlash aria-hidden="true" />
      <span>{m('shell.status.offline')}</span>
    </div>
  );
}
