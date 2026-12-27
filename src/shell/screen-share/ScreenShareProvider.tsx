// CW-P41: writes the masked screen state to the share channel during an approved support session.
//
// Views give their already masked state with `useScreenSharePart`. This provider adds the route
// and scroll position and writes one record per change. Nothing is written while the setting is
// off, before the user approves, or after the session ends.
import { Cursor } from '@phosphor-icons/react';
import { Button } from 'antd';
import {
  createContext,
  type CSSProperties,
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

import { t } from '../messages';
import type {
  OperatorPresence,
  ScreenShareChannel,
  SharedListState,
  SharedRecordState,
  SharedScreenState,
} from './channel';
import type { SupportSession } from './session';
import './screen-share.css';

interface Parts {
  list?: SharedListState | undefined;
  record?: SharedRecordState | undefined;
}
type Slot = keyof Parts;

interface ShareContextValue {
  setPart(slot: Slot, part: SharedListState | SharedRecordState | null): void;
}

const ShareContext = createContext<ShareContextValue | null>(null);

/**
 * Gives the view's masked state to the share. The caller masks the values first.
 * Outside the provider, or while sharing is off, this does nothing.
 */
export function useScreenSharePart(slot: 'list', part: SharedListState | null | undefined): void;
export function useScreenSharePart(slot: 'record', part: SharedRecordState | null | undefined): void;
export function useScreenSharePart(
  slot: Slot,
  part: SharedListState | SharedRecordState | null | undefined,
): void {
  const context = useContext(ShareContext);
  useEffect(() => {
    context?.setPart(slot, part ?? null);
  }, [context, slot, part]);
  useEffect(() => () => context?.setPart(slot, null), [context, slot]);
}

/** True if the share context is present. Views use it to skip building the state. */
export function useScreenShareActive(): boolean {
  return useContext(ShareContext) !== null;
}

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
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : null;
}

/** Accepts only a well formed presence. The channel is outside input. */
function readPresence(presence: OperatorPresence | null): OperatorPresence | null {
  if (!presence) return null;
  const x = fraction(presence.x);
  const y = fraction(presence.y);
  if (x === null || y === null) return null;
  const highlight = typeof presence.highlight === 'string' ? presence.highlight : undefined;
  return { x, y, highlight };
}

export function ScreenShareProvider({
  enabled,
  session,
  openChannel,
  children,
}: ScreenShareProviderProps) {
  const status = useSyncExternalStore(session.subscribe, session.status, session.status);
  const live = enabled && status === 'approved';
  const [parts, setParts] = useState<Parts>({});
  const [scroll, setScroll] = useState({ top: 0, left: 0 });
  const [operator, setOperator] = useState<OperatorPresence | null>(null);
  const channelRef = useRef<ScreenShareChannel | null>(null);
  const seqRef = useRef(0);
  const openRef = useRef(openChannel);
  openRef.current = openChannel;

  const context = useMemo<ShareContextValue>(
    () => ({
      setPart(slot, part) {
        setParts((current) =>
          same(current[slot], part ?? undefined) ? current : { ...current, [slot]: part ?? undefined },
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
    const onScroll = (event: Event) => {
      const target = event.target;
      const box =
        target instanceof Element ? target : (document.scrollingElement ?? document.documentElement);
      setScroll((current) =>
        current.top === box.scrollTop && current.left === box.scrollLeft
          ? current
          : { top: box.scrollTop, left: box.scrollLeft },
      );
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', onScroll, { capture: true });
  }, [live]);

  useEffect(() => {
    const channel = channelRef.current;
    if (!live || !channel || session.status() !== 'approved') return;
    seqRef.current += 1;
    const state: SharedScreenState = {
      seq: seqRef.current,
      route: parts.list?.route ?? parts.record?.route ?? window.location.pathname,
      scroll,
      ...(parts.list ? { list: parts.list } : {}),
      ...(parts.record ? { record: parts.record } : {}),
    };
    channel.write(state);
  }, [live, parts, scroll, session]);

  return (
    <ShareContext.Provider value={enabled ? context : null}>
      {enabled && (status === 'pending' || status === 'approved') && (
        <SupportShareBar session={session} live={status === 'approved'} />
      )}
      {children}
      {live && operator && <OperatorCursor presence={operator} />}
    </ShareContext.Provider>
  );
}

function SupportShareBar({ session, live }: { session: SupportSession; live: boolean }) {
  const copy = t.screenShare;
  return (
    <section className="share-bar" aria-label={copy.region} data-live={live || undefined}>
      <p className="share-bar-text" role="status">
        {live ? copy.live : copy.pending}
      </p>
      <div className="share-bar-actions">
        {live ? (
          <Button onClick={() => session.end()}>{copy.end}</Button>
        ) : (
          <>
            <Button type="primary" onClick={() => session.approve()}>
              {copy.approve}
            </Button>
            <Button onClick={() => session.end()}>{copy.decline}</Button>
          </>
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
  const [rect, setRect] = useState<DOMRect | null>(null);
  const { highlight } = presence;
  useLayoutEffect(() => {
    if (!highlight) {
      setRect(null);
      return undefined;
    }
    const measure = () => setRect(findTarget(highlight)?.getBoundingClientRect() ?? null);
    measure();
    window.addEventListener('scroll', measure, { capture: true, passive: true });
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('scroll', measure, { capture: true });
      window.removeEventListener('resize', measure);
    };
  }, [highlight]);
  const cursorStyle = {
    '--share-x': `${presence.x * 100}%`,
    '--share-y': `${presence.y * 100}%`,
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
        aria-label={t.screenShare.cursor}
        style={cursorStyle}
      >
        <Cursor aria-hidden="true" />
        <span className="share-cursor-label" aria-hidden="true">
          {t.screenShare.cursorLabel}
        </span>
      </div>
    </div>
  );
}
