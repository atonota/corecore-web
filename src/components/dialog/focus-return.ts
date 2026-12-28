import { useCallback, useLayoutEffect, useRef } from 'react';

/** Items of a list. When the opener is gone, focus moves to the neighbouring item. */
const ITEM = 'li, [role="listitem"], [role="row"]';
const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Safari on macOS does not focus a button that is clicked with the mouse. The last pressed control
 * is remembered, so the dialog still knows what opened it. A key press makes it out of date.
 */
let pressed: HTMLElement | null = null;
if (typeof document !== 'undefined') {
  document.addEventListener(
    'pointerdown',
    (event) => {
      const target = event.target instanceof Element ? event.target.closest(FOCUSABLE) : null;
      pressed = target instanceof HTMLElement ? target : null;
    },
    true,
  );
  document.addEventListener('keydown', () => (pressed = null), true);
}

function openerOf(): HTMLElement | null {
  const active = document.activeElement;
  if (active instanceof HTMLElement && active !== document.body) return active;
  return pressed?.isConnected ? pressed : null;
}

interface Origin {
  opener: HTMLElement;
  next: Element | null;
  previous: Element | null;
}

function focusFirst(item: Element | null): boolean {
  if (!item?.isConnected) return false;
  const target = item.matches(FOCUSABLE) ? item : item.querySelector(FOCUSABLE);
  if (!(target instanceof HTMLElement)) return false;
  target.focus();
  return true;
}

/**
 * Root class of every shared dialog layer. Each component puts it on the antd root element
 * through `rootClassName`, so the code does not depend on antd internal class names.
 */
export const DIALOG_ROOT = 'atonota-dialog';

/**
 * Focus is lost when it sits on the page body, on a removed element or inside a closed
 * dialog layer. Focus the user moved to another field on purpose is not lost.
 */
export function focusIsLost(): boolean {
  const active = document.activeElement;
  return (
    !active ||
    active === document.body ||
    !active.isConnected ||
    active.closest(`.${DIALOG_ROOT}`) !== null
  );
}

/**
 * Remembers the element that had focus when `open` became true.
 * `restore()` moves focus back to it. If it was removed, focus moves to the next item of
 * its list, then to the previous item. `restoreIfLost()` does the same only when focus is
 * lost, so a click on another field keeps focus there.
 * A dialog that leaves the page while open never runs its close step. The hook then
 * restores focus one frame after the dialog left, when focus is lost.
 */
export function useFocusReturn(open: boolean) {
  const origin = useRef<Origin | undefined>(undefined);

  useLayoutEffect(() => {
    if (!open) return;
    const active = openerOf();
    if (!active) return;
    const item = active.closest(ITEM);
    origin.current = {
      opener: active,
      next: item?.nextElementSibling ?? null,
      previous: item?.previousElementSibling ?? null,
    };
  }, [open]);

  const restore = useCallback(() => {
    const saved = origin.current;
    origin.current = undefined;
    if (!saved) return;
    if (saved.opener.isConnected) {
      saved.opener.focus();
      return;
    }
    if (!focusFirst(saved.next)) focusFirst(saved.previous);
  }, []);

  const restoreIfLost = useCallback(() => {
    if (focusIsLost()) restore();
    else origin.current = undefined;
  }, [restore]);

  // React strict mode removes and adds the effect once. `mounted` keeps that from counting.
  const mounted = useRef(true);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (!origin.current) return;
      requestAnimationFrame(() => {
        if (!mounted.current) restoreIfLost();
      });
    };
  }, [restoreIfLost]);

  return { restore, restoreIfLost };
}

/**
 * Closes on Escape while focus has not moved into the dialog yet. The dialog moves focus
 * after its open step, so a quick Escape right after opening would otherwise be lost.
 */
export function useEscapeWhileOpening(open: boolean, close: () => void) {
  useLayoutEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const target = event.target instanceof Element ? event.target : null;
      // Escape inside an open dialog layer is handled by the dialog itself.
      if (target?.closest(`.${DIALOG_ROOT}`)) return;
      event.preventDefault();
      close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, close]);
}
