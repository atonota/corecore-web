import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';

import type { ApiClient } from '@/api';
import { countGraphemes } from '@/components/controls/text-count';

import { useLanguage } from '../language-context';
import { localeBundle } from '../locale-map';
import { enGB, type MessageKey } from './en-GB';
import { MessageFormatError, messageArguments } from './format-message';
import { CATALOGS, SOURCE_CATALOG, useMessage } from './index';
import { MESSAGE_METADATA } from './metadata';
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

const CHECKED_ATTRIBUTES = ['aria-label', 'placeholder', 'title', 'alt'] as const;
const EDITOR_ATTR = 'data-translate-editor';
const BACKDROP_ATTR = 'data-translate-backdrop';
const KEY_SOURCE_ATTR = 'data-message-key-source';
const SELECTED_ATTR = 'data-translate-selected';
const LEAF_CONTROLS = new Set(['INPUT', 'TEXTAREA', 'BUTTON', 'A', 'IMG', 'SUMMARY']);

function isMessageKey(value: string): value is MessageKey {
  return Object.hasOwn(enGB, value);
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
 * on every rendered catalogue text element outside the editor sheet itself.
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
    if (!parent || !key || parent.closest(`[${EDITOR_ATTR}], [${BACKDROP_ATTR}]`)) continue;
    if (parent.closest('script, style, noscript')) continue;
    const host = hostForTextNode(parent, key);
    host.setAttribute(MESSAGE_KEY_ATTR, key);
    host.removeAttribute(KEY_SOURCE_ATTR);
  }

  const elements = [root, ...Array.from(root.querySelectorAll<HTMLElement>('*'))];
  for (const el of elements) {
    const insideEditor = el.closest(`[${EDITOR_ATTR}], [${BACKDROP_ATTR}]`) !== null;
    for (const attr of CHECKED_ATTRIBUTES) {
      const raw = el.getAttribute(attr);
      if (!raw || !hasMessageMarker(raw)) continue;
      const { clean, keys } = extractMarkedMessages(raw);
      el.setAttribute(attr, clean);
      const key = keys[0];
      if (!insideEditor && key && !el.hasAttribute(MESSAGE_KEY_ATTR)) {
        el.setAttribute(MESSAGE_KEY_ATTR, key);
        if (!LEAF_CONTROLS.has(el.tagName)) {
          el.setAttribute(KEY_SOURCE_ATTR, 'attr');
        }
      }
    }
  }
}

function clearDomMessageKeys(root: HTMLElement): void {
  for (const el of Array.from(root.querySelectorAll<HTMLElement>(`[${MESSAGE_KEY_ATTR}]`))) {
    el.removeAttribute(MESSAGE_KEY_ATTR);
    el.removeAttribute(KEY_SOURCE_ATTR);
  }
  for (const el of Array.from(root.querySelectorAll<HTMLElement>(`[${SELECTED_ATTR}]`))) {
    el.removeAttribute(SELECTED_ATTR);
  }
}

function currentCatalogText(catalog: string, key: MessageKey): string {
  return getTranslationDraft(catalog, key) ?? CATALOGS[catalog]?.[key] ?? enGB[key];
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
  serverMeta: ServerMessageMetadata | undefined;
  onClose: () => void;
}

function TranslateEditorSheet({ api, catalog, messageKey, serverMeta, onClose }: EditorSheetProps) {
  const m = useMessage();
  const titleId = useId();
  const inputId = useId();
  const alertId = useId();
  const sheetRef = useRef<HTMLElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const sourceText = enGB[messageKey];
  const meta = resolveEntryMetadata(MESSAGE_METADATA[messageKey], serverMeta);

  const [draft, setDraft] = useState(() => currentCatalogText(catalog, messageKey));
  const [submitError, setSubmitError] = useState<'empty' | 'format' | 'save' | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  const charCount = countGraphemes(draft, catalog);
  const overLimit = charCount > meta.maxLength;

  const warningMessage = overLimit
    ? m('translateMode.error.limitExceeded', { current: charCount, max: meta.maxLength })
    : submitError === 'empty'
      ? m('translateMode.error.empty')
      : submitError === 'format'
        ? m('translateMode.error.invalidFormat')
        : submitError === 'save'
          ? m('translateMode.error.saveFailed')
          : null;

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key === 'Tab' && sheetRef.current) {
      const focusables = Array.from(
        sheetRef.current.querySelectorAll<HTMLElement>(
          'button:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        ),
      );
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };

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
    setSaving(true);
    setSubmitError(null);
    try {
      const saved = await saveTranslationDraft(api, {
        key: messageKey,
        language: catalog,
        sourceText,
        translatedText: trimmed,
        context: meta.context,
        maxLength: meta.maxLength,
      });
      setTranslationDraft(catalog, messageKey, saved.translatedText);
      onClose();
    } catch {
      setSubmitError('save');
    } finally {
      setSaving(false);
    }
  };

  const keySegments = messageKey.split('.');

  return (
    <>
      <div
        className="translate-backdrop"
        data-translate-backdrop="true"
        aria-hidden="true"
        onClick={onClose}
      />
      <section
        ref={sheetRef}
        className="translate-sheet"
        data-translate-editor="true"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={handleKeyDown}
      >
        <div className="translate-sheet__header">
          <h2 id={titleId} className="translate-sheet__title">
            {m('translateMode.sheet.title')}
          </h2>
          <button
            type="button"
            className="translate-sheet__close"
            aria-label={m('translateMode.action.close')}
            onClick={onClose}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 256 256"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z" />
            </svg>
          </button>
        </div>

        <form className="translate-sheet__form" onSubmit={(e) => void handleSubmit(e)} noValidate>
          <div className="translate-sheet__body">
            <dl className="translate-sheet__meta">
              <div className="translate-sheet__meta-item">
                <dt className="translate-sheet__meta-label">{m('translateMode.field.key')}</dt>
                <dd className="translate-sheet__meta-value" data-testid="translate-key">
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
                </dd>
              </div>

              <div className="translate-sheet__meta-item">
                <dt className="translate-sheet__meta-label">{m('translateMode.field.source')}</dt>
                <dd
                  className="translate-sheet__meta-value"
                  data-testid="translate-source"
                  lang={SOURCE_CATALOG}
                >
                  {sourceText}
                </dd>
              </div>

              <div className="translate-sheet__meta-item">
                <dt className="translate-sheet__meta-label">{m('translateMode.field.context')}</dt>
                <dd className="translate-sheet__meta-value" data-testid="translate-context">
                  {meta.context}
                </dd>
              </div>

              <div className="translate-sheet__meta-item">
                <dt className="translate-sheet__meta-label">{m('translateMode.field.limit')}</dt>
                <dd className="translate-sheet__meta-value" data-testid="translate-limit">
                  {m('translateMode.field.limitValue', {
                    current: charCount,
                    max: meta.maxLength,
                  })}
                </dd>
              </div>
            </dl>

            <div className="translate-sheet__field">
              <label htmlFor={inputId} className="translate-sheet__label">
                {m('translateMode.field.translation')}
              </label>
              <textarea
                ref={textareaRef}
                id={inputId}
                className="translate-sheet__textarea"
                rows={3}
                value={draft}
                aria-invalid={warningMessage ? true : undefined}
                aria-describedby={warningMessage ? alertId : undefined}
                onChange={(event) => {
                  setDraft(event.target.value);
                  if (submitError) setSubmitError(null);
                }}
              />
            </div>

            {warningMessage ? (
              <p id={alertId} role="alert" className="translate-sheet__alert">
                {warningMessage}
              </p>
            ) : null}
          </div>

          <div className="translate-sheet__actions">
            <button type="button" className="translate-sheet__btn" onClick={onClose}>
              {m('translateMode.action.cancel')}
            </button>
            <button
              type="submit"
              className="translate-sheet__btn translate-sheet__btn--primary"
              aria-busy={saving || undefined}
            >
              {m('translateMode.action.save')}
            </button>
          </div>
        </form>
      </section>
    </>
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
  const triggerRef = useRef<HTMLElement | null>(null);

  const closeEditor = useCallback(() => {
    setActiveKey(null);
    const previous = triggerRef.current;
    triggerRef.current = null;
    if (previous) {
      previous.removeAttribute(SELECTED_ATTR);
      if (document.contains(previous)) previous.focus();
    }
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    void loadTranslationSession(api, catalog, ctrl.signal).then((result) => {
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
    });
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
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(`[${EDITOR_ATTR}], [${BACKDROP_ATTR}]`)) return;

      const direct = target.closest<HTMLElement>(`[${MESSAGE_KEY_ATTR}]`);
      const nested =
        direct ??
        target
          .closest<HTMLElement>('button, a, label, [role="switch"]')
          ?.querySelector<HTMLElement>(`[${MESSAGE_KEY_ATTR}]`) ??
        null;
      if (!nested) return;
      if (nested.getAttribute(KEY_SOURCE_ATTR) === 'attr') {
        const innerControl = target.closest(
          'button, input, textarea, select, a, [role="button"], [role="switch"], [role="textbox"]',
        );
        if (innerControl && innerControl !== nested) return;
      }
      const rawKey = nested.getAttribute(MESSAGE_KEY_ATTR);
      if (!rawKey || !isMessageKey(rawKey)) return;

      event.preventDefault();
      event.stopPropagation();

      if (triggerRef.current && triggerRef.current !== nested) {
        triggerRef.current.removeAttribute(SELECTED_ATTR);
      }
      triggerRef.current = nested;
      nested.setAttribute(SELECTED_ATTR, 'true');
      setActiveKey(rawKey);
    };

    document.addEventListener('click', handleClick, true);
    return () => {
      document.removeEventListener('click', handleClick, true);
    };
  }, [authorized]);

  if (!authorized || !activeKey) return null;

  return (
    <TranslateEditorSheet
      key={`${catalog}:${activeKey}`}
      api={api}
      catalog={catalog}
      messageKey={activeKey}
      serverMeta={serverMeta[activeKey]}
      onClose={closeEditor}
    />
  );
}
