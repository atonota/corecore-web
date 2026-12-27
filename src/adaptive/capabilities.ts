import { COMPACT_QUERY } from '@/shell/layout/useMedia';

import type {
  CapabilityEnvironment,
  CapabilityProfile,
  EventTargetLike,
  HoverCapabilities,
  InputCapabilities,
  InputModality,
  PointerKind,
  ShellKind,
  UserPreferences,
  ViewportSpace,
} from './types';

/**
 * Capability profile engine (AJA-3666, design AJA-3605 section 2).
 * The profile has four independent parts: space, input, hover and user preferences.
 * Nothing comes from the device name or the user-agent. The shell kind comes only from
 * `COMPACT_QUERY`; the engine writes no breakpoint of its own.
 */

/** Baseline size when the viewport cannot be measured (MB-5: the phone shell works everywhere). */
export const BASELINE_WIDTH = 320;
export const BASELINE_HEIGHT = 568;
const BASE_FONT_PX = 16;

const WATCHED_QUERIES = [
  COMPACT_QUERY,
  '(pointer: coarse)',
  '(pointer: fine)',
  '(any-pointer: coarse)',
  '(any-pointer: fine)',
  '(hover: hover)',
  '(any-hover: hover)',
  '(prefers-reduced-motion: reduce)',
  '(prefers-color-scheme: dark)',
  '(prefers-contrast: more)',
  '(forced-colors: active)',
  '(prefers-reduced-data: reduce)',
];

interface Interaction {
  lastPointerType: PointerKind | null;
  modality: InputModality;
}

type Media = ((query: string) => MediaQueryList) | undefined;

/** `null` means the query could not be evaluated. */
function query(mm: Media, q: string): boolean | null {
  if (!mm) return null;
  try {
    return mm(q).matches;
  } catch {
    return null;
  }
}

const is = (mm: Media, q: string) => query(mm, q) === true;

/** Phone unless `COMPACT_QUERY` can be evaluated and says "not compact". */
export function resolveShellKind(mm: Media): ShellKind {
  return query(mm, COMPACT_QUERY) === false ? 'wide' : 'phone';
}

function measureSpace(env: CapabilityEnvironment): ViewportSpace {
  const raw = env.getViewport?.() ?? { width: BASELINE_WIDTH, height: BASELINE_HEIGHT };
  const size = (v: number | undefined, fallback: number) =>
    v !== undefined && Number.isFinite(v) && v > 0 ? Math.round(v) : fallback;
  const width = size(raw.width, BASELINE_WIDTH);
  const height = size(raw.height, BASELINE_HEIGHT);
  return {
    width,
    height,
    visualWidth: size(raw.visualWidth, width),
    visualHeight: size(raw.visualHeight, height),
    shortSide: Math.min(width, height),
    orientation: width > height ? 'landscape' : 'portrait',
  };
}

function measureInput(mm: Media, interaction: Interaction): InputCapabilities {
  const coarse = is(mm, '(pointer: coarse)');
  const fine = is(mm, '(pointer: fine)');
  const anyCoarse = !mm || coarse || is(mm, '(any-pointer: coarse)');
  const anyFine = fine || is(mm, '(any-pointer: fine)');
  return {
    primaryPointer: coarse || (!fine && anyCoarse) ? 'coarse' : fine || anyFine ? 'fine' : 'none',
    anyCoarsePointer: anyCoarse,
    anyFinePointer: anyFine,
    isHybridPointer: anyCoarse && anyFine,
    lastPointerType: interaction.lastPointerType,
    modality: interaction.modality,
    keyboardSupported: true,
  };
}

function measureHover(mm: Media): HoverCapabilities {
  const canHover = is(mm, '(hover: hover)');
  return { canHover, anyHover: canHover || is(mm, '(any-hover: hover)') };
}

/** Reduced-data mode: `prefers-reduced-data: reduce` or the Save-Data hint. */
export function readReducedData(env: CapabilityEnvironment): boolean {
  return is(env.matchMedia, '(prefers-reduced-data: reduce)') || env.getSaveDataHint?.() === true;
}

function measurePreferences(env: CapabilityEnvironment, mm: Media): UserPreferences {
  const rootPx = env.getRootFontSizePx?.() ?? BASE_FONT_PX;
  return {
    reducedMotion: is(mm, '(prefers-reduced-motion: reduce)'),
    colorScheme: is(mm, '(prefers-color-scheme: dark)') ? 'dark' : 'light',
    contrast: is(mm, '(prefers-contrast: more)') ? 'more' : 'no-preference',
    forcedColors: is(mm, '(forced-colors: active)'),
    reducedData: readReducedData(env),
    textScale: Number.isFinite(rootPx) && rootPx > 0 ? rootPx / BASE_FONT_PX : 1,
  };
}

export function measureCapabilities(
  env: CapabilityEnvironment = browserEnv(),
  interaction: Interaction = { lastPointerType: null, modality: 'initial' },
): CapabilityProfile {
  const mm = env.matchMedia;
  return {
    space: measureSpace(env),
    input: measureInput(mm, interaction),
    hover: measureHover(mm),
    preferences: measurePreferences(env, mm),
    shell: resolveShellKind(mm),
  };
}

/** Reads the real browser. Outside a browser every reader is missing, so the result is the phone baseline. */
export function browserEnv(): CapabilityEnvironment {
  if (typeof window === 'undefined') return {};
  return {
    getViewport: () => ({
      width: window.innerWidth,
      height: window.innerHeight,
      visualWidth: window.visualViewport?.width,
      visualHeight: window.visualViewport?.height,
    }),
    ...(typeof window.matchMedia === 'function'
      ? { matchMedia: (q: string) => window.matchMedia(q) }
      : {}),
    getRootFontSizePx: () => parseFloat(getComputedStyle(document.documentElement).fontSize),
    getSaveDataHint: () =>
      (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData ===
      true,
    windowTarget: window,
    documentTarget: document,
    visualViewportTarget: window.visualViewport,
  };
}

/** Shallow equality per profile part, so a new object is made only on a real change. */
function sameProfile(a: CapabilityProfile, b: CapabilityProfile): boolean {
  if (a.shell !== b.shell) return false;
  for (const part of ['space', 'input', 'hover', 'preferences'] as const) {
    const x = a[part] as unknown as Record<string, unknown>;
    const y = b[part] as unknown as Record<string, unknown>;
    for (const key in x) if (x[key] !== y[key]) return false;
  }
  return true;
}

function pointerTypeOf(event: Event): PointerKind | null {
  const t = (event as Partial<PointerEvent>).pointerType;
  return t === 'touch' || t === 'mouse' || t === 'pen' ? t : null;
}

/**
 * Only Tab and Shift+Tab mean keyboard modality. Safari's Option+Tab is the same key, so Alt is
 * allowed (AJA-3822). Ctrl or Meta with Tab does not count.
 */
function isTabKey(event: Event): boolean {
  const e = event as Partial<KeyboardEvent>;
  return e.key === 'Tab' && !e.ctrlKey && !e.metaKey;
}

export interface CapabilityStore {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => CapabilityProfile;
  getServerSnapshot: () => CapabilityProfile;
}

const SERVER_PROFILE = measureCapabilities({});

/**
 * One store per environment, read with `useSyncExternalStore`.
 * Visual focus mode itself is owned by `src/engines/focus-mode`; this store only records modality.
 */
export function createCapabilityStore(env: CapabilityEnvironment = browserEnv()): CapabilityStore {
  let interaction: Interaction = { lastPointerType: null, modality: 'initial' };
  let profile = measureCapabilities(env, interaction);
  const listeners = new Set<() => void>();
  let detach: (() => void) | null = null;

  const refresh = (): boolean => {
    const next = measureCapabilities(env, interaction);
    if (sameProfile(profile, next)) return false;
    profile = next;
    return true;
  };
  const update = () => {
    if (refresh()) for (const listener of listeners) listener();
  };
  const setInteraction = (next: Interaction) => {
    if (
      next.modality !== interaction.modality ||
      next.lastPointerType !== interaction.lastPointerType
    ) {
      interaction = next;
      update();
    }
  };

  const attach = () => {
    const cleanups: (() => void)[] = [];
    const on = (
      target: EventTargetLike | null | undefined,
      type: string,
      fn: EventListener,
      options?: AddEventListenerOptions,
    ) => {
      if (!target) return;
      target.addEventListener(type, fn, options);
      cleanups.push(() => target.removeEventListener(type, fn, options));
    };
    on(env.windowTarget, 'resize', update);
    on(env.windowTarget, 'orientationchange', update);
    on(env.visualViewportTarget, 'resize', update);
    for (const q of WATCHED_QUERIES) {
      try {
        const mql = env.matchMedia?.(q);
        if (mql) {
          mql.addEventListener('change', update);
          cleanups.push(() => mql.removeEventListener('change', update));
        }
      } catch {
        // A query this browser cannot evaluate is skipped; its value stays "no".
      }
    }
    const capture = { capture: true, passive: true };
    on(
      env.documentTarget,
      'pointerdown',
      (e) =>
        setInteraction({
          lastPointerType: pointerTypeOf(e) ?? interaction.lastPointerType,
          modality: 'pointer',
        }),
      capture,
    );
    on(
      env.documentTarget,
      'touchstart',
      () => setInteraction({ lastPointerType: 'touch', modality: 'pointer' }),
      capture,
    );
    on(
      env.documentTarget,
      'keydown',
      (e) => {
        if (isTabKey(e)) setInteraction({ ...interaction, modality: 'keyboard' });
      },
      capture,
    );
    return () => cleanups.forEach((fn) => fn());
  };

  return {
    subscribe(listener) {
      if (listeners.size === 0) refresh();
      listeners.add(listener);
      detach ??= attach();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          detach?.();
          detach = null;
        }
      };
    },
    getSnapshot() {
      if (listeners.size === 0) refresh();
      return profile;
    },
    getServerSnapshot: () => SERVER_PROFILE,
  };
}
