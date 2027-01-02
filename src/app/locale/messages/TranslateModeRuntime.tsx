import { X } from '@phosphor-icons/react';
import { Alert } from 'antd';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentRef,
  type FormEvent,
  type MutableRefObject,
} from 'react';
import { createPortal } from 'react-dom';

import type { ApiClient } from '@/api';
import { Button, Input } from '@/components/controls';
import { countGraphemes } from '@/components/controls/text-count';
import { setKeyboardFocusMode } from '@/engines/focus-mode';

import { useLanguage } from '../language-context';
import { localeBundle } from '../locale-map';
import type { MessageKey } from './en-GB';
import { formatMessage, MessageFormatError, messageArguments } from './format-message';
import { CATALOGS, loadBundledCatalog, SOURCE_CATALOG, useMessageTemplate } from './index';
import { defaultMetadata } from './metadata';
import {
  MESSAGE_KEY_ATTR,
  TAG_OFFSET,
  TRANSLATE_PARAM,
  readTranslateChoice,
  resetTranslateMode,
  setTranslateModeActive,
  setTranslationDraft,
  setTranslationDrafts,
} from './translate-mode';
import {
  loadTranslationSession,
  saveTranslationDraft,
  type ServerMessageMetadata,
} from './translation-client';
import texts from './translate-editor.json';

import './translate-editor.css';

type TextAreaRef = ComponentRef<typeof Input.TextArea>;

// `tsconfig.node.json` reaches this file through `Root.tsx` without the `DOM.Iterable` library.
// This type-only declaration lets that check iterate node lists; it emits no code.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- merges with the DOM type.
  interface NodeListOf<TNode extends Node> extends Iterable<TNode> {}
}

const CHECKED_ATTRIBUTES = ['aria-label', 'placeholder', 'title', 'alt'] as const;
/** Marks the editor form so its own text is never tagged or opened as catalogue text. */
const EDITOR = '[data-translate-editor]';
const KEY_SOURCE_ATTR = 'data-message-key-source';
const SELECTED_ATTR = 'data-translate-selected';
const TABINDEX_ADDED_ATTR = 'data-translate-tabindex';
const LEAF_CONTROLS = new Set(['INPUT', 'TEXTAREA', 'BUTTON', 'A', 'IMG', 'SUMMARY']);

/**
 * Interactive ARIA widgets whose descendants are presentational and must not receive a nested
 * `tabindex="0"` (keyboard access reaches them through the owning widget).
 */
const PRESENTATIONAL_WIDGET_SELECTOR =
  'button,a[href],summary,[role=button],[role=link],[role=checkbox],[role^=menuitem],[role=option],[role=radio],[role=switch],[role=tab]';

/**
 * Hidden or screen-reader-only announcement nodes must still have invisible Plane 14 markers
 * stripped, but must never enter the visible tab order or receive `data-message-key`.
 */
const HIDDEN_FROM_SIGHT_SELECTOR =
  '[aria-hidden=true],[hidden],.tour-announce,.atonota-visually-hidden,.ai-visually-hidden,.shell-vh';

const NATIVE_FOCUSABLE =
  'button:not(:disabled),a[href],input:not(:disabled):not([type=hidden]),select:not(:disabled),textarea:not(:disabled),summary';
const FOCUSABLE_SELECTOR = `${NATIVE_FOCUSABLE},[tabindex]:not([tabindex="-1"])`;
/** Input types that take typed text. */
const TEXT_INPUT =
  /^(text|search|email|url|tel|password|number|date|datetime-local|month|time|week)$/;

const TAG_PATTERN = /\u{E0001}([\u{E0020}-\u{E007E}]+)\u{E007F}/gu;

/** Decodes the Plane 14 message keys of `useMessage()` and returns the text without them. */
function extractMarkedMessages(value: string): { clean: string; keys: string[] } {
  const keys: string[] = [];
  const clean = value.replace(TAG_PATTERN, (_full, payload: string) => {
    const key = String.fromCharCode(
      ...Array.from(payload, (ch) => (ch.codePointAt(0) ?? 0) - TAG_OFFSET),
    );
    if (!keys.includes(key)) keys.push(key);
    return '';
  });
  return { clean, keys };
}

/**
 * Source (en-GB) text of a key. The runtime waits for the source chunk before it opens, so it never
 * imports `./en-GB` itself: a value import would add a second en-GB chunk for every English user.
 */
function sourceTextOf(key: MessageKey): string {
  return CATALOGS[SOURCE_CATALOG]?.[key] ?? key;
}

function isMessageKey(value: string): value is MessageKey {
  return Object.hasOwn(CATALOGS[SOURCE_CATALOG] ?? {}, value);
}

function isHiddenFromSight(el: HTMLElement): boolean {
  return el.closest(HIDDEN_FROM_SIGHT_SELECTOR) !== null;
}

/** Gives a catalogue text a tab stop unless it already has one or its widget owns the focus. */
function ensureKeyboardFocusable(host: HTMLElement): void {
  if (
    isHiddenFromSight(host) ||
    host.hasAttribute('tabindex') ||
    host.isContentEditable ||
    host.matches(NATIVE_FOCUSABLE) ||
    host.parentElement?.closest(PRESENTATIONAL_WIDGET_SELECTOR)
  ) {
    return;
  }
  host.setAttribute('tabindex', '0');
  host.setAttribute(TABINDEX_ADDED_ATTR, 'true');
}

function isTextControl(el: HTMLElement): boolean {
  return (
    el.isContentEditable ||
    ((el instanceof HTMLTextAreaElement ||
      (el instanceof HTMLInputElement && TEXT_INPUT.test(el.type))) &&
      !el.disabled &&
      !el.readOnly)
  );
}

/**
 * Chooses the DOM element that receives `data-message-key` for a marked text node.
 * When Ant Design wraps a button's single label inside `.ant-btn > span`, the button itself
 * receives the attribute so there is a single target with the full touch area.
 */
function hostForTextNode(parent: HTMLElement, key: string): HTMLElement {
  if (parent.tagName === 'SPAN') {
    const button = parent.parentElement;
    const existing = button?.getAttribute(MESSAGE_KEY_ATTR);
    if (
      button &&
      /^(BUTTON|A)$/.test(button.tagName) &&
      (existing === null || existing === key) &&
      button.querySelectorAll('span').length === 1
    ) {
      return button;
    }
  }
  return parent;
}

/**
 * Strips invisible Plane 14 markers from DOM text nodes and attributes, and sets `data-message-key`
 * on every visible rendered catalogue text element outside the editor sheet itself.
 */
function syncDomMessageKeys(root: HTMLElement): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    // Only a changed node is written back; a write wakes the MutationObserver again.
    const { clean, keys } = extractMarkedMessages(node.nodeValue ?? '');
    if (!keys.length) continue;
    node.nodeValue = clean;
    const parent = node.parentElement;
    const key = keys[0];
    if (!parent || !key || parent.closest(`${EDITOR},script,style,noscript`)) continue;
    const host = hostForTextNode(parent, key);
    if (isHiddenFromSight(host)) continue;
    host.setAttribute(MESSAGE_KEY_ATTR, key);
    host.removeAttribute(KEY_SOURCE_ATTR);
    ensureKeyboardFocusable(host);
  }

  const elements = [root, ...root.querySelectorAll<HTMLElement>('*')];
  for (const el of elements) {
    // A key that came from an attribute follows that attribute (for example a toggled `aria-label`).
    // A key from visible text wins; the first attribute of one pass wins over the next ones.
    let free = !el.hasAttribute(MESSAGE_KEY_ATTR) || el.hasAttribute(KEY_SOURCE_ATTR);
    for (const attr of CHECKED_ATTRIBUTES) {
      const { clean, keys } = extractMarkedMessages(el.getAttribute(attr) ?? '');
      if (!keys.length) continue;
      el.setAttribute(attr, clean);
      const key = keys[0];
      if (free && key && !el.closest(EDITOR) && !isHiddenFromSight(el)) {
        free = false;
        el.setAttribute(MESSAGE_KEY_ATTR, key);
        el.setAttribute(KEY_SOURCE_ATTR, LEAF_CONTROLS.has(el.tagName) ? 'leaf' : 'attr');
        ensureKeyboardFocusable(el);
      }
    }
  }
}

const ADDED_ATTRS = [MESSAGE_KEY_ATTR, KEY_SOURCE_ATTR, TABINDEX_ADDED_ATTR, SELECTED_ATTR];

/** Removes the mode flag and every attribute the runtime added to the page. */
function clearDomMessageKeys(root: HTMLElement): void {
  document.documentElement.removeAttribute('data-translate-mode');
  for (const el of root.querySelectorAll(
    `[${MESSAGE_KEY_ATTR}],[${TABINDEX_ADDED_ATTR}],[${SELECTED_ATTR}]`,
  )) {
    if (el.hasAttribute(TABINDEX_ADDED_ATTR)) el.removeAttribute('tabindex');
    for (const attr of ADDED_ATTRS) el.removeAttribute(attr);
  }
}

/**
 * Finds the catalogue message element corresponding to a pointer or keyboard interaction target.
 * Multi-state `<Switch>` tracks keep both checked and unchecked labels in the DOM; the currently
 * visible `aria-checked` state opens first while sibling keys remain switchable inside the sheet.
 */
function resolveMessageTarget(target: Element): HTMLElement | null {
  const direct = target.closest<HTMLElement>(`[${MESSAGE_KEY_ATTR}]`);
  const switchRoot = target.closest<HTMLElement>('[role=switch]');
  if (switchRoot && (!direct || switchRoot.contains(direct))) {
    const state = switchRoot.getAttribute('aria-checked') === 'true' ? 'checked' : 'unchecked';
    const activeSlot = switchRoot.querySelector<HTMLElement>(
      `.ant-switch-inner-${state}[${MESSAGE_KEY_ATTR}]`,
    );
    if (activeSlot) return activeSlot;
  }

  const nested =
    direct ??
    target
      .closest<HTMLElement>('button,a,label,[role=switch],[role^=menuitem]')
      ?.querySelector<HTMLElement>(`[${MESSAGE_KEY_ATTR}]`);
  // Non-leaf containers with only an accessible attribute key (`<section aria-label>`, `<form aria-label>`)
  // must not hijack clicks on non-catalogue child text inside them; direct container focus/click still works.
  if (
    !nested ||
    isHiddenFromSight(nested) ||
    (target !== nested && nested.getAttribute(KEY_SOURCE_ATTR) === 'attr')
  ) {
    return null;
  }
  return nested;
}

/** Collects all distinct catalogue message keys owned by the same multi-state interactive control. */
function collectRelatedKeys(selected: HTMLElement, activeKey: MessageKey): readonly MessageKey[] {
  const owner = selected.closest<HTMLElement>('[role=switch],button,a');
  if (!owner) return [activeKey];
  const keys: MessageKey[] = [];
  const candidates = [
    ...(owner.hasAttribute(MESSAGE_KEY_ATTR) ? [owner] : []),
    ...owner.querySelectorAll<HTMLElement>(`[${MESSAGE_KEY_ATTR}]`),
  ];
  for (const el of candidates) {
    const raw = el.getAttribute(MESSAGE_KEY_ATTR);
    if (raw && isMessageKey(raw) && !keys.includes(raw)) {
      keys.push(raw);
    }
  }
  if (!keys.includes(activeKey)) keys.unshift(activeKey);
  return keys;
}

function hasMatchingPlaceholders(source: string, candidate: string): boolean {
  try {
    return (
      messageArguments(source, true).sort().join() ===
      messageArguments(candidate, true).sort().join()
    );
  } catch (error) {
    if (error instanceof MessageFormatError) return false;
    throw error;
  }
}

interface EditorFormProps {
  api: Pick<ApiClient, 'requestDocument'>;
  catalog: string;
  messageKey: MessageKey;
  relatedKeys: readonly MessageKey[];
  serverMeta: ServerMessageMetadata | undefined;
  /** The runtime aborts the pending save when the sheet closes. */
  saveAbortRef: MutableRefObject<AbortController | null>;
  /** The form puts its unsaved-change check here; the dialog's Escape, backdrop and close button use it. */
  guardRef: MutableRefObject<Guard | null>;
  onSelectKey: (nextKey: MessageKey) => void;
  onRunAction: () => void;
  onClose: () => void;
}

/** Runs `go` now; with a changed text the first try only warns, the next try discards the text. */
type Guard = (go: () => void) => void;

/** Form inside the editor `<dialog>`; the runtime gives the modal layer, focus trap and Escape. */
function TranslateEditorForm({
  api,
  catalog,
  messageKey,
  relatedKeys,
  serverMeta,
  saveAbortRef,
  guardRef,
  onSelectKey,
  onRunAction,
  onClose,
}: EditorFormProps) {
  const text = texts[useLanguage()];
  const id = useId();
  const textareaRef = useRef<TextAreaRef>(null);

  const sourceText = sourceTextOf(messageKey);
  const meta = { ...defaultMetadata(sourceText), ...serverMeta };

  const [initial] = useState(useMessageTemplate(messageKey));
  const [draft, setDraft] = useState(initial);
  const [submitError, setSubmitError] = useState<'empty' | 'format' | 'saveFailed' | null>(null);
  const [saving, setSaving] = useState(false);
  const [warned, setWarned] = useState(false);

  const guard: Guard = (go) => (draft === initial || warned ? go() : setWarned(true));
  useLayoutEffect(() => {
    guardRef.current = guard;
  });

  // A failed save enables the field again; the focus goes back to it.
  useEffect(() => {
    if (!saving && submitError === 'saveFailed') textareaRef.current?.focus();
  }, [saving, submitError]);

  // The draft field takes the focus when the dialog opens.
  // A form that goes away (another key or catalogue) drops its pending save.
  useEffect(() => {
    textareaRef.current?.focus();
    return () => saveAbortRef.current?.abort();
  }, [saveAbortRef]);

  const charCount = countGraphemes(draft, catalog);
  const overLimit = charCount > meta.maxLength;
  const warningMessage = warned
    ? text.unsaved
    : overLimit
      ? formatMessage(catalog, text.over, { max: meta.maxLength })
      : submitError && text[submitError];
  const invalid = !warned && !!warningMessage;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // A save try answers the unsaved-change warning, so its own result shows.
    setWarned(false);
    const trimmed = draft.trim();
    const invalid = overLimit
      ? null
      : !trimmed
        ? 'empty'
        : hasMatchingPlaceholders(sourceText, trimmed)
          ? undefined
          : 'format';
    if (invalid !== undefined) {
      if (invalid) setSubmitError(invalid);
      textareaRef.current?.focus();
      return;
    }
    const ctrl = new AbortController();
    saveAbortRef.current?.abort();
    saveAbortRef.current = ctrl;
    setSaving(true);
    setSubmitError(null);
    try {
      const saved = await saveTranslationDraft(
        api,
        {
          key: messageKey,
          language: catalog,
          sourceText,
          translatedText: trimmed,
          context: meta.context,
          maxLength: meta.maxLength,
        },
        ctrl.signal,
      );
      if (ctrl.signal.aborted) return;
      setTranslationDraft(catalog, messageKey, saved);
      onClose();
    } catch {
      if (ctrl.signal.aborted) return;
      setSubmitError('saveFailed');
      setSaving(false);
    }
  };

  return (
    <form className="translate-sheet__form" onSubmit={(e) => void handleSubmit(e)} noValidate>
      <div className="translate-sheet__body">
        <dl className="translate-sheet__meta">
          <div className="translate-sheet__meta-item">
            <dt className="translate-sheet__meta-label">{text.key}</dt>
            <dd className="translate-sheet__meta-value">
              <span data-testid="translate-key">{messageKey}</span>
              {relatedKeys.length > 1 && (
                <div className="translate-sheet__related" data-testid="translate-related-keys">
                  {relatedKeys.map((relatedKey) => (
                    <Button
                      key={relatedKey}
                      htmlType="button"
                      type={relatedKey === messageKey ? 'primary' : 'default'}
                      aria-pressed={relatedKey === messageKey}
                      disabled={saving}
                      onClick={() => guard(() => onSelectKey(relatedKey))}
                    >
                      {relatedKey}
                    </Button>
                  ))}
                </div>
              )}
            </dd>
          </div>
          {(['source', 'context'] as const).map((field) => (
            <div key={field} className="translate-sheet__meta-item">
              <dt className="translate-sheet__meta-label">{text[field]}</dt>
              <dd
                id={id + field}
                className="translate-sheet__meta-value"
                data-testid={`translate-${field}`}
                lang={SOURCE_CATALOG}
              >
                {field === 'source' ? sourceText : meta.context}
              </dd>
            </div>
          ))}
        </dl>

        <div className="translate-sheet__field">
          <div className="translate-sheet__field-header">
            <label htmlFor={id + 'input'} className="translate-sheet__label">
              {text.translation}
            </label>
            <span id={id + 'limit'} className="translate-sheet__limit">
              <span className="translate-sheet__meta-label">{text.limit}:</span>{' '}
              <span className="translate-sheet__limit-value" data-testid="translate-limit">
                {charCount} / {meta.maxLength}
              </span>
            </span>
          </div>
          <Input.TextArea
            ref={textareaRef}
            id={id + 'input'}
            className="translate-sheet__textarea"
            rows={2}
            value={draft}
            disabled={saving}
            status={invalid ? 'error' : ''}
            aria-invalid={invalid || undefined}
            aria-describedby={`${id}source ${id}context ${id}limit${warningMessage ? ` ${id}alert` : ''}`}
            onChange={(event) => {
              setDraft(event.target.value);
              setSubmitError(null);
              setWarned(false);
            }}
          />
        </div>
      </div>

      {warningMessage && (
        <Alert
          id={id + 'alert'}
          className="translate-sheet__alert"
          type={invalid ? 'error' : 'warning'}
          showIcon
          role="alert"
          message={warningMessage}
        />
      )}

      <div className="translate-sheet__actions">
        <Button htmlType="button" disabled={saving} onClick={() => guard(onRunAction)}>
          {text.action}
        </Button>
        <Button htmlType="button" onClick={() => guard(onClose)}>
          {text.cancel}
        </Button>
        <Button type="primary" htmlType="submit" loading={saving} disabled={saving}>
          {text.save}
        </Button>
      </div>
    </form>
  );
}

/** The topmost open page dialog, `BottomSheet` or antd modal, or the body: they cover the rest. */
function topLayerHost(): HTMLElement {
  return (
    [
      ...document.querySelectorAll<HTMLElement>(
        `dialog[open]:not(${EDITOR}),.atonota-sheet-layer:not([inert]),.ant-modal-wrap`,
      ),
    ].at(-1) ?? document.body
  );
}

export interface TranslateModeRuntimeProps {
  api: Pick<ApiClient, 'requestDocument'>;
  user: string;
}

/**
 * Lazy-loaded runtime for CW-P21 in-context translation editing.
 * Checks permission with the server before activating DOM tagging or opening the editor sheet.
 */
export default function TranslateModeRuntime({ api, user }: TranslateModeRuntimeProps) {
  const language = useLanguage();
  const catalog = localeBundle(language).intl;
  const [authorized, setAuthorized] = useState(false);
  const [serverMeta, setServerMeta] = useState<Readonly<Record<string, ServerMessageMetadata>>>({});
  const [activeKey, setActiveKey] = useState<MessageKey | null>(null);
  const [relatedKeys, setRelatedKeys] = useState<readonly MessageKey[]>([]);
  const [off, setOff] = useState(false);
  const selectedRef = useRef<HTMLElement | null>(null);
  const focusReturnRef = useRef<HTMLElement | null>(null);
  const saveAbortRef = useRef<AbortController | null>(null);
  const guardRef = useRef<Guard | null>(null);
  /** True while the runtime replays the original click, so the click is not taken over. */
  const passRef = useRef(false);
  /** Set by "Run the original action": the action runs before the focus goes back. */
  const replayRef = useRef<HTMLElement | null>(null);
  const [barHost, setBarHost] = useState<HTMLElement | null>(null);
  const titleId = useId();
  const active = authorized && !off;

  const openEditorForTarget = useCallback(
    (selected: HTMLElement, key: MessageKey, rawFocusSource?: HTMLElement | null) => {
      if (selectedRef.current && selectedRef.current !== selected) {
        selectedRef.current.removeAttribute(SELECTED_ATTR);
      }
      selectedRef.current = selected;
      selected.setAttribute(SELECTED_ATTR, 'true');

      // The focus goes back to the tapped control, else to the text or its nearest focusable owner.
      focusReturnRef.current = rawFocusSource?.matches(FOCUSABLE_SELECTOR)
        ? rawFocusSource
        : selected.closest<HTMLElement>(FOCUSABLE_SELECTOR);
      setRelatedKeys(collectRelatedKeys(selected, key));
      setActiveKey(key);
    },
    [],
  );

  // The form drops its pending save when it goes away.
  const closeEditor = useCallback(() => {
    selectedRef.current?.removeAttribute(SELECTED_ATTR);
    selectedRef.current = null;
    guardRef.current = null;
    setActiveKey(null);
  }, []);

  // With no focused element the native close does not move the focus back by itself.
  const showEditor = useCallback((dialog: HTMLDialogElement | null) => {
    if (!dialog) return;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }, []);

  // Touch screens have no Alt+Click: the dialog replays the original click after it closes.
  const runAction = useCallback(() => {
    replayRef.current = selectedRef.current;
    closeEditor();
  }, [closeEditor]);

  const open = active && activeKey !== null;
  // Runs once the dialog has left the DOM, and with it the top layer. The replayed click runs first
  // and once. Focus comes back only if the action did not move it, so a control that opens on focus
  // (`FlyoutItem`) is not toggled shut by the replayed click.
  useEffect(() => {
    if (open) return;
    const target = replayRef.current;
    replayRef.current = null;
    if (target?.isConnected) {
      passRef.current = true;
      // `detail: 1` is a tap, so a menu item opens instead of toggling like a keyboard click.
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
      passRef.current = false;
    }
    const back = focusReturnRef.current;
    const lost = !document.activeElement || document.activeElement === document.body;
    if (lost && back?.isConnected) {
      // A restored focus is no new choice: `FlyoutItem` must not open its panel on it.
      const mute = (event: Event) => event.stopPropagation();
      window.addEventListener('focusin', mute, true);
      back.focus();
      window.removeEventListener('focusin', mute, true);
    }
  }, [open]);

  const requestClose = useCallback(
    () => (guardRef.current ?? ((go) => go()))(closeEditor),
    [closeEditor],
  );

  const turnOff = () => {
    readTranslateChoice({ search: `?${TRANSLATE_PARAM}=off`, storage: sessionStorage });
    const url = new URL(location.href);
    url.searchParams.delete(TRANSLATE_PARAM);
    history.replaceState(history.state, '', url);
    resetTranslateMode();
    setOff(true);
    // The bar and its button go away; the focus goes to the bar's dialog, else to `main`.
    const to = barHost === document.body ? document.getElementById('main') : barHost;
    if (!to) return;
    if (!to.hasAttribute('tabindex')) {
      to.setAttribute('tabindex', '-1');
      to.addEventListener('blur', () => to.removeAttribute('tabindex'), { once: true });
    }
    to.focus();
  };

  useEffect(() => {
    if (off) return undefined;
    const ctrl = new AbortController();
    // The source (en-GB) chunk gives the source text and the key list for demo-only keys too.
    const sourceReady = loadBundledCatalog(SOURCE_CATALOG).catch(() => undefined);
    void Promise.all([loadTranslationSession(api, catalog, ctrl.signal), sourceReady]).then(
      ([result]) => {
        if (ctrl.signal.aborted) return;
        if (!result.authorized) {
          setAuthorized(false);
          setServerMeta({});
          setActiveKey(null);
          resetTranslateMode();
          return;
        }
        setTranslationDrafts(catalog, result.drafts);
        setServerMeta(result.metadata);
        setTranslateModeActive(true);
        setAuthorized(true);
      },
    );
    return () => ctrl.abort();
  }, [api, user, catalog, off]);

  useEffect(() => {
    return () => {
      resetTranslateMode();
      clearDomMessageKeys(document.body);
    };
  }, []);

  useLayoutEffect(() => {
    if (!active) {
      clearDomMessageKeys(document.body);
      return undefined;
    }
    document.documentElement.setAttribute('data-translate-mode', 'on');

    // The mode bar moves into the topmost open page dialog, so it stays usable above its inert page.
    const sync = () => {
      syncDomMessageKeys(document.body);
      setBarHost(topLayerHost());
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...CHECKED_ATTRIBUTES, 'open', 'inert'],
    });
    return () => observer.disconnect();
  }, [active, catalog]);

  useEffect(() => {
    if (!active) return undefined;

    const openFor = (event: Event, target: Element, pointer?: boolean) => {
      if (target.closest(EDITOR)) return;
      const resolved = resolveMessageTarget(target);
      if (!resolved || (pointer && isTextControl(resolved))) return;
      const rawKey = resolved.getAttribute(MESSAGE_KEY_ATTR);
      if (!rawKey || !isMessageKey(rawKey)) return;
      event.preventDefault();
      event.stopPropagation();
      openEditorForTarget(resolved, rawKey, target instanceof HTMLElement ? target : null);
    };

    // Alt+Click passes interaction through so translators can also toggle controls on desktop.
    const handleClick = (event: MouseEvent) => {
      if (!event.altKey && !passRef.current && event.target instanceof Element) {
        openFor(event, event.target, true);
      }
    };

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      const target = event.target;
      const dialog = document.querySelector<HTMLElement>(`dialog${EDITOR}`);
      if (dialog) {
        // Window capture runs first, so a page dialog's own document listener never sees these keys.
        if (event.key === 'Escape' || event.key === 'Tab') event.stopPropagation();
        // Safari reports IME composition only as `keyCode` 229.
        const composing = event.isComposing || event.keyCode === 229;
        if (event.key === 'Escape') {
          // Also with the focus on the body; the native cancel would skip the change check.
          event.preventDefault();
          if (!composing) requestClose();
        } else if (event.key === 'Tab') {
          if (composing || event.defaultPrevented || event.ctrlKey || event.metaKey) return;
          event.preventDefault();
          // The focus-mode engine is one of those listeners; Tab turns the visible focus on here.
          setKeyboardFocusMode(true);
          // WebKit can skip buttons between the ends of the dialog. Follow the full control order.
          const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)].filter(
            (el) => el.tabIndex >= 0 && !el.matches(':disabled') && !isHiddenFromSight(el),
          );
          if (event.shiftKey) items.reverse();
          const current = items.findIndex((el) => el === document.activeElement);
          (items[current + 1] ?? items[0])?.focus();
        }
        return;
      }
      if (event.defaultPrevented || event.altKey || event.isComposing || event.keyCode === 229)
        return;
      if (!(target instanceof Element)) return;
      const modified = event.ctrlKey || event.metaKey;
      const enter = event.key === 'Enter';
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
        // Typing stays active in fields. Only the field's own submit key opens its catalogue text.
        const submitKey = enter && modified === target instanceof HTMLTextAreaElement;
        if (!submitKey || !target.hasAttribute(MESSAGE_KEY_ATTR)) return;
      } else if (
        (target instanceof HTMLElement && target.isContentEditable) ||
        (!enter && event.key !== ' ') ||
        modified ||
        event.shiftKey
      ) {
        return;
      }
      openFor(event, target);
    };

    document.addEventListener('click', handleClick, true);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('click', handleClick, true);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [active, openEditorForTarget, requestClose]);

  const text = texts[language];
  return (
    <>
      {active
        ? createPortal(
            <div className="translate-mode-bar" data-translate-editor="true" role="status">
              <span>{text.mode}</span>
              <Button onClick={turnOff}>{text.turnOff}</Button>
            </div>,
            barHost ?? document.body,
          )
        : null}
      {open
        ? createPortal(
            // Native modal dialog: `showModal()` puts it in the top layer, above a page dialog that is
            // itself modal (`PushSettings`, `RecordSheet`); a body-level layer would stay inert behind it.
            <dialog
              ref={showEditor}
              className="atonota-sheet translate-dialog"
              data-translate-editor="true"
              aria-labelledby={titleId}
              onCancel={(event) => {
                event.preventDefault();
                requestClose();
              }}
              // A click on the dialog itself is a click on the dimmed backdrop; the frame fills the box.
              onClick={(event) => event.target === event.currentTarget && requestClose()}
            >
              <div className="translate-dialog__frame">
                <div className="atonota-sheet-head">
                  <h2 id={titleId} className="atonota-sheet-title">
                    {text.title}
                  </h2>
                  <Button
                    type="text"
                    className="atonota-sheet-close"
                    aria-label={text.close}
                    icon={<X aria-hidden="true" />}
                    onClick={requestClose}
                  />
                </div>
                <div className="atonota-sheet-body">
                  <TranslateEditorForm
                    key={`${catalog}:${activeKey}`}
                    api={api}
                    catalog={catalog}
                    messageKey={activeKey}
                    relatedKeys={relatedKeys}
                    serverMeta={serverMeta[activeKey]}
                    saveAbortRef={saveAbortRef}
                    guardRef={guardRef}
                    onSelectKey={setActiveKey}
                    onRunAction={runAction}
                    onClose={closeEditor}
                  />
                </div>
              </div>
            </dialog>,
            document.body,
          )
        : null}
    </>
  );
}
