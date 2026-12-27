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
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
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

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      requestClose();
      return;
    }
    if (event.key !== 'Tab' || !panel.current) return;
    const items = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    const first = items[0];
    const last = items.at(-1);
    if (!first || !last) {
      event.preventDefault();
      return;
    }
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === heading.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  };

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
        onKeyDown={onKeyDown}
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
        <div className="atonota-sheet-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
