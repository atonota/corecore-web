import type { RefObject } from 'react';
import { useEffect, useState } from 'react';

/**
 * Gliding hover background (G1–G3).
 * G1: the background glides between items. There is a single layer.
 * G2: on entering the list from outside, the background settles without motion, then glides.
 * G3: on leaving the list, the background fades in place. Keyboard focus also moves the background.
 *
 * The layer's parent element is the host. Listeners are attached to the host directly, so the
 * shared sidebar code does not call this hook. The shared code renders `GlideLayer` only when the
 * wide chunk is loaded (AJA-3667).
 */
/** Main menu items. The flyout panel supplies its own selector. */
export const MAIN_GLIDE_ITEM = '.shell-list > li > .shell-item';
export const FLY_GLIDE_ITEM = '.shell-fly-list > li > .shell-item';

export interface GlideState {
  on: boolean;
  /** G2: on entry from outside, the position changes without motion. */
  jump: boolean;
  top: number;
  height: number;
}

export function useGlide(layerRef: RefObject<HTMLElement | null>, itemSelector: string) {
  const [state, setState] = useState<GlideState>({ on: false, jump: true, top: 0, height: 0 });

  useEffect(() => {
    const host = layerRef.current?.parentElement;
    if (!host) return undefined;

    const moveTo = (item: HTMLElement) => {
      const h = host.getBoundingClientRect();
      const r = item.getBoundingClientRect();
      setState((s) => ({ on: true, jump: !s.on, top: r.top - h.top, height: r.height }));
    };
    const off = () => setState((s) => (s.on ? { ...s, on: false } : s));
    const itemFrom = (target: EventTarget | null): HTMLElement | null => {
      const el = target instanceof Element ? target.closest<HTMLElement>(itemSelector) : null;
      return el && host.contains(el) ? el : null;
    };

    const onPointerOver = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const item = itemFrom(e.target);
      if (item) moveTo(item);
    };
    const onPointerLeave = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      if (host.contains(document.activeElement)) {
        const item = itemFrom(document.activeElement);
        if (item) {
          moveTo(item);
          return;
        }
      }
      off();
    };
    const onFocusIn = (e: FocusEvent) => {
      const item = itemFrom(e.target);
      if (item) moveTo(item);
    };
    const onFocusOut = (e: FocusEvent) => {
      const next = e.relatedTarget as Node | null;
      if (next && host.contains(next)) return;
      off();
    };

    host.addEventListener('pointerover', onPointerOver);
    host.addEventListener('pointerleave', onPointerLeave);
    host.addEventListener('focusin', onFocusIn);
    host.addEventListener('focusout', onFocusOut);
    return () => {
      host.removeEventListener('pointerover', onPointerOver);
      host.removeEventListener('pointerleave', onPointerLeave);
      host.removeEventListener('focusin', onFocusIn);
      host.removeEventListener('focusout', onFocusOut);
    };
  }, [layerRef, itemSelector]);

  return state;
}
