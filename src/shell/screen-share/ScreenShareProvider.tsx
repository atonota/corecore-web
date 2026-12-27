// CW-P41: writes the masked screen state to the share channel during an approved support session.
//
// Views give their already masked state with `useScreenSharePart`. This provider adds the route
// and scroll position and writes one record per change. Nothing is written while the setting is
// off, before the user approves, or after the session ends.
import { Cursor } from '@phosphor-icons/react';
import { Button } from 'antd';
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

import { useMessage, type MessageKey } from '@/app/locale';

import type { OperatorPresence, ScreenShareChannel, SharedScreenState } from './channel';
import { type Parts, ShareContext, type ShareContextValue } from './share-context';
import type { SupportSession } from './session';
import './screen-share.css';

export interface ScreenShareProviderProps {
  /** The feature setting. Off by default; while off, nothing is shown or written. */
  enabled: boolean;
  session: SupportSession;
  /** Opens the channel when the session is approved. Called once per approved session. */
  openChannel: () => ScreenShareChannel;
  children?: ReactNode;
}

function same(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function fraction(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(1, Math.max(0, value))
    : null;
}

const HIGHLIGHT_KEY = /^[\p{L}\p{N}_. -]{1,140}$/u;

/** Accepts only a well formed presence. The channel is outside input. */
function readPresence(presence: OperatorPresence | null): OperatorPresence | null {
  if (!presence) return null;
  const x = fraction(presence.x);
  const y = fraction(presence.y);
  if (x === null || y === null) return null;
  // A highlight is a field or record name. Other text is ignored.
  const highlight =
    typeof presence.highlight === 'string' && HIGHLIGHT_KEY.test(presence.highlight)
      ? presence.highlight
      : undefined;
  return { x, y, highlight };
}

export function ScreenShareProvider({
  enabled,
  session,
  openChannel,
  children,
}: ScreenShareProviderProps) {
  const m = useMessage();
  const status = useSyncExternalStore(session.subscribe, session.status, session.status);
  const live = enabled && status === 'approved';
  const [parts, setParts] = useState<Parts>({});
  const [scroll, setScroll] = useState({ top: 0, left: 0 });
  const [operator, setOperator] = useState<OperatorPresence | null>(null);
  const channelRef = useRef<ScreenShareChannel | null>(null);
  const seqRef = useRef(0);
  // The latest `openChannel`. A new function on each render does not reopen the channel.
  const openRef = useRef(openChannel);
  useLayoutEffect(() => {
    openRef.current = openChannel;
  });

  const context = useMemo<ShareContextValue>(
    () => ({
      setPart(slot, part) {
        setParts((current) =>
          same(current[slot], part ?? undefined)
            ? current
            : { ...current, [slot]: part ?? undefined },
        );
      },
    }),
    [],
  );

  // Opens the channel for an approved session. The session listener closes it at once when the
  // session ends: no render or effect runs between `end()` and the close.
  useLayoutEffect(() => {
    if (!live) return undefined;
    const channel = openRef.current();
    channelRef.current = channel;
    seqRef.current = 0;
    const stopOperator = channel.onOperator((presence) => setOperator(readPresence(presence)));
    const close = () => {
      if (channelRef.current !== channel) return;
      channelRef.current = null;
      stopOperator();
      channel.close();
      setOperator(null);
    };
    const stopSession = session.subscribe(() => {
      if (session.status() !== 'approved') close();
    });
    return () => {
      stopSession();
      close();
    };
  }, [live, session]);

  useEffect(() => {
    if (!live) return undefined;
    // One update per frame. Only the page and the main content area are tracked; inner lists,
    // menus and text boxes do not move the shared scroll position.
    let frame = 0;
    let box: Element | null = null;
    const onScroll = (event: Event) => {
      const target = event.target;
      const page = document.scrollingElement ?? document.documentElement;
      const main = document.getElementById('main');
      if (target instanceof Element && target !== main) return;
      box = target instanceof Element ? target : page;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const current = box ?? page;
        setScroll((last) =>
          last.top === current.scrollTop && last.left === current.scrollLeft
            ? last
            : { top: current.scrollTop, left: current.scrollLeft },
        );
      });
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener('scroll', onScroll, { capture: true });
      if (frame) cancelAnimationFrame(frame);
    };
  }, [live]);

  useEffect(() => {
    const channel = channelRef.current;
    if (!live || !channel || session.status() !== 'approved') return;
    seqRef.current += 1;
    const state: SharedScreenState = {
      seq: seqRef.current,
      route: parts.list?.route ?? parts.record?.route ?? null,
      scroll,
      ...(parts.list ? { list: parts.list } : {}),
      ...(parts.record ? { record: parts.record } : {}),
    };
    channel.write(state);
  }, [live, parts, scroll, session]);

  // The "ended" band stays until the user closes it. A new request shows the band again.
  const [seenStatus, setSeenStatus] = useState(status);
  const [dismissed, setDismissed] = useState(false);
  // True once the user approved in this request. A declined request never shared anything.
  const [wasLive, setWasLive] = useState(false);
  if (seenStatus !== status) {
    setSeenStatus(status);
    setDismissed(false);
    if (status === 'approved') setWasLive(true);
    if (status === 'pending') setWasLive(false);
  }
  const mode: BarMode | null =
    !enabled || status === 'idle' || (status === 'ended' && dismissed)
      ? null
      : status === 'approved'
        ? 'live'
        : status === 'ended' && !wasLive
          ? 'declined'
          : status;
  const announcement = mode === null ? '' : barText(mode, m);

  return (
    <ShareContext.Provider value={enabled ? context : null}>
      {/* One status region stays in the page, so every change is announced. */}
      {enabled && (
        <p className="share-vh" role="status">
          {announcement}
        </p>
      )}
      {mode && (
        <SupportShareBar
          mode={mode}
          session={session}
          onDismiss={() => {
            setDismissed(true);
            focusMain();
          }}
        />
      )}
      {children}
      {live && operator && <OperatorCursor presence={operator} />}
    </ShareContext.Provider>
  );
}

type BarMode = 'pending' | 'live' | 'ended' | 'declined';

function barText(mode: BarMode, m: (key: MessageKey) => string): string {
  const keys: Record<BarMode, MessageKey> = {
    pending: 'shell.screenShare.pending',
    live: 'shell.screenShare.live',
    ended: 'shell.screenShare.ended',
    declined: 'shell.screenShare.declined',
  };
  return m(keys[mode]);
}

/** After the band closes, focus goes to the main content, not to the page body. */
function focusMain() {
  const main = document.getElementById('main');
  if (!main) return;
  if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
  main.focus({ preventScroll: true });
}

function SupportShareBar({
  mode,
  session,
  onDismiss,
}: {
  mode: BarMode;
  session: SupportSession;
  onDismiss: () => void;
}) {
  const m = useMessage();
  const barRef = useRef<HTMLElement>(null);
  const nextFocus = useRef<HTMLButtonElement>(null);
  // Set when a band button is pressed. The pressed button leaves the page, so focus moves to the
  // next step's main button instead of falling to the page body.
  const moveFocus = useRef(false);
  const press = (action: () => void) => () => {
    moveFocus.current = true;
    action();
  };
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    nextFocus.current?.focus();
  }, [mode]);

  // The band sits above the shell. The shell subtracts its height, so the page does not grow.
  useLayoutEffect(() => {
    const bar = barRef.current;
    const root = document.documentElement;
    if (!bar) return undefined;
    const write = () => root.style.setProperty('--share-bar-h', `${bar.offsetHeight}px`);
    write();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(write);
    observer?.observe(bar);
    return () => {
      observer?.disconnect();
      root.style.removeProperty('--share-bar-h');
    };
  }, []);

  return (
    <section
      ref={barRef}
      className="share-bar"
      aria-label={m('shell.screenShare.region')}
      data-mode={mode}
    >
      <p className="share-bar-text">{barText(mode, m)}</p>
      <div className="share-bar-actions">
        {mode === 'live' && (
          <Button ref={nextFocus} onClick={press(() => session.end())}>
            {m('shell.screenShare.end')}
          </Button>
        )}
        {mode === 'pending' && (
          <>
            <Button type="primary" onClick={press(() => session.approve())}>
              {m('shell.screenShare.approve')}
            </Button>
            <Button onClick={press(() => session.end())}>{m('shell.screenShare.decline')}</Button>
          </>
        )}
        {(mode === 'ended' || mode === 'declined') && (
          <Button ref={nextFocus} onClick={onDismiss}>
            {m('shell.screenShare.dismiss')}
          </Button>
        )}
      </div>
    </section>
  );
}

function findTarget(key: string): Element | null {
  const value = CSS.escape(key);
  return document.querySelector(`[data-fieldname="${value}"], [data-row-key="${value}"]`);
}

function OperatorCursor({ presence }: { presence: OperatorPresence }) {
  const m = useMessage();
  const [measured, setMeasured] = useState<{ key: string; rect: DOMRect | null } | null>(null);
  const { highlight } = presence;
  const rect = highlight && measured?.key === highlight ? measured.rect : null;
  useLayoutEffect(() => {
    if (!highlight) return undefined;
    const measure = () =>
      setMeasured({ key: highlight, rect: findTarget(highlight)?.getBoundingClientRect() ?? null });
    measure();
    window.addEventListener('scroll', measure, { capture: true, passive: true });
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('scroll', measure, { capture: true });
      window.removeEventListener('resize', measure);
    };
  }, [highlight]);
  const cursorStyle = {
    '--share-x': `${presence.x * 100}vw`,
    '--share-y': `${presence.y * 100}vh`,
  } as CSSProperties;
  return (
    <div className="share-operator">
      {rect && (
        <div
          className="share-highlight"
          data-testid="share-operator-highlight"
          style={
            {
              '--share-top': `${rect.top}px`,
              '--share-left': `${rect.left}px`,
              '--share-width': `${rect.width}px`,
              '--share-height': `${rect.height}px`,
            } as CSSProperties
          }
        />
      )}
      <div
        className="share-cursor"
        data-testid="share-operator-cursor"
        role="img"
        aria-label={m('shell.screenShare.cursor')}
        style={cursorStyle}
      >
        <Cursor aria-hidden="true" />
        <span className="share-cursor-label" aria-hidden="true">
          {m('shell.screenShare.cursorLabel')}
        </span>
      </div>
    </div>
  );
}
