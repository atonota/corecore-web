/** Shell kind. Only `COMPACT_QUERY` from `src/shell/layout/useMedia.ts` decides it. */
export type ShellKind = 'phone' | 'wide';

export type PrimaryPointer = 'coarse' | 'fine' | 'none';
export type PointerKind = 'touch' | 'mouse' | 'pen';
/** Visual focus modality. Only Tab and Shift+Tab switch to `'keyboard'`. */
export type InputModality = 'initial' | 'keyboard' | 'pointer';

export interface ViewportMeasurement {
  width: number;
  height: number;
  visualWidth?: number | undefined;
  visualHeight?: number | undefined;
}

/** Space: layout viewport, visual viewport, short side and orientation. */
export interface ViewportSpace {
  width: number;
  height: number;
  visualWidth: number;
  visualHeight: number;
  shortSide: number;
  orientation: 'portrait' | 'landscape';
}

/** Input. The keyboard is always assumed; it is never derived from pointer queries. */
export interface InputCapabilities {
  primaryPointer: PrimaryPointer;
  anyCoarsePointer: boolean;
  anyFinePointer: boolean;
  isHybridPointer: boolean;
  lastPointerType: PointerKind | null;
  modality: InputModality;
  keyboardSupported: true;
}

export interface HoverCapabilities {
  canHover: boolean;
  anyHover: boolean;
}

export interface UserPreferences {
  reducedMotion: boolean;
  colorScheme: 'light' | 'dark';
  contrast: 'no-preference' | 'more';
  forcedColors: boolean;
  reducedData: boolean;
  textScale: number;
}

export interface CapabilityProfile {
  space: ViewportSpace;
  input: InputCapabilities;
  hover: HoverCapabilities;
  preferences: UserPreferences;
  shell: ShellKind;
}

/** Minimal event target used for DOM subscriptions (window, document, visualViewport). */
export interface EventTargetLike {
  addEventListener: (
    type: string,
    listener: EventListener,
    options?: boolean | AddEventListenerOptions,
  ) => void;
  removeEventListener: (
    type: string,
    listener: EventListener,
    options?: boolean | EventListenerOptions,
  ) => void;
}

/** Injectable measurement environment. A missing reader means "cannot be measured". */
export interface CapabilityEnvironment {
  getViewport?: () => ViewportMeasurement;
  matchMedia?: (query: string) => MediaQueryList;
  getRootFontSizePx?: () => number;
  getSaveDataHint?: () => boolean;
  windowTarget?: EventTargetLike | null;
  documentTarget?: EventTargetLike | null;
  visualViewportTarget?: EventTargetLike | null;
}
