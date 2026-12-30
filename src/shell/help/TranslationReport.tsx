import { WarningCircle } from '@phosphor-icons/react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useLocation } from 'react-router-dom';

import { textMatches, useLocale, useMessage, type MessageKey } from '@/app/locale';
import { catalogVersion, recentMessages, type ShownMessage } from '@/app/locale/messages';
import { Button, Input, Select } from '@/components/controls';

import type { TranslationReport as Report } from '../view-data/context';

/** Upper bound of the note. A short note is enough to say what is wrong. */
export const REPORT_NOTE_MAX = 280;

type Status = 'idle' | 'sending' | 'sent' | 'failed';

/** The text the user selected on the page, if any. Read before the button takes focus. */
function selectedText(): string {
  return window.getSelection()?.toString().trim() ?? '';
}

/**
 * "Report a translation error" (CW-P20-B). It sits in the help panel.
 * The user picks the wrong text from the texts shown on this page and may write a short note.
 * If the user selected a text on the page first, that text is chosen already.
 * The report carries the key, the locale tag, the page path and the catalogue version.
 * The page path has no query string, so search text and filters stay on the device.
 */
export function TranslationReport({
  send,
}: {
  send: (report: Report, signal: AbortSignal) => Promise<void>;
}) {
  const m = useMessage();
  const locale = useLocale();
  const { pathname } = useLocation();
  const formId = useId();
  const textId = formId + 't';
  const noteId = formId + 'n';
  const hintId = formId + 'h';
  const errorId = formId + 'e';
  const [options, setOptions] = useState<ShownMessage[]>();
  const open = !!options;
  const [key, setKey] = useState<MessageKey | undefined>(undefined);
  const [status, setStatus] = useState<Status>('idle');
  const [invalid, setInvalid] = useState(false);
  // The user selected a text on the page, but it has no catalogue key in the list.
  const [unmatched, setUnmatched] = useState(false);
  const selection = useRef('');
  const toggle = useRef<HTMLButtonElement | null>(null);
  const pending = useRef<AbortController | null>(null);
  // Page, locale and catalogue version of the moment the form opened. A later page or language
  // change while the form is open must not move the report to another page.
  const opened = useRef<Pick<Report, 'locale' | 'path' | 'catalog_version'>>();

  useEffect(() => () => pending.current?.abort(), []);

  function start() {
    const shown = recentMessages(locale, pathname);
    const picked = selection.current || selectedText();
    selection.current = '';
    opened.current = { locale, path: pathname, catalog_version: catalogVersion(locale) };
    setOptions(shown);
    // An exact match comes first. Otherwise the text that holds the selected part is chosen.
    const match = picked
      ? (shown.find((item) => item.text === picked) ??
        shown.find((item) => item.text.includes(picked)))
      : undefined;
    setKey(match?.key);
    setUnmatched(!!picked && !match);
    setInvalid(false);
    setStatus('idle');
  }

  /** Closes the form. Focus goes back to the report button, so keyboard users keep their place. */
  function close() {
    pending.current?.abort();
    setOptions(undefined);
    toggle.current?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === 'sending') return;
    const context = opened.current;
    if (!key || !context) {
      setInvalid(true);
      // Focus moves to the list. The error text is also announced (`role="alert"`).
      document.getElementById(textId)?.focus();
      return;
    }
    const controller = new AbortController();
    pending.current?.abort();
    pending.current = controller;
    setStatus('sending');
    try {
      await send(
        {
          key,
          ...context,
          note: String(new FormData(event.currentTarget).get('note')).trim(),
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setStatus('sent');
      setOptions(undefined);
      toggle.current?.focus();
    } catch {
      if (controller.signal.aborted) return;
      setStatus('failed');
    }
  }

  return (
    <section className="shell-help-sec">
      <button
        ref={toggle}
        type="button"
        className="shell-item"
        aria-expanded={open}
        aria-controls={open ? formId : undefined}
        // The page selection is read before the button takes focus and the browser clears it.
        onPointerDown={() => {
          selection.current = selectedText();
        }}
        onClick={() => (open ? close() : start())}
      >
        <WarningCircle aria-hidden="true" />
        <span>{m('help.translationReport.action')}</span>
      </button>

      {/* The live region stays in the page, so screen readers announce the text when it arrives. */}
      <p className={status === 'sent' ? 'shell-muted' : 'shell-vh'} role="status">
        {status === 'sent' ? m('help.translationReport.sent') : ''}
      </p>

      {open && (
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
              value={key ?? null}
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
              {...(invalid ? { status: 'error' as const } : {})}
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? errorId : undefined}
              onChange={(value) => {
                setKey(value);
                setInvalid(false);
                setUnmatched(false);
              }}
              options={options.map(({ key, text }) => ({ value: key, label: text }))}
            />
            {unmatched && <p className="shell-muted">{m('help.translationReport.noMatch')}</p>}
            {invalid && (
              <p id={errorId} className="shell-help-invalid" role="alert">
                {m('help.translationReport.chooseFirst')}
              </p>
            )}
          </div>

          <div className="shell-help-field">
            <label htmlFor={noteId} className="shell-help-label">
              {m('help.translationReport.note')}
            </label>
            <Input.TextArea
              id={noteId}
              name="note"
              maxLength={REPORT_NOTE_MAX}
              showCount
              autoSize={{ minRows: 2, maxRows: 5 }}
              aria-describedby={hintId}
            />
            <p id={hintId} className="shell-muted">
              {m('help.translationReport.noteHint')}
            </p>
          </div>

          {status === 'failed' && (
            <p className="shell-help-invalid" role="alert">
              {m('help.translationReport.failed')}
            </p>
          )}

          <div className="shell-help-actions">
            <Button type="primary" htmlType="submit" loading={status === 'sending'}>
              {m('help.translationReport.send')}
            </Button>
            <Button htmlType="button" onClick={close}>
              {m('collection.bulk.cancel')}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
