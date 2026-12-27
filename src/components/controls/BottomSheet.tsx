/**
 * Bottom sheet (80% viewport height). A modal window that opens from the bottom edge.
 * Example: a phone list opens a row's details and actions in it.
 *
 * Behaviour:
 * - Focus moves into the sheet when it opens. Background siblings become `inert`.
 * - Tab and Shift+Tab stay inside the sheet even when focus rests on a `tabIndex={-1}` heading.
 * - Escape, the close button and a tap on the backdrop call `onClose` immediately: state, ARIA
 *   (`aria-hidden`, `inert`) and `returnFocus` update at once while the CSS exit transition runs.
 * - CSS `transition` reverses smoothly from the current position if closed mid-flight.
 * - Motion uses the central motion tokens. With `prefers-reduced-motion` the sheet does not move.
 */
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

import { useMessage } from '@/app/locale/messages';
import { duration } from '@/design/motion';

import { Button } from './SurfaceControls';
import './controls.css';

export interface BottomSheetProps {
  open: boolean;
  /** Title of the sheet. It is also the dialog's accessible name. */
  title: string;
  onClose: () => void;
  /** The element that gets focus back after closing. Example: the tapped list row. */
  returnFocus?: RefObject<HTMLElement | null>;
  children: ReactNode;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

function prefersInstantMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_MOTION).matches;
}

function isTransitionRunning(el: HTMLElement | null): boolean {
  if (!el || prefersInstantMotion()) return false;
  if (!Number.parseFloat(getComputedStyle(el).transitionDuration)) return false;
  if (typeof el.getAnimations === 'function') {
    return el.getAnimations().some((anim) => anim.playState === 'running');
  }
  return true;
}

export function BottomSheet({ open, title, onClose, returnFocus, children }: BottomSheetProps) {
  const m = useMessage();
  const titleId = useId();
  const layer = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [scrollable, setScrollable] = useState(false);

  const [phase, setPhase] = useState<'closed' | 'open' | 'closing'>(open ? 'open' : 'closed');
  const [entered, setEntered] = useState(() => open && prefersInstantMotion());
  const [prevOpen, setPrevOpen] = useState(open);
  const [frozen, setFrozen] = useState<{ title: string; children: ReactNode }>({ title, children });

  if (open && (frozen.title !== title || frozen.children !== children)) {
    setFrozen({ title, children });
  }

  if (prevOpen !== open) {
    setPrevOpen(open);
    if (open) {
      setPhase('open');
      setEntered(prefersInstantMotion());
    } else if (phase !== 'closed') {
      setEntered(false);
      setScrollable(false);
      setPhase(prefersInstantMotion() ? 'closed' : 'closing');
    }
  }

  // Trigger CSS transition on the frame after mount when motion is active.
  useEffect(() => {
    if (!open || entered) return undefined;
    void panel.current?.getBoundingClientRect();
    const frame = window.requestAnimationFrame(() => {
      setEntered(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, entered]);

  // Complete exit once the closing CSS transition finishes (or immediately if no transition runs).
  useEffect(() => {
    if (phase !== 'closing') return undefined;
    const el = panel.current;
    const finish = () => setPhase('closed');
    if (!isTransitionRunning(el)) {
      const immediate = window.setTimeout(finish, 0);
      return () => window.clearTimeout(immediate);
    }
    const fallback = window.setTimeout(finish, duration.mid);
    const onEnd = (event: TransitionEvent) => {
      if (event.target !== el || event.propertyName !== 'transform') return;
      if (!isTransitionRunning(el)) finish();
    };
    el?.addEventListener('transitionend', onEnd);
    el?.addEventListener('transitioncancel', onEnd);
    return () => {
      window.clearTimeout(fallback);
      el?.removeEventListener('transitionend', onEnd);
      el?.removeEventListener('transitioncancel', onEnd);
    };
  }, [phase]);

  const openStateRef = useRef(open);
  useLayoutEffect(() => {
    openStateRef.current = open;
  }, [open]);

  // Keep ARIA/inert on the sheet layer and background siblings synchronized immediately with `open`.
  useLayoutEffect(() => {
    const surface = layer.current;
    if (!open) {
      if (surface) {
        surface.setAttribute('aria-hidden', 'true');
        surface.setAttribute('inert', '');
      }
      return undefined;
    }
    if (surface) {
      surface.removeAttribute('aria-hidden');
      surface.removeAttribute('inert');
    }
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
      for (const sibling of inerted) {
        sibling.inert = false;
      }
      const back = target?.current ?? opener.current;
      const restore = () => {
        if (!openStateRef.current && back?.isConnected) {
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
        const innerOpen =
          active instanceof HTMLElement &&
          panel.current?.contains(active) &&
          active.getAttribute('aria-expanded') === 'true';
        if (event.isComposing || innerOpen) return;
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
    const update = () => {
      const next = el.scrollHeight > el.clientHeight + 1;
      setScrollable((prev) => (prev === next ? prev : next));
    };
    const observer = new ResizeObserver(update);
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
        onClick={() => {
          if (open) onClose();
        }}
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
            aria-label={m('controls.sheet.close')}
            icon={<X aria-hidden="true" />}
            onClick={() => {
              if (open) onClose();
            }}
          />
        </div>
        {/* Focusable only when content overflows vertically so short sheets add no unnamed Tab stop. */}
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
