/**
 * Bottom sheet (CW-P34). A modal window that opens from the bottom edge and takes 80% of the
 * screen height. Other screens use it too. Example: a phone list opens a row's details in it.
 *
 * Behaviour:
 * - Focus moves into the sheet when it opens. Tab and Shift+Tab stay inside the sheet.
 * - Escape, the close button and a tap on the backdrop close the sheet.
 * - After closing, the focus returns to `returnFocus`. Without it, it returns to the element
 *   that had the focus before the sheet opened.
 * - Motion uses the central motion tokens. With `prefers-reduced-motion` the sheet does not move.
 */
import { X } from '@phosphor-icons/react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';

import { useMessage } from '@/app/locale';

import { Button } from './SurfaceControls';
import './controls.css';

export interface BottomSheetProps {
  open: boolean;
  /** Title of the sheet. It is also the dialog's accessible name. */
  title: string;
  onClose: () => void;
  /** The element that gets the focus back after closing. Example: the tapped list row. */
  returnFocus?: RefObject<HTMLElement | null>;
  children: ReactNode;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

/** `true` if the closing animation will not run. Then the sheet closes at once. */
function closesAtOnce(panel: HTMLElement | null): boolean {
  if (!panel) return true;
  if (typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_MOTION).matches) {
    return true;
  }
  const name = getComputedStyle(panel).animationName;
  return !name || name === 'none';
}

export function BottomSheet({ open, title, onClose, returnFocus, children }: BottomSheetProps) {
  const m = useMessage();
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [closing, setClosing] = useState(false);
  // A parent can close the sheet during the closing motion. The next opening starts fresh.
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (!open) setClosing(false);
  }

  // The opener is read before the sheet takes the focus.
  useLayoutEffect(() => {
    if (!open) return undefined;
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    heading.current?.focus();
    const target = returnFocus;
    return () => {
      const back = target?.current ?? opener.current;
      if (back?.isConnected) back.focus();
    };
  }, [open, returnFocus]);

  const requestClose = useCallback(() => {
    if (closing) return;
    if (closesAtOnce(panel.current)) {
      onClose();
      return;
    }
    // The closing animation runs first. `onAnimationEnd` then closes the sheet.
    setClosing(true);
  }, [closing, onClose]);

  // The key listener is on the document. A click on plain text inside the sheet can move the focus
  // to the page body. Escape and Tab still work then.
  const close = useRef(requestClose);
  useLayoutEffect(() => {
    close.current = requestClose;
  }, [requestClose]);
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        // An open inner layer gets the Escape first. Example: an open Select inside the sheet.
        const active = document.activeElement;
        const innerOpen =
          active instanceof HTMLElement &&
          panel.current?.contains(active) &&
          active.getAttribute('aria-expanded') === 'true';
        if (event.isComposing || innerOpen) return;
        event.stopPropagation();
        close.current();
        return;
      }
      const root = panel.current;
      if (event.key !== 'Tab' || !root) return;
      const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE));
      const first = items[0];
      const last = items.at(-1);
      const active = document.activeElement;
      if (!first || !last) {
        event.preventDefault();
        heading.current?.focus();
      } else if (!root.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && (active === first || active === heading.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [open]);

  if (!open) return null;
  return createPortal(
    <div className="atonota-sheet-layer" data-closing={closing || undefined}>
      <div className="atonota-sheet-backdrop" aria-hidden="true" onClick={requestClose} />
      <div
        ref={panel}
        className="atonota-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onAnimationEnd={(event) => {
          if (!closing || event.target !== event.currentTarget) return;
          setClosing(false);
          onClose();
        }}
      >
        <div className="atonota-sheet-head">
          <h2 id={titleId} ref={heading} tabIndex={-1} className="atonota-sheet-title">
            {title}
          </h2>
          <Button
            type="text"
            className="atonota-sheet-close"
            aria-label={m('controls.sheet.close')}
            icon={<X aria-hidden="true" />}
            onClick={requestClose}
          />
        </div>
        {/* The body can scroll. It is in the Tab order, so the arrow keys can scroll it. */}
        <div className="atonota-sheet-body" tabIndex={0}>
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
