import { Bell } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';

import { useFormat, useLanguage } from '@/app/locale';

import { useViewData } from '../view-data';
import { statusMessages } from './statusMessages';

/** The badge shows at most this number. The name always says the exact count. */
const BADGE_MAX = 99;

/**
 * Unread notification counter of the shell (G-93).
 * The count comes from the server. The server counts only the user's own notifications.
 * With no connection, no unread notification or a failed request, the counter is hidden. No made-up number is shown.
 * The counter reloads when the connection returns.
 */
export function UnreadNotifications() {
  const notifications = useViewData()?.notifications;
  const format = useFormat();
  const language = useLanguage();
  const [count, setCount] = useState<number | null>(null);
  // Each `online` event starts a new read. The count may have changed while the connection was down.
  const [round, setRound] = useState(0);
  useEffect(() => {
    const again = () => setRound((n) => n + 1);
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, []);

  useEffect(() => {
    if (!notifications) return undefined;
    const ctrl = new AbortController();
    notifications.loadUnreadCount(ctrl.signal).then(
      (value) => {
        if (!ctrl.signal.aborted) setCount(value);
      },
      () => {
        if (!ctrl.signal.aborted) setCount(null);
      },
    );
    return () => ctrl.abort();
  }, [notifications, round]);

  if (!notifications || count === null || count <= 0) return null;
  const shown = format.number(count);
  const label =
    language === 'en'
      ? statusMessages.en.unread(shown, count === 1)
      : statusMessages.tr.unread(shown);
  const badge = count > BADGE_MAX ? `${format.number(BADGE_MAX)}+` : shown;
  return (
    <span className="shell-notif" role="img" aria-label={label}>
      <Bell aria-hidden="true" />
      <span className="shell-notif-count" aria-hidden="true">
        {badge}
      </span>
    </span>
  );
}
