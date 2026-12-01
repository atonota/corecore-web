// Focus continuity across a layout switch (AJA-3668, design document AJA-3605 section 5).
// The shell keeps one DOM, so focus normally stays on its element by itself.
// This module is only the fallback from rule 6: if an element really is rebuilt,
// focus and the text selection range are restored on the new element.
// Source: `src/adaptive/focus-continuity.ts` on the old branch (commit b75d496), reduced.

/** An element may name itself for the fallback. Otherwise its `id` is used. */
export const FOCUS_KEY_ATTR = 'data-focus-key';

export interface FocusSnapshot {
  element: HTMLElement;
  key: string | null;
  selection: [number, number, Direction] | null;
}

const FOCUSABLE = 'input, textarea, button, [tabindex]';
// Inside a wrapper a link never wins, even with `tabindex` (AJA-5204).
const INNER = 'input, textarea, button, [tabindex]:not(a)';

type TextControl = HTMLInputElement | HTMLTextAreaElement;
type Direction = 'forward' | 'backward' | 'none';

function isTextControl(el: Element): el is TextControl {
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
}

function readSelection(el: Element): FocusSnapshot['selection'] {
  if (!isTextControl(el)) return null;
  // Some input types (for example `number`) have no selection range.
  // There the browser gives `null` for the start, the end and the direction together.
  // So one check is enough. The direction is kept too (AJA-5204).
  const { selectionStart, selectionEnd, selectionDirection } = el;
  return selectionStart === null
    ? null
    : ([selectionStart, selectionEnd, selectionDirection] as FocusSnapshot['selection']);
}

/** Reads the focused element, its fallback key and its selection range. */
export function snapshotFocus(el: Element | null): FocusSnapshot | null {
  if (!(el instanceof HTMLElement) || el === document.body) return null;
  const key = el.closest(`[${FOCUS_KEY_ATTR}]`)?.getAttribute(FOCUS_KEY_ATTR) ?? (el.id || null);
  return { element: el, key, selection: readSelection(el) };
}

/**
 * Restores focus from a snapshot whose element was removed.
 * Returns `true` only if an element with the same key really took focus.
 * A disabled element does not take focus. The caller then tries its own target.
 */
export function restoreFocus(root: HTMLElement, snap: FocusSnapshot | null): boolean {
  if (!snap?.key || snap.element.isConnected) return false;
  const key = CSS.escape(snap.key);
  const named = root.querySelector<HTMLElement>(`[${FOCUS_KEY_ATTR}="${key}"]`);
  // A link counts only when it carries the key itself. A wrapper or an id never picks a link (AJA-5204).
  const target = named?.matches(`${FOCUSABLE}, a[href]`)
    ? named
    : (named?.querySelector<HTMLElement>(INNER) ??
      root.querySelector<HTMLElement>(`#${key}:not(a)`));
  if (!target) return false;
  target.focus({ preventScroll: true });
  if (snap.selection) {
    try {
      (target as TextControl).setSelectionRange(...snap.selection);
    } catch {
      // The new element has no selection range, for example a button. Focus alone is restored.
    }
  }
  // A disabled element does not take focus. The result tells the caller the truth (AJA-5166).
  return document.activeElement === target;
}
