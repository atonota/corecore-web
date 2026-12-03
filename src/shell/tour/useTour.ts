/**
 * G-139 tour hook. At the start of a visit it reads progress, opens the tour and saves each step.
 *
 * - The tour does not steal focus. If the tour opens while the user types, typing continues.
 * - The tour does not change the page: the form is not cleared, the page does not change, input is not lost.
 * - A save error does not break the tour. Saves go in order; an old save does not overtake a newer one.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  planTour,
  progressAfter,
  resolveTarget,
  visibleSteps,
  type TourDefinition,
  type TourEvent,
  type TourProgress,
  type TourStep,
} from './model';
import type { TourStore } from './store';

export interface TourController {
  definition: TourDefinition;
  open: boolean;
  steps: readonly TourStep[];
  index: number;
  step: TourStep | undefined;
  next(): void;
  back(): void;
  snooze(): void;
  skip(): void;
  restart(): void;
  /** Binds the panel's root element. On close, if focus is inside the panel, it returns to the restart button. */
  bindPanel(element: HTMLElement | null): void;
  /** Binds the restart button. */
  bindRestart(element: HTMLButtonElement | null): void;
  /** Is the node inside the panel? */
  inPanel(node: Node): boolean;
}

interface TourState {
  open: boolean;
  steps: TourStep[];
  index: number;
}

const CLOSED: TourState = { open: false, steps: [], index: 0 };

export interface UseTourOptions {
  definition: TourDefinition;
  store: TourStore;
  /** When off, the tour does not open by itself. The restart button still works. */
  autoStart?: boolean;
}

export function useTour({ definition, store, autoStart = true }: UseTourOptions): TourController {
  const [state, setStateValue] = useState<TourState>(CLOSED);
  const stateRef = useRef<TourState>(CLOSED);
  const setState = useCallback((value: TourState) => {
    stateRef.current = value;
    setStateValue(value);
  }, []);
  const progress = useRef<TourProgress | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const panelRef = useRef<HTMLElement | null>(null);
  const restartRef = useRef<HTMLButtonElement | null>(null);
  const bindPanel = useCallback((element: HTMLElement | null) => {
    panelRef.current = element;
  }, []);
  const bindRestart = useCallback((element: HTMLButtonElement | null) => {
    restartRef.current = element;
  }, []);
  const inPanel = useCallback((node: Node) => panelRef.current?.contains(node) === true, []);

  const record = useCallback(
    (event: TourEvent, options: { restart?: boolean } = {}) => {
      const value = progressAfter(definition, progress.current, event);
      progress.current = value;
      queue.current = queue.current.then(() => store.save(value, options)).catch(() => undefined);
    },
    [definition, store],
  );

  const show = useCallback(
    (steps: TourStep[], index: number) => {
      const step = steps[index];
      if (!step) return;
      setState({ open: true, steps, index });
      record({ kind: 'show', step: step.id });
    },
    [record, setState],
  );

  const close = useCallback(() => {
    const panel = panelRef.current;
    const active = document.activeElement;
    if (panel && active instanceof Node && panel.contains(active)) {
      // So focus is not lost: it returns to the restart button.
      restartRef.current?.focus();
    }
    setState(CLOSED);
  }, [setState]);

  useEffect(() => {
    let alive = true;
    progress.current = null;
    store
      .load(definition.id)
      .then((stored) => {
        if (!alive) return;
        progress.current = stored;
        const plan = planTour(definition, stored);
        if (!autoStart || !plan.open) {
          setState(CLOSED);
          return;
        }
        const steps = visibleSteps(plan.steps);
        const wanted = plan.steps[plan.index]?.id;
        const index = Math.max(
          0,
          steps.findIndex((step) => step.id === wanted),
        );
        if (steps.length > 0) show(steps, index);
        else setState(CLOSED);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [definition, store, autoStart, show, setState]);

  /** Next step that can be shown. A step whose target later disappears is skipped. */
  const move = useCallback(
    (direction: 1 | -1) => {
      const current = stateRef.current;
      if (!current.open) return;
      let index = current.index + direction;
      while (index >= 0 && index < current.steps.length) {
        const step = current.steps[index];
        if (step && (!step.target || resolveTarget(step.target))) break;
        index += direction;
      }
      if (index < 0) return;
      if (index >= current.steps.length) {
        record({ kind: 'complete' });
        close();
        return;
      }
      show(current.steps, index);
    },
    [record, close, show],
  );

  const next = useCallback(() => move(1), [move]);
  const back = useCallback(() => move(-1), [move]);
  const snooze = useCallback(() => {
    record({ kind: 'snooze' });
    close();
  }, [record, close]);
  const skip = useCallback(() => {
    record({ kind: 'skip' });
    close();
  }, [record, close]);
  const restart = useCallback(() => {
    record({ kind: 'restart' }, { restart: true });
    const steps = visibleSteps(planTour(definition, null, { restart: true }).steps);
    if (steps.length > 0) show(steps, 0);
  }, [definition, record, show]);

  return useMemo(
    () => ({
      definition,
      open: state.open,
      steps: state.steps,
      index: state.index,
      step: state.open ? state.steps[state.index] : undefined,
      next,
      back,
      snooze,
      skip,
      restart,
      bindPanel,
      bindRestart,
      inPanel,
    }),
    [definition, state, next, back, snooze, skip, restart, bindPanel, bindRestart, inPanel],
  );
}
