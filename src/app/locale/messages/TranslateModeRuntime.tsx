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

import type { ApiClient } from '@/api';
import { BottomSheet, Button, Input } from '@/components/controls';
import { countGraphemes } from '@/components/controls/text-count';

import { useLanguage } from '../language-context';
import { localeBundle } from '../locale-map';
import type { MessageKey } from './en-GB';
import { formatMessage, MessageFormatError, messageArguments } from './format-message';
import { CATALOGS, loadBundledCatalog, SOURCE_CATALOG, useMessageTemplate } from './index';
import { defaultMetadata } from './metadata';
import {
  MESSAGE_KEY_ATTR,
  TAG_OFFSET,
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
  'button, a[href], summary, [role="button"], [role="link"], [role="checkbox"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="option"], [role="radio"], [role="switch"], [role="tab"]';

/**
 * Hidden or screen-reader-only announcement nodes must still have invisible Plane 14 markers
 * stripped, but must never enter the visible tab order or receive `data-message-key`.
 */
const HIDDEN_FROM_SIGHT_SELECTOR =
  '[aria-hidden="true"], [hidden], .tour-announce, .atonota-visually-hidden, .ai-visually-hidden';

const NATIVE_FOCUSABLE =
  'button:not(:disabled), a[href], input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), summary';
const FOCUSABLE_SELECTOR = `${NATIVE_FOCUSABLE}, [tabindex]:not([tabindex="-1"])`;
const TEXT_CONTROL =
  'textarea:not(:disabled):not([readonly]), input:not(:disabled):not([readonly]):not([type="button"], [type="submit"], [type="reset"], [type="checkbox"], [type="radio"], [type="range"], [type="color"], [type="file"], [type="image"], [type="hidden"])';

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

function isFocusableElement(el: HTMLElement): boolean {
  return el.isContentEditable || el.matches(FOCUSABLE_SELECTOR);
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
  return el.isContentEditable || el.matches(TEXT_CONTROL);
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
      (button.tagName === 'BUTTON' || button.tagName === 'A') &&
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
    if (!parent || !key || parent.closest(`${EDITOR}, script, style, noscript`)) continue;
    const host = hostForTextNode(parent, key);
    if (isHiddenFromSight(host)) continue;
    host.setAttribute(MESSAGE_KEY_ATTR, key);
    host.removeAttribute(KEY_SOURCE_ATTR);
    ensureKeyboardFocusable(host);
  }

  const elements = [root, ...Array.from(root.querySelectorAll<HTMLElement>('*'))];
  for (const el of elements) {
    const insideEditor = el.closest(EDITOR) !== null;
    for (const attr of CHECKED_ATTRIBUTES) {
      const { clean, keys } = extractMarkedMessages(el.getAttribute(attr) ?? '');
      if (!keys.length) continue;
      el.setAttribute(attr, clean);
      const key = keys[0];
      if (!insideEditor && key && !el.hasAttribute(MESSAGE_KEY_ATTR) && !isHiddenFromSight(el)) {
        el.setAttribute(MESSAGE_KEY_ATTR, key);
        if (!LEAF_CONTROLS.has(el.tagName)) {
          el.setAttribute(KEY_SOURCE_ATTR, 'attr');
        }
        ensureKeyboardFocusable(el);
      }
    }
  }
}

const ADDED_ATTRS = [MESSAGE_KEY_ATTR, KEY_SOURCE_ATTR, TABINDEX_ADDED_ATTR, SELECTED_ATTR];

function clearDomMessageKeys(root: HTMLElement): void {
  for (const el of root.querySelectorAll(
    `[${MESSAGE_KEY_ATTR}], [${TABINDEX_ADDED_ATTR}], [${SELECTED_ATTR}]`,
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
function resolveMessageTarget(target: Element, via: 'pointer' | 'keyboard'): HTMLElement | null {
  const direct = target.closest<HTMLElement>(`[${MESSAGE_KEY_ATTR}]`);
  const switchRoot = target.closest<HTMLElement>('[role="switch"]');
  if (switchRoot && (!direct || switchRoot.contains(direct))) {
    const checked = switchRoot.getAttribute('aria-checked') === 'true';
    const activeSlot = switchRoot.querySelector<HTMLElement>(
      checked
        ? `.ant-switch-inner-checked[${MESSAGE_KEY_ATTR}]`
        : `.ant-switch-inner-unchecked[${MESSAGE_KEY_ATTR}]`,
    );
    if (activeSlot) return activeSlot;
  }

  const nested =
    direct ??
    target
      .closest<HTMLElement>('button, a, label, [role="switch"]')
      ?.querySelector<HTMLElement>(`[${MESSAGE_KEY_ATTR}]`) ??
    null;
  if (!nested || isHiddenFromSight(nested)) return null;
  if (nested.getAttribute(KEY_SOURCE_ATTR) === 'attr') {
    // Non-leaf containers with only an accessible attribute key (`<section aria-label>`, `<form aria-label>`)
    // must not hijack clicks on non-catalogue child text inside them; direct container focus/click still works.
    if (via === 'pointer' && target !== nested) return null;
    if (via === 'keyboard' && target !== nested) return null;
  }
  return nested;
}

/** Collects all distinct catalogue message keys owned by the same multi-state interactive control. */
function collectRelatedKeys(selected: HTMLElement, activeKey: MessageKey): readonly MessageKey[] {
  const owner = selected.closest<HTMLElement>('[role="switch"], button, a');
  if (!owner) return [activeKey];
  const keys: MessageKey[] = [];
  const candidates = [
    ...(owner.hasAttribute(MESSAGE_KEY_ATTR) ? [owner] : []),
    ...Array.from(owner.querySelectorAll<HTMLElement>(`[${MESSAGE_KEY_ATTR}]`)),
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

function isImeComposing(event: { isComposing?: boolean; keyCode?: number }): boolean {
  return Boolean(event.isComposing) || event.keyCode === 229;
}

function hasMatchingPlaceholders(source: string, candidate: string): boolean {
  try {
    const expected = messageArguments(source).sort();
    const actual = messageArguments(candidate).sort();
    return expected.length === actual.length && expected.every((name, idx) => name === actual[idx]);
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
  onSelectKey: (nextKey: MessageKey) => void;
  onClose: () => void;
}

/** Form inside the shared `BottomSheet`; the sheet gives the modal layer, focus trap and Escape. */
function TranslateEditorForm({
  api,
  catalog,
  messageKey,
  relatedKeys,
  serverMeta,
  saveAbortRef,
  onSelectKey,
  onClose,
}: EditorFormProps) {
  const text = texts[useLanguage()];
  const id = useId();
  const textareaRef = useRef<TextAreaRef>(null);
  const mountedRef = useRef(true);

  const sourceText = sourceTextOf(messageKey);
  const meta = { ...defaultMetadata(sourceText), ...serverMeta };

  const [draft, setDraft] = useState(useMessageTemplate(messageKey));
  const [submitError, setSubmitError] = useState<'empty' | 'format' | 'saveFailed' | null>(null);
  const [saving, setSaving] = useState(false);

  // Runs after the sheet focuses its heading, so the draft field takes the focus.
  useEffect(() => {
    mountedRef.current = true;
    textareaRef.current?.focus();
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const charCount = countGraphemes(draft, catalog);
  const overLimit = charCount > meta.maxLength;
  const warningMessage = overLimit
    ? formatMessage(catalog, text.over, { max: meta.maxLength })
    : submitError && text[submitError];

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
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
      if (ctrl.signal.aborted || !mountedRef.current) return;
      setTranslationDraft(catalog, messageKey, saved);
      onClose();
    } catch {
      if (!ctrl.signal.aborted && mountedRef.current) setSubmitError('saveFailed');
    } finally {
      if (saveAbortRef.current === ctrl) saveAbortRef.current = null;
      if (mountedRef.current && !ctrl.signal.aborted) setSaving(false);
    }
  };

  return (
    <form
      className="translate-sheet__form"
      data-translate-editor="true"
      onSubmit={(e) => void handleSubmit(e)}
      noValidate
    >
      <div className="translate-sheet__body">
        <dl className="translate-sheet__meta">
          <div className="translate-sheet__meta-item">
            <dt className="translate-sheet__meta-label">{text.key}</dt>
            <dd className="translate-sheet__meta-value">
              <span data-testid="translate-key">{messageKey}</span>
              {relatedKeys.length > 1 ? (
                <div className="translate-sheet__related" data-testid="translate-related-keys">
                  {relatedKeys.map((relatedKey) => (
                    <Button
                      key={relatedKey}
                      htmlType="button"
                      type={relatedKey === messageKey ? 'primary' : 'default'}
                      aria-pressed={relatedKey === messageKey}
                      disabled={saving}
                      onClick={() => onSelectKey(relatedKey)}
                    >
                      {relatedKey}
                    </Button>
                  ))}
                </div>
              ) : null}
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
            status={warningMessage ? 'error' : ''}
            aria-invalid={warningMessage ? true : undefined}
            aria-describedby={[id + 'source', id + 'context', id + 'limit']
              .concat(warningMessage ? id + 'alert' : [])
              .join(' ')}
            onChange={(event) => {
              setDraft(event.target.value);
              setSubmitError(null);
            }}
          />
        </div>
      </div>

      {warningMessage ? (
        <Alert
          id={id + 'alert'}
          className="translate-sheet__alert"
          type="error"
          showIcon
          role="alert"
          message={warningMessage}
        />
      ) : null}

      <div className="translate-sheet__actions">
        <Button htmlType="button" onClick={onClose}>
          {text.cancel}
        </Button>
        <Button type="primary" htmlType="submit" loading={saving} disabled={saving}>
          {text.save}
        </Button>
      </div>
    </form>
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
  const selectedRef = useRef<HTMLElement | null>(null);
  const focusReturnRef = useRef<HTMLElement | null>(null);
  const saveAbortRef = useRef<AbortController | null>(null);

  const openEditorForTarget = useCallback(
    (selected: HTMLElement, key: MessageKey, rawFocusSource?: HTMLElement | null) => {
      if (selectedRef.current && selectedRef.current !== selected) {
        selectedRef.current.removeAttribute(SELECTED_ATTR);
      }
      selectedRef.current = selected;
      selected.setAttribute(SELECTED_ATTR, 'true');

      const candidate =
        rawFocusSource && isFocusableElement(rawFocusSource) ? rawFocusSource : null;
      focusReturnRef.current =
        candidate ??
        (isFocusableElement(selected)
          ? selected
          : selected.closest<HTMLElement>(FOCUSABLE_SELECTOR));
      setRelatedKeys(collectRelatedKeys(selected, key));
      setActiveKey(key);
    },
    [],
  );

  // `BottomSheet` returns the focus to `focusReturnRef` after it closes.
  const closeEditor = useCallback(() => {
    saveAbortRef.current?.abort();
    selectedRef.current?.removeAttribute(SELECTED_ATTR);
    selectedRef.current = null;
    setActiveKey(null);
  }, []);

  useEffect(() => {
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
    return () => {
      ctrl.abort();
    };
  }, [api, user, catalog]);

  useEffect(() => {
    return () => {
      resetTranslateMode();
      document.documentElement.removeAttribute('data-translate-mode');
      clearDomMessageKeys(document.body);
    };
  }, []);

  useLayoutEffect(() => {
    if (!authorized) {
      document.documentElement.removeAttribute('data-translate-mode');
      clearDomMessageKeys(document.body);
      return undefined;
    }
    document.documentElement.setAttribute('data-translate-mode', 'on');
    syncDomMessageKeys(document.body);

    const observer = new MutationObserver(() => {
      syncDomMessageKeys(document.body);
    });
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...CHECKED_ATTRIBUTES],
    });
    return () => {
      observer.disconnect();
    };
  }, [authorized, catalog]);

  useEffect(() => {
    if (!authorized) return undefined;

    const openFor = (event: Event, target: Element, via: 'pointer' | 'keyboard') => {
      if (target.closest(EDITOR)) return;
      const resolved = resolveMessageTarget(target, via);
      if (!resolved || (via === 'pointer' && isTextControl(resolved))) return;
      const rawKey = resolved.getAttribute(MESSAGE_KEY_ATTR);
      if (!rawKey || !isMessageKey(rawKey)) return;
      event.preventDefault();
      event.stopPropagation();
      openEditorForTarget(resolved, rawKey, target instanceof HTMLElement ? target : null);
    };

    // Alt+Click passes interaction through so translators can also toggle controls on desktop.
    const handleClick = (event: MouseEvent) => {
      if (!event.altKey && event.target instanceof Element) {
        openFor(event, event.target, 'pointer');
      }
    };

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      const target = event.target;
      if (event.defaultPrevented || event.altKey || isImeComposing(event)) return;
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
      openFor(event, target, 'keyboard');
    };

    document.addEventListener('click', handleClick, true);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('click', handleClick, true);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [authorized, openEditorForTarget]);

  const open = authorized && activeKey !== null;
  return (
    <BottomSheet
      open={open}
      title={texts[language].title}
      onClose={closeEditor}
      returnFocus={focusReturnRef}
    >
      {open ? (
        <TranslateEditorForm
          key={`${catalog}:${activeKey}`}
          api={api}
          catalog={catalog}
          messageKey={activeKey}
          relatedKeys={relatedKeys}
          serverMeta={serverMeta[activeKey]}
          saveAbortRef={saveAbortRef}
          onSelectKey={setActiveKey}
          onClose={closeEditor}
        />
      ) : null}
    </BottomSheet>
  );
}
