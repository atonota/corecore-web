/**
 * G-139 tour panel. A non-modal dialog: it does not lock the page and does not steal focus.
 *
 * - Arrow keys go forward and back while inside the panel. They do not affect a user typing in a field.
 * - Escape postpones the tour. Outside the panel, Escape postpones the tour only if no other element
 *   handled it and focus is not in a text field. An Escape that closes an open dropdown does not postpone the tour.
 * - The step is announced in a `role="status"` region. The region stays on the page while the tour is closed too.
 * - Scrolling to the target is instant when reduced motion is requested. The panel has no motion of its own.
 */
import { Button } from 'antd';
import { useEffect, useId, type KeyboardEvent } from 'react';

import { usePrefersReducedMotion } from '@/app/use-reduced-motion';

import { useMessage } from '@/app/locale';

import { resolveTarget } from './model';
import type { TourController } from './useTour';
import './tour.css';

const ACTIVE = 'data-tour-active';

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.closest('input, textarea, select, [role="combobox"], [role="listbox"]') !== null
  );
}

/** Marks the active step's target and makes it visible. */
function useTargetHighlight(tour: TourController, reduced: boolean) {
  const target = tour.step?.target;
  useEffect(() => {
    if (!target) return undefined;
    const element = resolveTarget(target);
    if (!element) return undefined;
    element.setAttribute(ACTIVE, 'true');
    if (typeof element.scrollIntoView === 'function') {
      element.scrollIntoView({
        block: 'nearest',
        inline: 'nearest',
        behavior: reduced ? 'auto' : 'smooth',
      });
    }
    return () => element.removeAttribute(ACTIVE);
  }, [target, reduced]);
}

/** Escape pressed outside the panel. */
function useOutsideEscape(tour: TourController) {
  const { open, snooze, inPanel } = tour;
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (event.target instanceof Node && inPanel(event.target)) return;
      if (isTyping(event.target)) return;
      snooze();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, snooze, inPanel]);
}

export function TourPanel({ tour }: { tour: TourController }) {
  const m = useMessage();
  const reduced = usePrefersReducedMotion();
  const titleId = useId();
  const bodyId = useId();
  useTargetHighlight(tour, reduced);
  useOutsideEscape(tour);

  const { step, steps, index, open, definition, next, back, snooze, skip, bindPanel } = tour;
  const total = steps.length;
  const last = index === total - 1;
  const announcement = step
    ? m('shell.tour.announce', { current: index + 1, total, title: step.title })
    : '';

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      snooze();
      return;
    }
    if (isTyping(event.target)) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      next();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      back();
    }
  };

  return (
    <>
      <p role="status" className="tour-announce">
        {announcement}
      </p>
      {open && step ? (
        <section
          ref={bindPanel}
          className="tour-panel"
          role="dialog"
          aria-modal="false"
          aria-label={m('shell.tour.label', { name: definition.label })}
          aria-describedby={bodyId}
          onKeyDown={onKeyDown}
        >
          <p className="tour-progress">{m('shell.tour.progress', { current: index + 1, total })}</p>
          <h2 id={titleId} className="tour-title">
            {step.title}
          </h2>
          <p id={bodyId} className="tour-body">
            {step.body}
          </p>
          <div className="tour-actions">
            <Button onClick={back} disabled={index === 0}>
              {m('shell.tour.back')}
            </Button>
            <Button type="primary" onClick={next}>
              {last ? m('shell.tour.finish') : m('shell.tour.next')}
            </Button>
          </div>
          <div className="tour-actions tour-actions-quiet">
            <Button type="text" onClick={snooze}>
              {m('shell.tour.snooze')}
            </Button>
            <Button type="text" onClick={skip}>
              {m('shell.tour.skip')}
            </Button>
          </div>
        </section>
      ) : null}
    </>
  );
}

/** Button that restarts the tour. The page shows it in its own header or help area. */
export function TourRestartButton({ tour }: { tour: TourController }) {
  const m = useMessage();
  const { restart, bindRestart } = tour;
  return (
    <Button ref={bindRestart} onClick={restart}>
      {m('shell.tour.restart')}
    </Button>
  );
}
