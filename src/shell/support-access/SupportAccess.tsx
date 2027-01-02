// CW-P40: the support access band and the open session indicator.
//
// The band shows a pending support request at the top of the page: operator, scope, reason and
// duration, with equal `Approve` and `Decline` buttons. Nothing is shared before the user
// approves. While a session is open the indicator stays at the top of the page with the time left
// and an `End session` button that always calls `revoke_access`. If the connection drops, the
// share stops at once. Sharing resumes only after the server confirms the consent again.
//
// The band is not a dialog: it does not trap focus, and the shell subtracts its height
// (`--share-bar-h`), so it never covers the page content.
import { Button } from 'antd';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { useMessage } from '@/app/locale';

import type { SupportSession } from '../screen-share/session';
import { SupportAccessError, type SupportAccessClient } from './client';
import {
  APPROVAL_HOURS,
  firstActive,
  firstPending,
  remainingMs,
  remainingParts,
  scopeKey,
  type SupportRequest,
} from './model';
import './support-access.css';

/** How often the list is read again. The server allows 120 reads per user per hour. */
export const LIST_INTERVAL_MS = 60_000;
/** How often the time left is redrawn. */
export const TICK_MS = 15_000;

const DECLINED_KEY = 'cw.support-access.declined';

export interface SupportAccessProps {
  client: SupportAccessClient;
  /** The screen share session (CW-P41). Absent while the share setting is off. */
  session?: SupportSession | null | undefined;
  /** Called when this component starts the share. The share's own band then stays hidden. */
  onDrive?: (() => void) | undefined;
}

type Notice = 'declined' | 'ended' | 'offline' | null;
type ActionNotice = Exclude<Notice, 'offline'>;

function readDeclined(): Set<string> {
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(DECLINED_KEY) ?? '[]');
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

function writeDeclined(names: ReadonlySet<string>) {
  try {
    sessionStorage.setItem(DECLINED_KEY, JSON.stringify([...names]));
  } catch {
    // Storage may be closed. The decline still holds for this page.
  }
}

/** After the band or the indicator closes, focus goes to the main content, not to the body. */
function focusMain() {
  const main = document.getElementById('main');
  if (!main) return;
  if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
  main.focus({ preventScroll: true });
}

export default function SupportAccess({ client, session, onDrive }: SupportAccessProps) {
  const m = useMessage();
  const [requests, setRequests] = useState<SupportRequest[]>([]);
  // False until the server confirms the list, and again after the connection drops.
  const [confirmed, setConfirmed] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [declined, setDeclined] = useState(readDeclined);
  // Requests the user ended in this page. They never share again, even if revoke failed.
  const [ended, setEnded] = useState<ReadonlySet<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState<ActionNotice>(null);
  const [now, setNow] = useState(() => Date.now());
  const drivenRef = useRef(false);
  const sessionRef = useRef(session);
  const onDriveRef = useRef(onDrive);
  useLayoutEffect(() => {
    sessionRef.current = session;
    onDriveRef.current = onDrive;
  });

  /** Stops the share now. No render runs between the call and the stop. */
  const stopShare = useCallback(() => {
    if (!drivenRef.current) return;
    drivenRef.current = false;
    sessionRef.current?.end();
  }, []);

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const page = await client.listOpen(signal);
        if (signal?.aborted) return;
        setRequests(page.requests);
        setConfirmed(true);
        setNow(Date.now());
      } catch (error) {
        if (signal?.aborted) return;
        if (error instanceof SupportAccessError) {
          // The server refused: not the team owner, or no permission. Nothing is shown.
          stopShare();
          setRequests([]);
          return;
        }
        // No answer: the connection is gone. The share stops until the server answers again.
        stopShare();
        setConfirmed(false);
      }
    },
    [client, stopShare],
  );

  useEffect(() => {
    const controller = new AbortController();
    // The first read runs after this effect, so no state changes inside the effect body.
    void Promise.resolve().then(() => refresh(controller.signal));
    const timer = window.setInterval(() => void refresh(controller.signal), LIST_INTERVAL_MS);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [refresh]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), TICK_MS);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const goOffline = () => {
      stopShare();
      setOnline(false);
      setConfirmed(false);
    };
    const goOnline = () => {
      setOnline(true);
      void refresh();
    };
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, [refresh, stopShare]);

  const active = firstActive(requests, now);
  const pending = firstPending(requests, declined);
  const shouldShare =
    online && confirmed && active !== null && !active.administrator && !ended.has(active.name);

  // Starts the share only for an approved, confirmed session. Stops it when that ends.
  useLayoutEffect(() => {
    const current = sessionRef.current;
    if (!current) return;
    if (shouldShare && !drivenRef.current) {
      drivenRef.current = true;
      onDriveRef.current?.();
      current.request();
      current.approve();
    } else if (!shouldShare) {
      stopShare();
    }
  }, [shouldShare, stopShare]);

  useEffect(() => () => stopShare(), [stopShare]);

  // Focus moves to the next step's main button when the pressed button leaves the page.
  const endRef = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef<'end' | 'main' | null>(null);
  const activeName = active?.name ?? null;
  const pendingName = pending?.name ?? null;
  useEffect(() => {
    const target = moveFocus.current;
    // A disabled button cannot take focus. The effect runs again when the call settles.
    if (!target || busy) return;
    if (target === 'end' && !endRef.current) return;
    moveFocus.current = null;
    if (target === 'end') endRef.current?.focus();
    else focusMain();
  }, [activeName, pendingName, busy]);

  const approve = async (request: SupportRequest) => {
    setBusy(true);
    setFailed(false);
    setNotice(null);
    try {
      await client.approve(request.name);
      moveFocus.current = 'end';
      await refresh();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const decline = (request: SupportRequest) => {
    const next = new Set(declined).add(request.name);
    writeDeclined(next);
    moveFocus.current = active ? 'end' : 'main';
    setDeclined(next);
    setFailed(false);
    setNotice('declined');
  };

  const end = async (request: SupportRequest) => {
    stopShare();
    setEnded((last) => new Set(last).add(request.name));
    setBusy(true);
    setFailed(false);
    try {
      await client.revoke(request.name);
      moveFocus.current = 'main';
      setRequests((last) => last.filter((row) => row.name !== request.name));
      setNotice('ended');
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const visible = active !== null || pending !== null;
  const shown: Notice = !online && active ? 'offline' : notice;
  const announcement = shown ? m(`shell.support.${shown}`) : '';
  const operator = (request: SupportRequest) =>
    request.operator_name?.trim() || m('shell.support.operator');

  return (
    <>
      <p className="support-vh" role="status">
        {announcement}
      </p>
      {visible && (
        <SupportAccessFrame>
          {active && (
            <section
              className="support-indicator"
              aria-label={m('shell.support.indicator')}
              data-testid="support-indicator"
            >
              <p className="support-text">
                <span>{m('shell.support.active', { operator: operator(active) })}</span>{' '}
                <span data-testid="support-remaining">
                  {m(
                    'shell.support.remaining',
                    remainingParts(remainingMs(active.expires_at, now)),
                  )}
                </span>
                {!online && <span> {m('shell.support.offline')}</span>}
              </p>
              <div className="support-actions">
                <Button ref={endRef} disabled={busy} onClick={() => void end(active)}>
                  {m('shell.support.end')}
                </Button>
              </div>
            </section>
          )}
          {pending && (
            <section className="support-band" aria-label={m('shell.support.region')}>
              <p className="support-text support-title">
                {m('shell.support.request', { operator: operator(pending) })}
              </p>
              <dl className="support-facts">
                <div>
                  <dt>{m('shell.support.scopeLabel')}</dt>
                  <dd>{m(`shell.support.scope.${scopeKey(pending)}`)}</dd>
                </div>
                <div>
                  <dt>{m('shell.support.reasonLabel')}</dt>
                  <dd>{pending.reason}</dd>
                </div>
                <div>
                  <dt>{m('shell.support.durationLabel')}</dt>
                  <dd>{m('shell.support.duration', { hours: Number(APPROVAL_HOURS) })}</dd>
                </div>
              </dl>
              <div className="support-actions support-choice">
                <Button disabled={busy} onClick={() => void approve(pending)}>
                  {m('shell.support.approve')}
                </Button>
                <Button disabled={busy} onClick={() => decline(pending)}>
                  {m('shell.support.decline')}
                </Button>
              </div>
            </section>
          )}
          {failed && (
            <p className="support-text" role="alert">
              {m('shell.support.failed')}
            </p>
          )}
        </SupportAccessFrame>
      )}
    </>
  );
}

/** The top area. The shell subtracts its height, so the page does not grow or get covered. */
function SupportAccessFrame({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const frame = ref.current;
    const root = document.documentElement;
    if (!frame) return undefined;
    const write = () => root.style.setProperty('--share-bar-h', `${frame.offsetHeight}px`);
    write();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(write);
    observer?.observe(frame);
    return () => {
      observer?.disconnect();
      root.style.removeProperty('--share-bar-h');
    };
  }, []);
  return (
    <div ref={ref} className="support-access">
      {children}
    </div>
  );
}
