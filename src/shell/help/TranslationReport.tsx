import { WarningCircle } from '@phosphor-icons/react';
import { useId, useRef, useState, type FormEvent } from 'react';
import { useLocation } from 'react-router-dom';

import { textMatches, useLocale, useMessage, type MessageKey } from '@/app/locale';
import { catalogVersion, recentMessages, type ShownMessage } from '@/app/locale/messages';
import { Button, Input, Select } from '@/components/controls';

import type { ShellHelpData } from '../view-data/context';
import { REPORT_LIMITS } from './report-limits';

/**
 * The open form of the report. The help panel keeps it, so closing the panel (task link, Back,
 * Escape, Close) keeps the draft. Only "Cancel" and a sent report remove it.
 * `locale`, `path` and `catalog_version` are the values of the moment the form opened.
 */
export interface ReportDraft {
  options: ShownMessage[];
  key: MessageKey | undefined;
  suggestion: string;
  unmatched: boolean;
  locale: string;
  path: string;
  catalog_version: string;
}

/** Form state. Each value except `idle` and `sending` is also the message key of its text. */
type Status =
  | 'idle'
  | 'sending'
  | 'sent'
  | 'duplicate'
  | 'failed'
  | 'tooMany'
  | 'invalid'
  | 'chooseFirst'
  | 'suggestionFirst';

/** The text the user selected on the page, if any. Read before the button takes focus. */
function selectedText(): string {
  return window.getSelection()?.toString().trim() ?? '';
}

/**
 * "Report a translation error" (CW-P20-B). It sits in the help panel.
 * The user picks the wrong text from the texts shown on this page and writes the correct one.
 * If the user selected a text on the page first, that text is chosen already.
 * The report follows the help contract (`report_translation`, CC-P312): the shown text, the
 * language tag, the suggestion and `context` with the key, catalogue version and page path,
 * cut to the contract's limit. The page path has no query string, so search text and filters
 * stay on the device. A 429 and a 417 reply get their own message.
 */
export function TranslationReport({
  send,
  draft,
  onDraft,
}: {
  send: NonNullable<ShellHelpData['reportTranslation']>;
  draft: ReportDraft | undefined;
  onDraft: (draft: ReportDraft | undefined) => void;
}) {
  const m = useMessage();
  const locale = useLocale();
  const { pathname } = useLocation();
  const formId = useId();
  const textId = formId + 't';
  const noteId = formId + 'n';
  const hintId = formId + 'h';
  const errorId = formId + 'e';
  const [status, setStatus] = useState<Status>('idle');
  const selection = useRef('');
  const toggle = useRef<HTMLButtonElement | null>(null);
  const pending = useRef<AbortController | null>(null);

  function start() {
    const shown = recentMessages(locale, pathname);
    const picked = selection.current || selectedText();
    selection.current = '';
    // An exact match comes first. Otherwise the text that holds the selected part is chosen.
    const match = picked
      ? (shown.find((item) => item.text === picked) ??
        shown.find((item) => item.text.includes(picked)))
      : undefined;
    onDraft({
      options: shown,
      key: match?.key,
      suggestion: '',
      unmatched: !!picked && !match,
      locale,
      path: pathname,
      catalog_version: catalogVersion(locale),
    });
    setStatus('idle');
  }

  /** Ends the report. Focus goes back to the report button, so keyboard users keep their place. */
  function finish(next: Status) {
    pending.current?.abort();
    onDraft(undefined);
    setStatus(next);
    toggle.current?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === 'sending' || !draft) return;
    const suggestion = draft.suggestion.trim();
    const shown = draft.options.find((item) => item.key === draft.key)?.text;
    if (!shown || !suggestion) {
      setStatus(shown ? 'suggestionFirst' : 'chooseFirst');
      // Focus moves to the field. The error text is also announced (`role="alert"`).
      document.getElementById(shown ? noteId : textId)?.focus();
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setStatus('sending');
    try {
      const { created } = await send(
        {
          source_text: shown.slice(0, REPORT_LIMITS.source_text),
          language: draft.locale,
          suggestion,
          context: `${draft.key}|${draft.catalog_version}|${draft.path}`.slice(
            0,
            REPORT_LIMITS.context,
          ),
        },
        controller.signal,
      );
      if (!controller.signal.aborted) finish(created ? 'sent' : 'duplicate');
    } catch (error) {
      const code = (error as { status?: unknown } | null)?.status;
      if (!controller.signal.aborted)
        setStatus(code === 429 ? 'tooMany' : code === 417 ? 'invalid' : 'failed');
    }
  }

  const done = status === 'sent' || status === 'duplicate';
  const alert = !done && status !== 'idle' && status !== 'sending';
  const describe = (field: Status) => (status === field ? errorId : undefined);
  return (
    <section className="shell-help-sec">
      <button
        ref={toggle}
        type="button"
        className="shell-item"
        aria-expanded={!!draft}
        aria-controls={draft ? formId : undefined}
        // The page selection is read before the button takes focus and the browser clears it.
        onPointerDown={() => {
          selection.current = selectedText();
        }}
        // An open form stays open; the button then moves to its first field.
        onClick={() => (draft ? document.getElementById(textId)?.focus() : start())}
      >
        <WarningCircle aria-hidden="true" />
        <span>{m('help.translationReport.action')}</span>
      </button>

      {/* The live region stays in the page, so screen readers announce the text when it arrives. */}
      <p className={done ? 'shell-muted' : 'shell-vh'} role="status">
        {done ? m(`help.translationReport.${status}`) : ''}
      </p>

      {draft && (
        <form
          id={formId}
          className="shell-help-report"
          aria-label={m('help.translationReport.action')}
          noValidate
          onSubmit={(event) => void submit(event)}
        >
          <div className="shell-help-field">
            <label htmlFor={textId} className="shell-help-label">
              {m('help.translationReport.text')}
            </label>
            <Select<MessageKey>
              id={textId}
              value={draft.key ?? null}
              showSearch
              // In the phone drawer the panel sits above the page layer. The list opens inside the
              // panel, so it is not drawn under the drawer.
              getPopupContainer={(node: HTMLElement) =>
                node.closest<HTMLElement>('#shell-help') ?? document.body
              }
              // Search compares case in the screen's language (GILT 10).
              filterOption={(input, option) =>
                textMatches(String(option?.label ?? ''), input, locale)
              }
              {...(describe('chooseFirst') ? { status: 'error' as const } : {})}
              aria-invalid={!!describe('chooseFirst') || undefined}
              aria-describedby={describe('chooseFirst')}
              onChange={(value) => {
                onDraft({ ...draft, key: value, unmatched: false });
                setStatus('idle');
              }}
              options={draft.options.map(({ key, text }) => ({ value: key, label: text }))}
            />
            {draft.unmatched && (
              <p className="shell-muted">{m('help.translationReport.noMatch')}</p>
            )}
          </div>

          <div className="shell-help-field">
            <label htmlFor={noteId} className="shell-help-label">
              {m('help.translationReport.suggestion')}
            </label>
            <Input.TextArea
              id={noteId}
              value={draft.suggestion}
              onChange={(event) => onDraft({ ...draft, suggestion: event.target.value })}
              maxLength={REPORT_LIMITS.suggestion}
              autoSize={{ minRows: 2, maxRows: 5 }}
              aria-required
              aria-invalid={!!describe('suggestionFirst') || undefined}
              aria-describedby={`${describe('suggestionFirst') ?? ''} ${hintId}`.trim()}
            />
            <p id={hintId} className="shell-muted">
              {m('help.translationReport.suggestionHint')}
            </p>
          </div>

          {alert && (
            <p id={errorId} className="shell-help-invalid" role="alert">
              {m(`help.translationReport.${status}`)}
            </p>
          )}

          <div className="shell-help-actions">
            <Button type="primary" htmlType="submit" loading={status === 'sending'}>
              {m('help.translationReport.send')}
            </Button>
            <Button htmlType="button" onClick={() => finish('idle')}>
              {m('collection.bulk.cancel')}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
