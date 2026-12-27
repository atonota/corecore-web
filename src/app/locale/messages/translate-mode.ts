import { useSyncExternalStore } from 'react';

import type { MessageKey } from './en-GB';

/** Query parameter that requests in-context translation editing mode. Example: `?translate=on`. */
export const TRANSLATE_PARAM = 'translate';

/** Session storage key that keeps the translator's mode choice across in-tab navigation. */
export const TRANSLATE_STORAGE_KEY = 'atonota.translate-mode';

/** Attribute placed on every rendered catalogue text element while translator mode is active. */
export const MESSAGE_KEY_ATTR = 'data-message-key';

/** Unicode Plane 14 tag delimiters used to carry the message key from `useMessage()` to the DOM cleaner. */
const TAG_OPEN = '\u{E0001}';
const TAG_CLOSE = '\u{E007F}';
const TAG_OFFSET = 0xe0000;
const TAG_PATTERN = /\u{E0001}([\u{E0020}-\u{E007E}]+)\u{E007F}/gu;

interface ModeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

/**
 * Reads whether the URL or tab session asked for translation editing mode.
 * Asking for the mode never grants access on its own: the server must still authorize the session.
 */
export function readTranslateChoice(input: {
  search: string;
  storage?: ModeStorage | null;
}): boolean {
  const asked = new URLSearchParams(input.search).get(TRANSLATE_PARAM)?.trim().toLowerCase();
  try {
    if (asked === 'on') {
      input.storage?.setItem(TRANSLATE_STORAGE_KEY, 'on');
      return true;
    }
    if (asked === 'off') {
      if (input.storage?.removeItem) input.storage.removeItem(TRANSLATE_STORAGE_KEY);
      else input.storage?.setItem(TRANSLATE_STORAGE_KEY, 'off');
      return false;
    }
    return input.storage?.getItem(TRANSLATE_STORAGE_KEY) === 'on';
  } catch {
    return asked === 'on';
  }
}

/** Encodes an ASCII catalogue key as invisible Plane 14 tag characters ahead of the formatted message. */
export function markMessageWithKey(key: MessageKey, formatted: string): string {
  let encoded = TAG_OPEN;
  for (let i = 0; i < key.length; i += 1) {
    const code = key.charCodeAt(i);
    if (code >= 0x20 && code <= 0x7e) {
      encoded += String.fromCodePoint(TAG_OFFSET + code);
    }
  }
  encoded += TAG_CLOSE;
  return `${encoded}${formatted}`;
}

/** True when a string carries at least one encoded Plane 14 message key marker. */
export function hasMessageMarker(value: string): boolean {
  return value.includes(TAG_OPEN);
}

/** Decodes all Plane 14 message keys from a string and returns the clean text without markers. */
export function extractMarkedMessages(value: string): { clean: string; keys: string[] } {
  if (!value.includes(TAG_OPEN)) return { clean: value, keys: [] };
  const keys: string[] = [];
  const clean = value.replace(TAG_PATTERN, (_full, payload: string) => {
    let key = '';
    for (const ch of payload) {
      const cp = ch.codePointAt(0);
      if (cp !== undefined) key += String.fromCharCode(cp - TAG_OFFSET);
    }
    if (key && !keys.includes(key)) keys.push(key);
    return '';
  });
  return { clean, keys };
}

type Listener = () => void;

let modeActive = false;
let revision = 0;
const draftsByCatalog = new Map<string, Map<string, string>>();
const listeners = new Set<Listener>();

function emit(): void {
  revision += 1;
  for (const listener of listeners) listener();
}

function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Whether the server has authorized and activated in-context translation editing mode. */
export function isTranslateModeActive(): boolean {
  return modeActive;
}

/** Sets whether translator editing mode is active after server authorization completes. */
export function setTranslateModeActive(active: boolean): void {
  if (modeActive === active) return;
  modeActive = active;
  emit();
}

/** Replaces the loaded server draft map for one target catalogue (for example `tr-TR`). */
export function setTranslationDrafts(
  catalog: string,
  drafts: Readonly<Record<string, string>>,
): void {
  const next = new Map<string, string>();
  for (const [key, value] of Object.entries(drafts)) {
    if (typeof value === 'string' && value.trim() !== '') next.set(key, value);
  }
  draftsByCatalog.set(catalog, next);
  emit();
}

/** Stores one saved draft translation and triggers an immediate UI update. */
export function setTranslationDraft(catalog: string, key: MessageKey, text: string): void {
  let bucket = draftsByCatalog.get(catalog);
  if (!bucket) {
    bucket = new Map<string, string>();
    draftsByCatalog.set(catalog, bucket);
  }
  if (bucket.get(key) === text) return;
  bucket.set(key, text);
  emit();
}

/** Looks up an active draft override for `(catalog, key)`. */
export function getTranslationDraft(catalog: string, key: MessageKey): string | undefined {
  return draftsByCatalog.get(catalog)?.get(key);
}

/** Resets active mode and all in-memory draft translations (used on sign-out and test cleanup). */
export function resetTranslateMode(): void {
  const changed = modeActive || draftsByCatalog.size > 0;
  modeActive = false;
  draftsByCatalog.clear();
  if (changed) emit();
}

/** Subscribes React components to translator mode activation and live draft edits. */
export function useTranslateModeSnapshot(): { active: boolean; revision: number } {
  const currentRevision = useSyncExternalStore(
    subscribe,
    () => revision,
    () => 0,
  );
  return { active: modeActive, revision: currentRevision };
}
