import { X } from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';

import { useMessage } from '@/app/locale';
import { Switch } from '@/components/controls/Switch';

import {
  currentPush,
  disablePush,
  pendingRemoval,
  enablePush,
  type ActivePush,
  type PushService,
} from './push';

interface Props {
  service: PushService | undefined;
  onClose: () => void;
}

export default function PushSettings({ service, onClose }: Props) {
  const m = useMessage();
  const dialog = useRef<HTMLDialogElement>(null);
  const [active, setActive] = useState<ActivePush | null>(null);
  const [remaining, setRemaining] = useState<string[]>([]);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const [denied, setDenied] = useState(
    typeof Notification !== 'undefined' && Notification.permission === 'denied',
  );
  const install =
    'standalone' in navigator &&
    navigator.maxTouchPoints > 0 &&
    !navigator.standalone &&
    !matchMedia('(display-mode: standalone)').matches;
  const supported =
    typeof Notification !== 'undefined' &&
    typeof PushManager !== 'undefined' &&
    !!navigator.serviceWorker;
  useEffect(() => {
    dialog.current?.showModal();
    if (!supported || !service) return;
    const pending = pendingRemoval(service);
    let mounted = true;
    if (pending) {
      void Promise.resolve(pending.running).then(() => {
        if (!mounted) return;
        setActive(pending.remaining.size ? pending.active : null);
        setRemaining([...pending.remaining]);
        setBusy(false);
      });
      return () => {
        mounted = false;
      };
    }
    currentPush()
      .then(
        (value) => {
          if (mounted) setActive(value);
        },
        () => {
          if (mounted) setFailed(true);
        },
      )
      .finally(() => {
        if (mounted) setBusy(false);
      });
    return () => {
      mounted = false;
    };
  }, [service, supported]);

  async function change() {
    if (!service || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      if (active) {
        await disablePush(service, active);
        const pending = pendingRemoval(service);
        setRemaining(pending ? [...pending.remaining] : []);
        if (!pending) setActive(null);
        return;
      }
      const permission =
        Notification.permission === 'default'
          ? await Notification.requestPermission()
          : Notification.permission;
      if (permission === 'denied') setDenied(true);
      if (permission === 'granted') setActive(await enablePush(service, m('shell.status.title')));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  const reason = install
    ? m('shell.status.install')
    : denied
      ? m('shell.status.denied')
      : !supported
        ? m('shell.status.unsupported')
        : !service
          ? m('shell.status.unavailable')
          : '';
  return (
    <dialog
      ref={dialog}
      className="shell-push-dialog"
      aria-labelledby="push-heading"
      onClose={onClose}
    >
      <header>
        <strong id="push-heading">{m('shell.status.settings')}</strong>
        <button
          type="button"
          className="shell-iconbtn"
          aria-label={m('shell.status.close')}
          onClick={() => dialog.current?.close()}
        >
          <X aria-hidden="true" />
        </button>
      </header>
      <label>
        <span>{m('shell.status.push')}</span>
        <Switch
          aria-label={m('shell.status.push')}
          aria-describedby="push-status"
          checked={!!active && (!remaining.length || remaining.includes('browser'))}
          disabled={busy || remaining.length > 0 || (!active && !!reason)}
          onChange={change}
        />
      </label>
      <p role="status" id="push-status">
        {remaining.length
          ? [
              remaining.includes('server')
                ? m('shell.status.serverFailed')
                : m('shell.status.serverRemoved'),
              remaining.includes('browser')
                ? m('shell.status.browserFailed')
                : m('shell.status.browserRemoved'),
              remaining.includes('worker') ? m('shell.status.workerFailed') : '',
            ].join(' ')
          : failed
            ? m('shell.status.failed')
            : reason}
      </p>
      {remaining.length > 0 && (
        <button
          className="shell-iconbtn shell-push-retry"
          type="button"
          disabled={busy}
          onClick={change}
        >
          {m('shell.status.retry')}
        </button>
      )}
    </dialog>
  );
}
