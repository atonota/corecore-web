import { X } from '@phosphor-icons/react';
import { Alert } from 'antd';
import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentRef,
  type FormEvent,
} from 'react';
import { createPortal } from 'react-dom';

import type { ApiClient } from '@/api';
import { Button, Input } from '@/components/controls';
import { countGraphemes } from '@/components/controls/text-count';

import { useLanguage } from '../language-context';
import { localeBundle } from '../locale-map';
import { enGB, type MessageKey } from './en-GB';
import { MessageFormatError, messageArguments, type MessageValues } from './format-message';
import { CATALOGS, loadBundledCatalog, SOURCE_CATALOG, translate } from './index';
import { defaultMetadata } from './metadata';
import {
  extractMarkedMessages,
  getTranslationDraft,
  hasMessageMarker,
  MESSAGE_KEY_ATTR,
  resetTranslateMode,
  setTranslateModeActive,
  setTranslationDraft,
  setTranslationDrafts,
} from './translate-mode';
import {
  loadTranslationSession,
  resolveEntryMetadata,
  saveTranslationDraft,
  type ServerMessageMetadata,
} from './translation-client';

import './translate-editor.css';

type TextAreaRef = ComponentRef<typeof Input.TextArea>;

const CHECKED_ATTRIBUTES = ['aria-label', 'placeholder', 'title', 'alt'] as const;
const PORTAL_ATTR = 'data-translate-portal';
const EDITOR_ATTR = 'data-translate-editor';
const BACKDROP_ATTR = 'data-translate-backdrop';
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

const FOCUSABLE_SELECTOR =
  'button:not(:disabled), a[href], input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]:not([tabindex="-1"])';

/** Source (en-GB) text of a key. Demo keys live only in the loaded source catalogue chunk. */
function sourceTextOf(key: MessageKey): string {
  const loaded = CATALOGS[SOURCE_CATALOG]?.[key];
  if (loaded !== undefined) return loaded;
  return Object.hasOwn(enGB, key) ? enGB[key as keyof typeof enGB] : key;
}

function isMessageKey(value: string): value is MessageKey {
  return Object.hasOwn(enGB, value) || Object.hasOwn(CATALOGS[SOURCE_CATALOG] ?? {}, value);
}

function isHiddenFromSight(el: HTMLElement): boolean {
  return el.closest(HIDDEN_FROM_SIGHT_SELECTOR) !== null;
}

function isNativelyFocusable(el: HTMLElement): boolean {
  if (el.hasAttribute('tabindex') && !el.hasAttribute(TABINDEX_ADDED_ATTR)) {
    return el.tabIndex >= 0;
  }
  if (
    el instanceof HTMLButtonElement ||
    el instanceof HTMLInputElement ||
    el instanceof HTMLSelectElement ||
    el instanceof HTMLTextAreaElement
  ) {
    return !el.disabled && (!(el instanceof HTMLInputElement) || el.type !== 'hidden');
  }
  if (el instanceof HTMLAnchorElement) {
    return el.hasAttribute('href');
  }
  return el.tagName === 'SUMMARY' || el.isContentEditable;
}

function isFocusableElement(el: HTMLElement): boolean {
  if (isNativelyFocusable(el)) return true;
  return el.getAttribute('tabindex') !== null && el.tabIndex >= 0;
}

function ensureKeyboardFocusable(host: HTMLElement): void {
  if (isHiddenFromSight(host)) return;
  if (isNativelyFocusable(host)) return;
  if (host.parentElement?.closest(PRESENTATIONAL_WIDGET_SELECTOR)) return;
  if (!host.hasAttribute('tabindex')) {
    host.setAttribute('tabindex', '0');
    host.setAttribute(TABINDEX_ADDED_ATTR, 'true');
  }
}

const NON_TEXT_INPUT_TYPES = new Set([
  'button',
  'submit',
  'reset',
  'checkbox',
  'radio',
  'range',
  'color',
  'file',
  'image',
  'hidden',
]);

function isEditableTextControl(el: Element): boolean {
  if (el instanceof HTMLTextAreaElement) return !el.disabled && !el.readOnly;
  if (el instanceof HTMLInputElement) {
    return !el.disabled && !el.readOnly && !NON_TEXT_INPUT_TYPES.has(el.type);
  }
  return el instanceof HTMLElement && el.isContentEditable;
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
    const raw = node.nodeValue ?? '';
    if (!hasMessageMarker(raw)) continue;
    const { clean, keys } = extractMarkedMessages(raw);
    node.nodeValue = clean;
    const parent = node.parentElement;
    const key = keys[0];
    if (
      !parent ||
      !key ||
      parent.closest(`[${PORTAL_ATTR}], [${EDITOR_ATTR}], [${BACKDROP_ATTR}]`)
    ) {
      continue;
    }
    if (parent.closest('script, style, noscript')) continue;
    const host = hostForTextNode(parent, key);
    if (isHiddenFromSight(host)) continue;
    host.setAttribute(MESSAGE_KEY_ATTR, key);
    host.removeAttribute(KEY_SOURCE_ATTR);
    ensureKeyboardFocusable(host);
  }

  const elements = [root, ...Array.from(root.querySelectorAll<HTMLElement>('*'))];
  for (const el of elements) {
    const insideEditor =
      el.closest(`[${PORTAL_ATTR}], [${EDITOR_ATTR}], [${BACKDROP_ATTR}]`) !== null;
    for (const attr of CHECKED_ATTRIBUTES) {
      const raw = el.getAttribute(attr);
      if (!raw || !hasMessageMarker(raw)) continue;
      const { clean, keys } = extractMarkedMessages(raw);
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

function clearDomMessageKeys(root: HTMLElement): void {
  for (const el of Array.from(root.querySelectorAll<HTMLElement>(`[${MESSAGE_KEY_ATTR}]`))) {
    el.removeAttribute(MESSAGE_KEY_ATTR);
    el.removeAttribute(KEY_SOURCE_ATTR);
  }
  for (const el of Array.from(root.querySelectorAll<HTMLElement>(`[${TABINDEX_ADDED_ATTR}]`))) {
    el.removeAttribute('tabindex');
    el.removeAttribute(TABINDEX_ADDED_ATTR);
  }
  for (const el of Array.from(root.querySelectorAll<HTMLElement>(`[${SELECTED_ATTR}]`))) {
    el.removeAttribute(SELECTED_ATTR);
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

function currentCatalogText(catalog: string, key: MessageKey): string {
  return getTranslationDraft(catalog, key) ?? CATALOGS[catalog]?.[key] ?? sourceTextOf(key);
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

interface EditorSheetProps {
  api: Pick<ApiClient, 'requestDocument'>;
  catalog: string;
  messageKey: MessageKey;
  relatedKeys: readonly MessageKey[];
  serverMeta: ServerMessageMetadata | undefined;
  onSelectKey: (nextKey: MessageKey) => void;
  onClose: () => void;
}

function TranslateEditorSheet({
  api,
  catalog,
  messageKey,
  relatedKeys,
  serverMeta,
  onSelectKey,
  onClose,
}: EditorSheetProps) {
  const language = useLanguage();
  const t = useCallback(
    (key: MessageKey, values?: MessageValues) => translate(language, key, values),
    [language],
  );

  const titleId = useId();
  const inputId = useId();
  const sourceId = useId();
  const contextId = useId();
  const limitId = useId();
  const alertId = useId();
  const portalRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLElement>(null);
  const textareaRef = useRef<TextAreaRef>(null);
  const saveAbortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  const sourceText = sourceTextOf(messageKey);
  const meta = resolveEntryMetadata(defaultMetadata(sourceText), serverMeta);

  const [draft, setDraft] = useState(() => currentCatalogText(catalog, messageKey));
  const [submitError, setSubmitError] = useState<'empty' | 'format' | 'save' | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      saveAbortRef.current?.abort();
    };
  }, []);

  const handleDismiss = useCallback(() => {
    saveAbortRef.current?.abort();
    onClose();
  }, [onClose]);

  // Mark sibling top-level trees inert while the modal sheet is open so background controls cannot take focus.
  useLayoutEffect(() => {
    const portalEl = portalRef.current;
    const locked: { el: HTMLElement; hadInert: boolean }[] = [];
    for (const child of Array.from(document.body.children)) {
      if (!(child instanceof HTMLElement) || child === portalEl) continue;
      if (child.tagName === 'SCRIPT' || child.tagName === 'STYLE') continue;
      locked.push({ el: child, hadInert: child.hasAttribute('inert') });
      child.setAttribute('inert', '');
    }
    return () => {
      for (const { el, hadInert } of locked) {
        if (!hadInert) el.removeAttribute('inert');
      }
    };
  }, []);

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  // Capture-phase Escape and Tab focus trap on window, honoring IME composition (G-73 / AJA-1764).
  useEffect(() => {
    const handleWindowKeyDown = (event: globalThis.KeyboardEvent) => {
      if (isImeComposing(event)) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        handleDismiss();
        return;
      }
      if (event.key === 'Tab' && sheetRef.current) {
        const focusables = Array.from(
          sheetRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        ).filter((el) => el.tabIndex >= 0);
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (!first || !last) return;
        const active = document.activeElement;
        const insideSheet = active instanceof Node && sheetRef.current.contains(active);
        if (!insideSheet) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        } else if (event.shiftKey && (active === first || active === sheetRef.current)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && active === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', handleWindowKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleWindowKeyDown, true);
    };
  }, [handleDismiss]);

  const charCount = countGraphemes(draft, catalog);
  const overLimit = charCount > meta.maxLength;

  const warningMessage = overLimit
    ? t('translateMode.error.limitExceeded', { max: meta.maxLength })
    : submitError === 'empty'
      ? t('translateMode.error.empty')
      : submitError === 'format'
        ? t('translateMode.error.invalidFormat')
        : submitError === 'save'
          ? t('translateMode.error.saveFailed')
          : null;

  const describedBy = [sourceId, contextId, limitId, warningMessage ? alertId : undefined]
    .filter(Boolean)
    .join(' ');

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    if (overLimit) {
      textareaRef.current?.focus();
      return;
    }
    const trimmed = draft.trim();
    if (!trimmed) {
      setSubmitError('empty');
      textareaRef.current?.focus();
      return;
    }
    if (!hasMatchingPlaceholders(sourceText, trimmed)) {
      setSubmitError('format');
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
      setTranslationDraft(catalog, messageKey, saved.translatedText);
      onClose();
    } catch {
      if (ctrl.signal.aborted || !mountedRef.current) return;
      setSubmitError('save');
    } finally {
      if (saveAbortRef.current === ctrl) saveAbortRef.current = null;
      if (mountedRef.current && !ctrl.signal.aborted) {
        setSaving(false);
      }
    }
  };

  const keySegments = messageKey.split('.');

  return createPortal(
    <div ref={portalRef} data-translate-portal="true">
      <div
        className="translate-backdrop"
        data-translate-backdrop="true"
        aria-hidden="true"
        onClick={handleDismiss}
      />
      <section
        ref={sheetRef}
        className="translate-sheet"
        data-translate-editor="true"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="translate-sheet__header">
          <h2 id={titleId} className="translate-sheet__title">
            {t('translateMode.sheet.title')}
          </h2>
          <Button
            htmlType="button"
            type="text"
            className="translate-sheet__close"
            aria-label={t('translateMode.action.close')}
            icon={<X aria-hidden="true" />}
            onClick={handleDismiss}
          />
        </div>

        <form className="translate-sheet__form" onSubmit={(e) => void handleSubmit(e)} noValidate>
          <div className="translate-sheet__body">
            <dl className="translate-sheet__meta">
              <div className="translate-sheet__meta-item">
                <dt className="translate-sheet__meta-label">{t('translateMode.field.key')}</dt>
                <dd className="translate-sheet__meta-value">
                  <span data-testid="translate-key">
                    {keySegments.map((part, index) =>
                      index === 0 ? (
                        part
                      ) : (
                        <Fragment key={`${part}-${String(index)}`}>
                          .<wbr />
                          {part}
                        </Fragment>
                      ),
                    )}
                  </span>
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

              <div className="translate-sheet__meta-item">
                <dt className="translate-sheet__meta-label">{t('translateMode.field.source')}</dt>
                <dd
                  id={sourceId}
                  className="translate-sheet__meta-value"
                  data-testid="translate-source"
                  lang={SOURCE_CATALOG}
                >
                  {sourceText}
                </dd>
              </div>

              <div className="translate-sheet__meta-item">
                <dt className="translate-sheet__meta-label">{t('translateMode.field.context')}</dt>
                <dd
                  id={contextId}
                  className="translate-sheet__meta-value"
                  data-testid="translate-context"
                  lang={SOURCE_CATALOG}
                >
                  {meta.context}
                </dd>
              </div>
            </dl>

            <div className="translate-sheet__editor-col">
              <div className="translate-sheet__field">
                <div className="translate-sheet__field-header">
                  <label htmlFor={inputId} className="translate-sheet__label">
                    {t('translateMode.field.translation')}
                  </label>
                  <span id={limitId} className="translate-sheet__limit">
                    <span className="translate-sheet__meta-label">
                      {t('translateMode.field.limit')}:
                    </span>{' '}
                    <span className="translate-sheet__limit-value" data-testid="translate-limit">
                      {t('translateMode.field.limitValue', {
                        current: charCount,
                        max: meta.maxLength,
                      })}
                    </span>
                  </span>
                </div>
                <Input.TextArea
                  ref={textareaRef}
                  id={inputId}
                  className="translate-sheet__textarea"
                  rows={2}
                  value={draft}
                  disabled={saving}
                  status={warningMessage ? 'error' : ''}
                  aria-invalid={warningMessage ? true : undefined}
                  aria-describedby={describedBy}
                  onChange={(event) => {
                    setDraft(event.target.value);
                    if (submitError) setSubmitError(null);
                  }}
                />
              </div>
            </div>
          </div>

          {warningMessage ? (
            <div className="translate-sheet__notice">
              <Alert
                id={alertId}
                className="translate-sheet__alert"
                type="error"
                showIcon
                role="alert"
                message={warningMessage}
              />
            </div>
          ) : null}

          <div className="translate-sheet__actions">
            <Button htmlType="button" onClick={handleDismiss}>
              {t('translateMode.action.cancel')}
            </Button>
            <Button type="primary" htmlType="submit" loading={saving} disabled={saving}>
              {t('translateMode.action.save')}
            </Button>
          </div>
        </form>
      </section>
    </div>,
    document.body,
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
  const pendingRestoreRef = useRef<HTMLElement | null>(null);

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

  const closeEditor = useCallback(() => {
    if (selectedRef.current) {
      selectedRef.current.removeAttribute(SELECTED_ATTR);
      selectedRef.current = null;
    }
    pendingRestoreRef.current = focusReturnRef.current;
    focusReturnRef.current = null;
    setRelatedKeys([]);
    setActiveKey(null);
  }, []);

  // Restore focus after `TranslateEditorSheet` unmounts and removes `inert` from background trees.
  useLayoutEffect(() => {
    if (activeKey !== null) return;
    const target = pendingRestoreRef.current;
    pendingRestoreRef.current = null;
    if (target && document.contains(target)) {
      target.focus();
    }
  }, [activeKey]);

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
          setRelatedKeys([]);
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

    const handleClick = (event: MouseEvent) => {
      // Alt+Click passes interaction through so translators can also toggle controls on desktop.
      if (event.altKey) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(`[${PORTAL_ATTR}], [${EDITOR_ATTR}], [${BACKDROP_ATTR}]`)) return;

      const resolved = resolveMessageTarget(target, 'pointer');
      if (!resolved) return;
      if (isEditableTextControl(resolved)) return;
      const rawKey = resolved.getAttribute(MESSAGE_KEY_ATTR);
      if (!rawKey || !isMessageKey(rawKey)) return;

      event.preventDefault();
      event.stopPropagation();
      openEditorForTarget(resolved, rawKey, target instanceof HTMLElement ? target : null);
    };

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || isImeComposing(event)) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(`[${PORTAL_ATTR}], [${EDITOR_ATTR}], [${BACKDROP_ATTR}]`)) return;

      const isTextEntry =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLElement && target.isContentEditable);

      if (isTextEntry) {
        // Keep typing (including spaces) active inside inputs so searchable menus and forms stay usable.
        if (
          target instanceof HTMLInputElement &&
          event.key === 'Enter' &&
          !event.ctrlKey &&
          !event.metaKey
        ) {
          if (!target.hasAttribute(MESSAGE_KEY_ATTR)) return;
        } else if (
          target instanceof HTMLTextAreaElement &&
          event.key === 'Enter' &&
          (event.ctrlKey || event.metaKey)
        ) {
          if (!target.hasAttribute(MESSAGE_KEY_ATTR)) return;
        } else {
          return;
        }
      } else if (event.key !== 'Enter' && event.key !== ' ') {
        return;
      } else if (event.ctrlKey || event.metaKey || event.shiftKey) {
        return;
      }

      const resolved = resolveMessageTarget(target, 'keyboard');
      if (!resolved) return;
      const rawKey = resolved.getAttribute(MESSAGE_KEY_ATTR);
      if (!rawKey || !isMessageKey(rawKey)) return;

      event.preventDefault();
      event.stopPropagation();
      openEditorForTarget(resolved, rawKey, target instanceof HTMLElement ? target : null);
    };

    document.addEventListener('click', handleClick, true);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('click', handleClick, true);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [authorized, openEditorForTarget]);

  if (!authorized || !activeKey) return null;

  return (
    <TranslateEditorSheet
      key={`${catalog}:${activeKey}`}
      api={api}
      catalog={catalog}
      messageKey={activeKey}
      relatedKeys={relatedKeys}
      serverMeta={serverMeta[activeKey]}
      onSelectKey={(nextKey) => setActiveKey(nextKey)}
      onClose={closeEditor}
    />
  );
}
