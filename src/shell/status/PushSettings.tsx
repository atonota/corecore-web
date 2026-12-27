import { X } from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';
import { Switch } from '@/components/controls/Switch';
import { currentPush, disablePush, enablePush, type ActivePush, type PushService } from './push';
import type { statusMessages } from './statusMessages';

interface Props {
  service: PushService | undefined;
  text: (typeof statusMessages)['en' | 'tr'];
  onClose: () => void;
}

export default function PushSettings({ service, text, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [active, setActive] = useState<ActivePush | null>(null);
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
    let mounted = true;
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
        try {
          await disablePush(service, active);
        } finally {
          setActive(null);
        }
        return;
      }
      const permission =
        Notification.permission === 'default'
          ? await Notification.requestPermission()
          : Notification.permission;
      if (permission === 'denied') setDenied(true);
      if (permission === 'granted') setActive(await enablePush(service, text.title));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  const reason = install
    ? text.install
    : denied
      ? text.denied
      : !supported
        ? text.unsupported
        : !service
          ? text.unavailable
          : '';
  return (
    <dialog
      ref={dialog}
      className="shell-push-dialog"
      aria-labelledby="push-heading"
      onClose={onClose}
    >
      <header>
        <strong id="push-heading">{text.settings}</strong>
        <button
          type="button"
          className="shell-iconbtn"
          aria-label={text.close}
          onClick={() => dialog.current?.close()}
        >
          <X aria-hidden="true" />
        </button>
      </header>
      <label>
        <span>{text.push}</span>
        <Switch
          aria-label={text.push}
          aria-describedby="push-status"
          checked={!!active}
          disabled={busy || (!active && !!reason)}
          onChange={change}
        />
      </label>
      <p role="status" id="push-status">
        {failed ? text.failed : reason}
      </p>
    </dialog>
  );
}
