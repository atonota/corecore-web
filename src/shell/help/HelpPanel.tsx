import { ArrowSquareOut, ChatCircleText, WarningCircle, X } from '@phosphor-icons/react';
import { forwardRef, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { Button } from '@/components/controls/SurfaceControls';
import { Switch } from '@/components/controls/Switch';
import { focusIsLost } from '@/components/dialog/focus-return';
import { rtlIconProps } from '@/design/icon-direction';

import { useMessage } from '@/app/locale';

import type { QuickAction } from '../nav';
import type { ShellHelpAnswer, ShellHelpData } from '../view-data/context';
import { useViewData } from '../view-data/useViewData';
import type { HelpTarget } from './context';
import { helpLinks, safeHelpHref, type HelpLink } from './links';
import { TranslationReport, type ReportDraft } from './TranslationReport';

import './help-panel.css';

export type HelpPanelMode = 'dock' | 'drawer';

interface Loaded {
  key: string;
  answer: ShellHelpAnswer | null;
  /** The request failed. This differs from the server's "no help" reply. */
  failed: boolean;
}

interface ServerHelp {
  loading: boolean;
  failed: boolean;
  answer: ShellHelpAnswer | null;
  /** Sends a failed request again. */
  retry: () => void;
}

/**
 * The topic to ask the server about. Page help and fields without a doctype are not asked.
 * The server answers in the profile language, so the language is part of the key.
 */
function requestOf(
  target: HelpTarget,
  help: ShellHelpData | undefined,
  profileLanguage: string | undefined,
) {
  if (!help) return null;
  if (target.kind === 'component') {
    return {
      key: `${profileLanguage}:c:${target.componentId}`,
      load: (signal: AbortSignal) => help.loadComponent(target.componentId, signal),
    };
  }
  if (target.kind === 'field' && target.doctype) {
    const query = { doctype: target.doctype, fieldname: target.fieldname };
    return {
      key: `${profileLanguage}:f:${query.doctype}:${query.fieldname}`,
      load: (signal: AbortSignal) => help.loadField(query, signal),
    };
  }
  return null;
}

/**
 * Text of the field or component section.
 * Order: server help, then the field description, then "no help text".
 * While the server reply is pending and there is no fallback text, "loading" is shown.
 * If the request failed, "no help text" is not shown: it is unknown whether help exists.
 * In that case the panel shows a separate error message.
 */
function targetText(
  target: HelpTarget,
  server: ServerHelp,
  m: ReturnType<typeof useMessage>,
): string | null {
  const fromServer = server.answer?.content?.trim();
  if (fromServer) return fromServer;
  const fallback = target.kind === 'field' ? target.description?.trim() : undefined;
  if (fallback) return fallback;
  if (server.loading) return m('shell.help.loading');
  if (server.failed) return null;
  return target.kind === 'component' ? m('shell.help.componentEmpty') : m('shell.help.fieldEmpty');
}

/**
 * Reads the server help for the topic (G-138).
 * If the request fails, the panel stays open, the error message shows and no links are drawn.
 * A successful reply is cached. An error is not cached. The request goes again in two cases:
 * when the panel reopens, or when the user asks for help again in the open panel (`attempt`).
 * The docked panel stays open. Pressing the same marker changes neither the topic nor the open state.
 * So the shell increments `attempt` on every open request.
 */
function useServerHelp(target: HelpTarget, open: boolean, attempt: number): ServerHelp {
  const viewData = useViewData();
  const help = viewData?.help;
  const request = requestOf(target, help, viewData?.profileLanguageCode);
  const key = request?.key ?? null;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  // Topic and source of the last successful request. Reopening the same topic does not repeat it.
  const done = useRef<{ key: string; help: ShellHelpData | undefined } | null>(null);
  // Retry count. It grows only on a new request that follows a failed one.
  // So a running request is not cut off and a successful reply is not fetched again.
  const [retry, setRetry] = useState(0);
  const [seenAttempt, setSeenAttempt] = useState(attempt);
  if (seenAttempt !== attempt) {
    setSeenAttempt(attempt);
    if (loaded?.failed && loaded.key === key) {
      setLoaded(null);
      setRetry((n) => n + 1);
    }
  }

  useEffect(() => {
    if (!request || !open) return undefined;
    if (done.current?.key === request.key && done.current.help === help) return undefined;
    const controller = new AbortController();
    request.load(controller.signal).then(
      (answer) => {
        if (controller.signal.aborted) return;
        done.current = { key: request.key, help };
        setLoaded({ key: request.key, answer, failed: false });
      },
      () => {
        if (controller.signal.aborted) return;
        done.current = null;
        setLoaded({ key: request.key, answer: null, failed: true });
      },
    );
    return () => controller.abort();
    // The request refreshes when the topic changes, the panel reopens or on retry.
    // `request` is a new object on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, help, open, retry]);

  const retryNow = () => {
    setLoaded(null);
    setRetry((n) => n + 1);
  };
  if (!key) return { loading: false, failed: false, answer: null, retry: retryNow };
  if (loaded?.key !== key) return { loading: true, failed: false, answer: null, retry: retryNow };
  return { loading: false, failed: loaded.failed, answer: loaded.answer, retry: retryNow };
}

/**
 * Related links. The server gives the links of the topic.
 * A topic without help gets the general support link as the "Support request" row (G-138, F8).
 * The general link passes the same safety check.
 */
function relatedLinks(
  target: HelpTarget,
  server: ServerHelp,
  hasText: boolean,
  generalSupport: string | null | undefined,
): HelpLink[] {
  const links = server.answer ? helpLinks(server.answer) : [];
  if (target.kind === 'page' || hasText || server.loading || server.failed) return links;
  if (links.some((link) => link.key === 'support')) return links;
  const href = safeHelpHref(generalSupport);
  return href ? [...links, { key: 'support', href }] : links;
}

interface HelpPanelProps {
  open: boolean;
  /** `dock` sits beside the content. `drawer` is a full-screen modal drawer. */
  mode: HelpPanelMode;
  target: HelpTarget;
  /** Which open request of the user this is. It also grows when the same marker is pressed in the open panel. */
  attempt: number;
  selfHelp: boolean;
  onSelfHelpChange: (on: boolean) => void;
  onClose: () => void;
  /** Frequent tasks. Quick actions that passed the shell's permission filter. */
  tasks: QuickAction[];
  /**
   * The "request help" action (G-138). The server offers it when it finds no help for the field.
   * The shell closes the help panel and opens the assistant panel. Without it no button is rendered.
   */
  onRequestHelp?: () => void;
}

/**
 * Help panel. The shell loads the panel on first open (`React.lazy`). So the panel is not in the initial load.
 * Once loaded, the panel stays in the DOM while closed. So on orientation change the open panel, key and
 * focus are kept. Only layout attributes change; the element is not rebuilt.
 */
export const HelpPanel = forwardRef<HTMLElement, HelpPanelProps>(function HelpPanel(
  { open, mode, target, attempt, selfHelp, onSelfHelpChange, onClose, tasks, onRequestHelp },
  ref,
) {
  const m = useMessage();
  const titleId = useId();
  const switchLabelId = useId();
  const drawer = mode === 'drawer';
  const links = tasks.filter((a): a is QuickAction & { to: string } => !!a.to);
  const server = useServerHelp(target, open, attempt);
  const text = target.kind === 'page' ? null : targetText(target, server, m);
  const hasText =
    !!server.answer?.content?.trim() || (target.kind === 'field' && !!target.description?.trim());
  const generalSupport = useViewData()?.help?.supportUrl;
  const related = relatedLinks(target, server, hasText, generalSupport);
  // After "Try again" the button stays in place until the request ends. Focus is not lost.
  const [retrying, setRetrying] = useState(false);
  if (retrying && !server.loading) setRetrying(false);
  // A successful retry removes the button. The topic title takes the focus that would be lost.
  const topicRef = useRef<HTMLHeadingElement>(null);
  const retried = useRef(false);
  useEffect(() => {
    if (!retried.current || server.loading) return;
    retried.current = false;
    if (!server.failed && focusIsLost()) topicRef.current?.focus();
  }, [server.loading, server.failed]);
  const showRetry = server.failed || (retrying && server.loading);
  const canRequest = target.kind === 'field' && !!server.answer?.requestHelp && !!onRequestHelp;
  const reportTranslation = useViewData()?.help?.reportTranslation;
  // The panel stays mounted while closed. So the report draft survives every way of closing it.
  const [reportDraft, setReportDraft] = useState<ReportDraft>();

  return (
    <aside
      ref={ref}
      id="shell-help"
      className="shell-help"
      data-mode={mode}
      hidden={!open}
      aria-labelledby={titleId}
      {...(drawer ? { role: 'dialog', 'aria-modal': true } : {})}
    >
      <div className="shell-help-head">
        <h2 id={titleId} className="shell-help-title">
          {m('shell.help.title')}
        </h2>
        <button
          type="button"
          className="shell-iconbtn"
          data-help-close=""
          aria-label={m('shell.help.close')}
          onClick={onClose}
        >
          <X aria-hidden="true" />
        </button>
      </div>

      <div className="shell-help-body">
        {target.kind !== 'page' && (
          <section className="shell-help-sec" aria-labelledby={`${titleId}-field`}>
            <h3 ref={topicRef} id={`${titleId}-field`} className="shell-help-h" tabIndex={-1}>
              {target.kind === 'field' ? target.label : m(target.labelKey)}
            </h3>
            {text && (
              <p className="shell-muted" role={server.loading && !hasText ? 'status' : undefined}>
                {text}
              </p>
            )}
            {canRequest && (
              <button type="button" className="shell-item" onClick={onRequestHelp}>
                <ChatCircleText aria-hidden="true" {...rtlIconProps('ChatCircleText')} />
                <span>{m('shell.help.requestHelp')}</span>
              </button>
            )}
            {showRetry && (
              <div className="shell-help-retry">
                {server.failed && (
                  <div className="shell-hd-err" role="alert">
                    <WarningCircle aria-hidden="true" />
                    <span>{m('shell.help.answerFailed')}</span>
                  </div>
                )}
                <Button
                  // The loading icon has an English name. The label keeps the name of the button.
                  aria-label={m('shell.help.retry')}
                  loading={server.loading}
                  onClick={() => {
                    retried.current = true;
                    setRetrying(true);
                    server.retry();
                  }}
                >
                  {m('shell.help.retry')}
                </Button>
              </div>
            )}
          </section>
        )}

        {related.length > 0 && (
          <section className="shell-help-sec" aria-labelledby={`${titleId}-links`}>
            <h3 id={`${titleId}-links`} className="shell-help-h">
              {m('shell.help.links')}
            </h3>
            {/* The address comes from the server and has passed the `safeHelpHref` check. */}
            {/* The link opens in a new tab. So the user does not lose an unsaved form. */}
            {/* In-site paths (tour, support) are not pages of this UI; they bypass the router. */}
            <ul className="shell-help-tasks">
              {related.map((link) => (
                <li key={link.key}>
                  <a
                    className="shell-item"
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-describedby={`${titleId}-newtab`}
                  >
                    <span>{m(`shell.help.${link.key}`)}</span>
                    <ArrowSquareOut aria-hidden="true" {...rtlIconProps('ArrowSquareOut')} />
                  </a>
                </li>
              ))}
            </ul>
            <p id={`${titleId}-newtab`} hidden>
              {m('shell.help.newTab')}
            </p>
          </section>
        )}

        <section className="shell-help-sec" aria-labelledby={`${titleId}-page`}>
          <h3 id={`${titleId}-page`} className="shell-help-h">
            {m('shell.help.pageHelp')}
          </h3>
          <p className="shell-muted">
            {m(selfHelp ? 'shell.help.pageEmptyModeOn' : 'shell.help.pageEmpty')}
          </p>
        </section>

        {/* CW-P20: the report lists texts shown on this page. The draft lives in the panel. */}
        {reportTranslation && open && (
          <TranslationReport
            send={reportTranslation}
            draft={reportDraft}
            onDraft={setReportDraft}
          />
        )}

        <section className="shell-help-sec" aria-labelledby={`${titleId}-tasks`}>
          <h3 id={`${titleId}-tasks`} className="shell-help-h">
            {m('shell.help.tasks')}
          </h3>
          {links.length > 0 ? (
            <ul className="shell-help-tasks">
              {links.map((a) => (
                <li key={a.key}>
                  <Link className="shell-item" to={a.to} onClick={drawer ? onClose : undefined}>
                    <span>{a.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="shell-muted">{m('shell.help.tasksEmpty')}</p>
          )}
        </section>

        <section className="shell-help-sec shell-help-mode">
          <div className="shell-help-switch">
            <span id={switchLabelId} className="shell-help-h">
              {m('shell.help.mode')}
            </span>
            <Switch
              aria-labelledby={switchLabelId}
              aria-describedby={`${switchLabelId}-d`}
              checked={selfHelp}
              onChange={onSelfHelpChange}
            />
          </div>
          <p id={`${switchLabelId}-d`} className="shell-muted">
            {m('shell.help.modeText')}
          </p>
        </section>
      </div>
    </aside>
  );
});
