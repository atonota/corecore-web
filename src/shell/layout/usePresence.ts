import type { RefObject } from 'react';
import { useEffect, useState } from 'react';

export type PresenceState = 'open' | 'closing' | 'closed';

/** The CSS transition that carries the closing motion. */
export interface PresenceMotion {
  ref: RefObject<HTMLElement>;
  /** The transitioned property, for example `translate`. */
  property: string;
}

function isMoving(el: HTMLElement, property: string) {
  return el
    .getAnimations()
    .some(
      (a) =>
        'transitionProperty' in a &&
        (a as CSSTransition).transitionProperty === property &&
        a.playState === 'running',
    );
}

/**
 * Keeps the element mounted for the duration of the closing animation.
 * Semantics update immediately: in the `closing` state the caller marks the element hidden.
 *
 * With `motion`, the element closes when its transition really ends (AJA-5235). A panel closed
 * while it still opens moves back a shorter way, so it closes earlier than `duration`.
 * If no transition runs, it closes at once. `duration` stays the upper bound.
 */
export function usePresence(
  open: boolean,
  duration: number,
  motion?: PresenceMotion,
): PresenceState {
  const [state, setState] = useState<PresenceState>(open ? 'open' : 'closed');
  const [prevOpen, setPrevOpen] = useState(open);

  if (prevOpen !== open) {
    setPrevOpen(open);
    setState(open ? 'open' : duration > 0 ? 'closing' : 'closed');
  }

  const ref = motion?.ref;
  const property = motion?.property;

  useEffect(() => {
    if (state !== 'closing') return undefined;
    const done = () => setState('closed');
    const id = window.setTimeout(done, duration);
    const el = ref?.current;
    if (!el || !property || typeof el.getAnimations !== 'function') {
      return () => window.clearTimeout(id);
    }
    // A reversed transition cancels the old one first. Close only when nothing moves any more.
    const onEnd = (e: TransitionEvent) => {
      if (e.target !== el || e.propertyName !== property) return;
      if (!isMoving(el, property)) done();
    };
    el.addEventListener('transitionend', onEnd);
    el.addEventListener('transitioncancel', onEnd);
    // `getAnimations` updates styles first, so the closing transition exists here if it started.
    if (!isMoving(el, property)) done();
    return () => {
      window.clearTimeout(id);
      el.removeEventListener('transitionend', onEnd);
      el.removeEventListener('transitioncancel', onEnd);
    };
  }, [state, duration, ref, property]);

  return state;
}
