import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { COMPACT_QUERY } from '@/shell/layout/useMedia';

import { createCapabilityStore, measureCapabilities } from './capabilities';
import type { CapabilityEnvironment } from './types';
import { useCapabilityProfile } from './useCapabilityProfile';

type Listener = () => void;

/** Fake `matchMedia`: answers only the exact query strings it was given. */
function fakeMedia(initial: Record<string, boolean> = {}) {
  const state = new Map(Object.entries(initial));
  const listeners = new Map<string, Set<Listener>>();
  const setOf = (q: string) => {
    let set = listeners.get(q);
    if (!set) {
      set = new Set();
      listeners.set(q, set);
    }
    return set;
  };
  const matchMedia = (query: string) =>
    ({
      get matches() {
        return state.get(query) ?? false;
      },
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: (_t: string, cb: Listener) => setOf(query).add(cb),
      removeEventListener: (_t: string, cb: Listener) => setOf(query).delete(cb),
      dispatchEvent: () => true,
    }) as unknown as MediaQueryList;
  return {
    matchMedia,
    set(query: string, matches: boolean) {
      state.set(query, matches);
      for (const cb of setOf(query)) cb();
    },
    listenerCount: () => [...listeners.values()].reduce((n, s) => n + s.size, 0),
  };
}

/**
 * Viewport fixture. `compact` is what the browser would answer for `COMPACT_QUERY`.
 * The engine must take the shell from that answer and never from width or height itself.
 */
function viewportEnv(
  width: number,
  height: number,
  compact: boolean,
  extra: Record<string, boolean> = {},
): CapabilityEnvironment {
  const media = fakeMedia({ [COMPACT_QUERY]: compact, ...extra });
  return {
    getViewport: () => ({ width, height }),
    matchMedia: media.matchMedia,
    getRootFontSizePx: () => 16,
    getSaveDataHint: () => false,
  };
}

const MOUSE = { '(pointer: fine)': true, '(any-pointer: fine)': true, '(hover: hover)': true };
const TOUCH = { '(pointer: coarse)': true, '(any-pointer: coarse)': true };

describe('space and shell kind', () => {
  it('320 px portrait phone uses the phone shell', () => {
    const p = measureCapabilities(viewportEnv(320, 568, true, TOUCH));
    expect(p.shell).toBe('phone');
    expect(p.space).toMatchObject({
      width: 320,
      height: 568,
      shortSide: 320,
      orientation: 'portrait',
    });
  });

  it('844 x 390 landscape phone stays in the phone shell', () => {
    const p = measureCapabilities(viewportEnv(844, 390, true, TOUCH));
    expect(p.shell).toBe('phone');
    expect(p.space.orientation).toBe('landscape');
    expect(p.space.shortSide).toBe(390);
  });

  it('768 x 1024 tablet uses the wide shell', () => {
    const p = measureCapabilities(viewportEnv(768, 1024, false, TOUCH));
    expect(p.shell).toBe('wide');
    expect(p.space.orientation).toBe('portrait');
  });

  it('1280 x 480 short desktop window stays in the phone shell', () => {
    const p = measureCapabilities(viewportEnv(1280, 480, true, MOUSE));
    expect(p.shell).toBe('phone');
    expect(p.space.orientation).toBe('landscape');
  });

  it('takes the shell only from COMPACT_QUERY, not from its own thresholds', () => {
    // Size says "phone", query says "wide": the query wins.
    expect(measureCapabilities(viewportEnv(320, 568, false)).shell).toBe('wide');
    // Size says "wide", query says "phone": the query wins.
    expect(measureCapabilities(viewportEnv(1920, 1080, true)).shell).toBe('phone');
  });

  it('falls back to the phone shell when nothing can be measured', () => {
    const p = measureCapabilities({});
    expect(p.shell).toBe('phone');
    expect(p.space.width).toBe(320);
    expect(p.input.keyboardSupported).toBe(true);
  });

  it('falls back to the phone shell when matchMedia throws', () => {
    const p = measureCapabilities({
      getViewport: () => ({ width: 1280, height: 800 }),
      matchMedia: () => {
        throw new Error('no media');
      },
    });
    expect(p.shell).toBe('phone');
  });

  it('keeps the visual viewport separate from the layout viewport', () => {
    const env = viewportEnv(390, 844, true, TOUCH);
    env.getViewport = () => ({ width: 390, height: 844, visualWidth: 390, visualHeight: 500 });
    const p = measureCapabilities(env);
    expect(p.space.height).toBe(844);
    expect(p.space.visualHeight).toBe(500);
    expect(p.shell).toBe('phone');
  });
});

describe('input and hover', () => {
  it('mouse only: fine primary pointer, hover, not hybrid', () => {
    const p = measureCapabilities(viewportEnv(1280, 800, false, MOUSE));
    expect(p.input).toMatchObject({
      primaryPointer: 'fine',
      anyFinePointer: true,
      anyCoarsePointer: false,
      isHybridPointer: false,
      keyboardSupported: true,
    });
    expect(p.hover).toEqual({ canHover: true, anyHover: true });
  });

  it('touch only: coarse primary pointer, no hover, keyboard still supported', () => {
    const p = measureCapabilities(viewportEnv(320, 568, true, TOUCH));
    expect(p.input.primaryPointer).toBe('coarse');
    expect(p.input.isHybridPointer).toBe(false);
    expect(p.input.keyboardSupported).toBe(true);
    expect(p.hover).toEqual({ canHover: false, anyHover: false });
  });

  it('hybrid: touch screen laptop with a mouse is hybrid, any-hover separate from hover', () => {
    const p = measureCapabilities(
      viewportEnv(1280, 800, false, {
        '(pointer: coarse)': true,
        '(any-pointer: coarse)': true,
        '(any-pointer: fine)': true,
        '(any-hover: hover)': true,
      }),
    );
    expect(p.input.primaryPointer).toBe('coarse');
    expect(p.input.isHybridPointer).toBe(true);
    expect(p.hover).toEqual({ canHover: false, anyHover: true });
  });

  it('tracks the last pointer type and keyboard modality from DOM events', () => {
    const env = viewportEnv(1280, 800, false, MOUSE);
    env.documentTarget = document;
    const store = createCapabilityStore(env);
    const unsubscribe = store.subscribe(() => undefined);
    expect(store.getSnapshot().input.modality).toBe('initial');

    const down = new Event('pointerdown');
    Object.assign(down, { pointerType: 'pen' });
    document.dispatchEvent(down);
    expect(store.getSnapshot().input).toMatchObject({
      lastPointerType: 'pen',
      modality: 'pointer',
    });

    // Arrow keys and Escape never turn on keyboard modality. Only Tab does.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(store.getSnapshot().input.modality).toBe('pointer');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', ctrlKey: true }));
    expect(store.getSnapshot().input.modality).toBe('pointer');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', metaKey: true }));
    expect(store.getSnapshot().input.modality).toBe('pointer');
    // Safari reaches buttons with Option+Tab. That key is Tab too.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', altKey: true }));
    expect(store.getSnapshot().input.modality).toBe('keyboard');
    document.dispatchEvent(new Event('pointerdown'));
    expect(store.getSnapshot().input.modality).toBe('pointer');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true }));
    expect(store.getSnapshot().input.modality).toBe('keyboard');

    document.dispatchEvent(new Event('touchstart'));
    expect(store.getSnapshot().input).toMatchObject({
      lastPointerType: 'touch',
      modality: 'pointer',
    });
    unsubscribe();
  });
});

describe('user preferences', () => {
  it('defaults: no preference', () => {
    const p = measureCapabilities(viewportEnv(320, 568, true));
    expect(p.preferences).toEqual({
      reducedMotion: false,
      colorScheme: 'light',
      contrast: 'no-preference',
      forcedColors: false,
      reducedData: false,
      textScale: 1,
    });
  });

  it('reads every preference from its own media query', () => {
    const env = viewportEnv(320, 568, true, {
      '(prefers-reduced-motion: reduce)': true,
      '(prefers-color-scheme: dark)': true,
      '(prefers-contrast: more)': true,
      '(forced-colors: active)': true,
      '(prefers-reduced-data: reduce)': true,
    });
    env.getRootFontSizePx = () => 20;
    expect(measureCapabilities(env).preferences).toEqual({
      reducedMotion: true,
      colorScheme: 'dark',
      contrast: 'more',
      forcedColors: true,
      reducedData: true,
      textScale: 1.25,
    });
  });

  it('save-data hint alone turns on reduced data', () => {
    const env = viewportEnv(320, 568, true);
    env.getSaveDataHint = () => true;
    expect(measureCapabilities(env).preferences.reducedData).toBe(true);
  });

  it('preferences do not change the shell kind', () => {
    const env = viewportEnv(1280, 800, false, {
      '(prefers-reduced-data: reduce)': true,
      '(prefers-reduced-motion: reduce)': true,
    });
    expect(measureCapabilities(env).shell).toBe('wide');
  });
});

describe('store and hook', () => {
  it('returns the same object until a value really changes', () => {
    const media = fakeMedia({ [COMPACT_QUERY]: true });
    const env: CapabilityEnvironment = {
      getViewport: () => ({ width: 320, height: 568 }),
      matchMedia: media.matchMedia,
    };
    const store = createCapabilityStore(env);
    let calls = 0;
    const unsubscribe = store.subscribe(() => {
      calls += 1;
    });
    const first = store.getSnapshot();
    media.set('(hover: hover)', false); // same value as before
    expect(store.getSnapshot()).toBe(first);
    expect(calls).toBe(0);

    media.set(COMPACT_QUERY, false);
    expect(store.getSnapshot()).not.toBe(first);
    expect(store.getSnapshot().shell).toBe('wide');
    expect(calls).toBe(1);

    unsubscribe();
    expect(media.listenerCount()).toBe(0);
  });

  it('useCapabilityProfile re-renders when COMPACT_QUERY changes', () => {
    const media = fakeMedia({ [COMPACT_QUERY]: false });
    const env: CapabilityEnvironment = {
      getViewport: () => ({ width: 1280, height: 800 }),
      matchMedia: media.matchMedia,
    };
    const { result } = renderHook(() => useCapabilityProfile({ env }));
    expect(result.current.shell).toBe('wide');
    act(() => media.set(COMPACT_QUERY, true));
    expect(result.current.shell).toBe('phone');
  });
});
