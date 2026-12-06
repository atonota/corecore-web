import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { usePresence } from './usePresence';

/** A stand-in for the running CSS transition of the element. */
function element(running: boolean) {
  const el = document.createElement('div');
  const state = { running };
  el.getAnimations = () =>
    state.running
      ? ([{ transitionProperty: 'translate', playState: 'running' }] as unknown as Animation[])
      : [];
  return { el, state };
}

function endEvent(type: 'transitionend' | 'transitioncancel', propertyName = 'translate') {
  const event = new Event(type) as TransitionEvent;
  Object.defineProperty(event, 'propertyName', { value: propertyName });
  return event;
}

afterEach(() => {
  vi.useRealTimers();
});

// AJA-5235: the element is hidden when its slide really ends, not after a fixed time.
describe('usePresence', () => {
  it('kayma bitince hemen kapanır', () => {
    const { el, state } = element(true);
    const motion = { ref: { current: el }, property: 'translate' };
    const { result, rerender } = renderHook(({ open }) => usePresence(open, 520, motion), {
      initialProps: { open: true },
    });
    rerender({ open: false });
    expect(result.current).toBe('closing');

    // The cancelled opening transition does not close the element while it still moves.
    act(() => {
      el.dispatchEvent(endEvent('transitioncancel'));
    });
    expect(result.current).toBe('closing');
    // Another property does not count.
    state.running = false;
    act(() => {
      el.dispatchEvent(endEvent('transitionend', 'opacity'));
    });
    expect(result.current).toBe('closing');
    act(() => {
      el.dispatchEvent(endEvent('transitionend'));
    });
    expect(result.current).toBe('closed');
  });

  it('geçiş başlamazsa hemen kapanır', () => {
    const { el } = element(false);
    const motion = { ref: { current: el }, property: 'translate' };
    const { result, rerender } = renderHook(({ open }) => usePresence(open, 520, motion), {
      initialProps: { open: true },
    });
    rerender({ open: false });
    expect(result.current).toBe('closed');
  });

  it('olay gelmezse süre sonunda kapanır', () => {
    vi.useFakeTimers();
    const { el } = element(true);
    const motion = { ref: { current: el }, property: 'translate' };
    const { result, rerender } = renderHook(({ open }) => usePresence(open, 520, motion), {
      initialProps: { open: true },
    });
    rerender({ open: false });
    expect(result.current).toBe('closing');
    act(() => {
      vi.advanceTimersByTime(520);
    });
    expect(result.current).toBe('closed');
  });
});
