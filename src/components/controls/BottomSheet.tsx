import { X } from '@phosphor-icons/react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';

import { useLanguage } from '@/app/locale';
import { duration } from '@/design/motion';

import './controls.css';
import messages from './messages.json';
import { Button } from './SurfaceControls';

export interface BottomSheetProps {
  open: boolean;
  title: string;
  onClose: () => void;
  returnFocus?: RefObject<HTMLElement | null>;
  children: ReactNode;
}

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
const REDUCED = '(prefers-reduced-motion: reduce)';

const instant = () => typeof window.matchMedia === 'function' && window.matchMedia(REDUCED).matches;

function moving(el: HTMLElement | null): boolean {
  if (!el || instant() || !Number.parseFloat(getComputedStyle(el).transitionDuration)) return false;
  return typeof el.getAnimations === 'function'
    ? el.getAnimations().some((a) => a.playState === 'running')
    : true;
}

export function BottomSheet({ open, title, onClose, returnFocus, children }: BottomSheetProps) {
  const language = useLanguage();
  const titleId = useId();
  const layer = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [scrollable, setScrollable] = useState(false);
  const [phase, setPhase] = useState<'closed' | 'open' | 'closing'>(open ? 'open' : 'closed');
  const [entered, setEntered] = useState(() => open && instant());
  const [prevOpen, setPrevOpen] = useState(open);
  const [frozen, setFrozen] = useState<{ title: string; children: ReactNode }>({ title, children });

  if (open && (frozen.title !== title || frozen.children !== children)) {
    setFrozen({ title, children });
  }
  if (prevOpen !== open) {
    setPrevOpen(open);
    if (open) {
      setPhase('open');
      setEntered(instant());
    } else if (phase !== 'closed') {
      setEntered(false);
      setScrollable(false);
      setPhase(instant() ? 'closed' : 'closing');
    }
  }

  useEffect(() => {
    if (!open || entered) return undefined;
    void panel.current?.getBoundingClientRect();
    const frame = window.requestAnimationFrame(() => setEntered(true));
    return () => window.cancelAnimationFrame(frame);
  }, [open, entered]);

  useEffect(() => {
    if (phase !== 'closing') return undefined;
    const el = panel.current;
    const finish = () => setPhase('closed');
    if (!moving(el)) {
      const id = window.setTimeout(finish, 0);
      return () => window.clearTimeout(id);
    }
    const id = window.setTimeout(finish, duration.mid);
    const onEnd = (e: TransitionEvent) => {
      if (e.target === el && e.propertyName === 'transform' && !moving(el)) finish();
    };
    el?.addEventListener('transitionend', onEnd);
    el?.addEventListener('transitioncancel', onEnd);
    return () => {
      window.clearTimeout(id);
      el?.removeEventListener('transitionend', onEnd);
      el?.removeEventListener('transitioncancel', onEnd);
    };
  }, [phase]);

  const openRef = useRef(open);
  useLayoutEffect(() => {
    openRef.current = open;
  }, [open]);

  useLayoutEffect(() => {
    const surface = layer.current;
    if (!open) {
      surface?.setAttribute('aria-hidden', 'true');
      surface?.setAttribute('inert', '');
      return undefined;
    }
    surface?.removeAttribute('aria-hidden');
    surface?.removeAttribute('inert');
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const inerted: HTMLElement[] = [];
    for (const sibling of Array.from(document.body.children)) {
      if (sibling instanceof HTMLElement && sibling !== surface && !sibling.inert) {
        sibling.inert = true;
        inerted.push(sibling);
      }
    }
    heading.current?.focus();
    const target = returnFocus;
    return () => {
      for (const sibling of inerted) sibling.inert = false;
      const back = target?.current ?? opener.current;
      const restore = () => {
        if (!openRef.current && back?.isConnected) {
          void back.getBoundingClientRect();
          back.focus();
        }
      };
      restore();
      queueMicrotask(restore);
    };
  }, [open, returnFocus]);

  const closeRef = useRef(onClose);
  useLayoutEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        const active = document.activeElement;
        // Safari reports IME composition only as `keyCode` 229.
        if (
          event.isComposing ||
          event.keyCode === 229 ||
          (active instanceof HTMLElement &&
            panel.current?.contains(active) &&
            active.getAttribute('aria-expanded') === 'true')
        ) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        closeRef.current();
        return;
      }
      const root = panel.current;
      if (event.key !== 'Tab' || !root) return;
      const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => !el.hidden && el.closest('[hidden],[inert],[aria-hidden="true"]') === null,
      );
      const first = items[0];
      const last = items.at(-1);
      const active = document.activeElement;
      if (!first || !last) {
        event.preventDefault();
        heading.current?.focus();
      } else if (!root.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (
        event.shiftKey &&
        (active === first ||
          active === heading.current ||
          (active instanceof Node &&
            Boolean(first.compareDocumentPosition(active) & Node.DOCUMENT_POSITION_PRECEDING)))
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (active === last ||
          (active instanceof Node &&
            Boolean(last.compareDocumentPosition(active) & Node.DOCUMENT_POSITION_FOLLOWING)))
      ) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [open]);

  useEffect(() => {
    const el = body.current;
    if (!open || !el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => {
      const next = el.scrollHeight > el.clientHeight + 1;
      setScrollable((prev) => (prev === next ? prev : next));
    });
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [open]);

  if (!open && phase === 'closed') return null;
  const shown = open ? { title, children } : frozen;

  return createPortal(
    <div
      ref={layer}
      className="atonota-sheet-layer"
      data-open={(open && entered) || undefined}
      data-closing={!open || undefined}
    >
      <div
        className="atonota-sheet-backdrop"
        aria-hidden="true"
        onClick={() => open && onClose()}
      />
      <div
        ref={panel}
        className="atonota-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="atonota-sheet-head">
          <h2 id={titleId} ref={heading} tabIndex={-1} className="atonota-sheet-title">
            {shown.title}
          </h2>
          <Button
            type="text"
            className="atonota-sheet-close"
            aria-label={messages[language]['controls.sheet.close']}
            icon={<X aria-hidden="true" />}
            onClick={() => open && onClose()}
          />
        </div>
        <div
          ref={body}
          className="atonota-sheet-body"
          tabIndex={scrollable ? 0 : undefined}
          role={scrollable ? 'region' : undefined}
          aria-labelledby={scrollable ? titleId : undefined}
        >
          {shown.children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
