import { Alert, Button, Input } from 'antd';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';

import type { ConductorAnswer, ConductorClient, ConductorTurn } from '@/api/conductor-client';
import { useMessage, type MessageKey } from '@/app/locale';
import { Select } from '@/components/controls';
import { ConfirmView } from '@/genui/blocks/ConfirmView';
import type { ConfirmBlock, ConfirmRisk } from '@/genui/types';

import { useViewData } from '../view-data/useViewData';

const MODES = ['ask', 'search', 'draft', 'act'] as const;
type Specialist = ConductorAnswer['specialists'][number];
type Turn = { id: number; question: string } & (
  { state: 'waiting' | 'stopped' | 'failed' } | { state: 'answered'; answer: ConductorAnswer }
);
interface Decision {
  sending: boolean;
  failed: boolean;
  attempt: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown) => (value === undefined || value === null ? '' : String(value));

/** Converts a write tool's preview reply into the fixed confirm card. A bad item is dropped. */
function toConfirm(proposal: unknown, title: string): ConfirmBlock | undefined {
  if (!isRecord(proposal) || typeof proposal.proposal_id !== 'string') return undefined;
  const preview = isRecord(proposal.preview) ? proposal.preview : {};
  const changes = Array.isArray(preview.changes) ? preview.changes.filter(isRecord) : [];
  const risk = ['R1', 'R2', 'R3'].includes(text(proposal.risk_level))
    ? (proposal.risk_level as ConfirmRisk)
    : 'R1';
  return {
    type: 'confirm',
    id: proposal.proposal_id,
    title,
    summary: text(preview.summary),
    changes: changes.map((c) => ({
      field: text(c.fieldname),
      before: text(c.old),
      after: text(c.new),
    })),
    risk,
    ...(typeof proposal.expires_at === 'string' ? { expiresAt: proposal.expires_at } : {}),
  };
}

const STATUS_KEYS: Record<Specialist['status'], MessageKey> = {
  done: 'conductor.status.done',
  proposed: 'conductor.status.proposed',
  failed: 'conductor.status.failed',
  unknown_result: 'conductor.status.unknownResult',
  skipped: 'conductor.status.skipped',
};

/** Real specialist calls only. A task that never ran is not a tool event. */
const ran = (s: Specialist) => s.attempts > 0;
const nameOf = (s: Specialist) => s.used_specialist ?? s.specialist;

/**
 * Conductor chat (CW-P53). The user talks only to the conductor; specialists answer it.
 * The panel shows the answer, its sources, the tools that really ran and the missing work.
 * There is no progress bar and no model reasoning. A write is a proposal the user decides on.
 */
export function ConductorChat({ conductor }: { conductor: ConductorClient }) {
  const m = useMessage();
  const ids = useId();
  const viewData = useViewData();
  const ws = viewData?.workspaces;
  const company = ws?.items.find((w) => w.id === ws.current)?.name;
  const [mode, setMode] = useState<(typeof MODES)[number]>('ask');
  const [draft, setDraft] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const controller = useRef<AbortController | null>(null);
  const input = useRef<HTMLTextAreaElement | null>(null);
  const busy = turns.some((t) => t.state === 'waiting');

  useEffect(() => () => controller.current?.abort(), []);
  // The stop button disappears when the request ends. Focus then returns to the message field.
  // Only after a request: a chat that mounts late must not take focus from the shell.
  const wasBusy = useRef(false);
  useEffect(() => {
    const active = document.activeElement;
    if (wasBusy.current && !busy && (active === document.body || active === null))
      input.current?.focus();
    wasBusy.current = busy;
  }, [busy]);

  const settle = (id: number, next: Partial<Turn> & Pick<Turn, 'state'>) =>
    setTurns((all) => all.map((t) => (t.id === id ? ({ ...t, ...next } as Turn) : t)));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const question = draft.trim();
    if (!question || busy) return;
    const history: ConductorTurn[] = turns.flatMap((t) =>
      t.state === 'answered'
        ? [
            { role: 'user', content: t.question },
            { role: 'assistant', content: t.answer.answer },
          ]
        : [],
    );
    const id = turns.length;
    const abort = new AbortController();
    controller.current = abort;
    setTurns((all) => [...all, { id, question, state: 'waiting' }]);
    setDraft('');
    try {
      const answer = await conductor.ask(question, history, abort.signal);
      settle(id, { state: 'answered', answer });
    } catch {
      settle(id, { state: abort.signal.aborted ? 'stopped' : 'failed' });
    }
  }

  function decide(block: ConfirmBlock, decision: 'approved' | 'rejected') {
    const current = decisions[block.id];
    if (current?.sending) return 'busy' as const;
    const attempt = current?.attempt ?? 0;
    const put = (next: Decision) => setDecisions((all) => ({ ...all, [block.id]: next }));
    put({ sending: true, failed: false, attempt });
    conductor.decide(block.id, decision).then(
      () => put({ sending: false, failed: false, attempt }),
      // A failed decision opens the card again, so the user can retry or reject.
      () => put({ sending: false, failed: true, attempt: attempt + 1 }),
    );
    return 'accepted' as const;
  }

  return (
    <div className="conductor">
      <p className="shell-muted">{m('conductor.intro')}</p>
      <dl className="conductor-facts">
        <div>
          <dt>{m('conductor.company')}</dt>
          <dd>{company ?? m('conductor.unknown')}</dd>
        </div>
        <div>
          <dt>{m('conductor.scope')}</dt>
          <dd>{m('conductor.scopeValue')}</dd>
        </div>
        <div>
          <dt id={`${ids}-mode`}>{m('aiStudio.mode.label')}</dt>
          <dd>
            <Select
              aria-labelledby={`${ids}-mode`}
              value={mode}
              onChange={setMode}
              options={MODES.map((key) => ({ value: key, label: m(`aiStudio.mode.${key}`) }))}
            />
          </dd>
        </div>
      </dl>
      <ol className="conductor-turns">
        {turns.map((turn) => (
          <li key={turn.id}>
            <p className="shell-assist-msg">
              <strong>{m('conductor.you')}: </strong>
              {turn.question}
            </p>
            {turn.state === 'waiting' && <p role="status">{m('conductor.waiting')}</p>}
            {turn.state === 'stopped' && <p role="status">{m('conductor.stopped')}</p>}
            {turn.state === 'failed' && (
              <Alert type="error" showIcon role="alert" message={m('conductor.failed')} />
            )}
            {turn.state === 'answered' && (
              <Answer answer={turn.answer} turnId={`${ids}-${turn.id}`}>
                {turn.answer.proposals.map((proposal) => {
                  const block = toConfirm(proposal, m('conductor.proposal'));
                  if (!block) return null;
                  const state = decisions[block.id];
                  return (
                    <div key={block.id}>
                      <ConfirmView
                        key={state?.attempt ?? 0}
                        block={block}
                        busy={state?.sending === true}
                        onAction={(action) =>
                          action.kind === 'confirm' ? decide(block, action.decision) : 'busy'
                        }
                      />
                      {state?.sending && <p role="status">{m('conductor.decisionSending')}</p>}
                      {state?.failed && (
                        <Alert
                          type="error"
                          showIcon
                          role="alert"
                          message={m('conductor.decisionFailed')}
                        />
                      )}
                    </div>
                  );
                })}
              </Answer>
            )}
          </li>
        ))}
      </ol>
      <form className="conductor-form" onSubmit={(event) => void submit(event)}>
        <label htmlFor={`${ids}-input`} className="shell-vh">
          {m('conductor.input')}
        </label>
        <Input.TextArea
          id={`${ids}-input`}
          ref={(node) => {
            input.current = node?.resizableTextArea?.textArea ?? null;
          }}
          autoSize={{ minRows: 2, maxRows: 6 }}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <div className="shell-assist-row">
          <Button type="primary" htmlType="submit" disabled={busy || draft.trim() === ''}>
            {m('conductor.send')}
          </Button>
          {busy && (
            <Button onClick={() => controller.current?.abort()}>{m('conductor.stop')}</Button>
          )}
        </div>
      </form>
    </div>
  );
}

function Answer({
  answer,
  turnId,
  children,
}: {
  answer: ConductorAnswer;
  turnId: string;
  children: ReactNode;
}) {
  const m = useMessage();
  const tools = answer.specialists.filter(ran);
  const sources = [
    ...(answer.report?.name ? [answer.report.name] : []),
    ...tools.filter((s) => s.status === 'done').map(nameOf),
  ];
  const missing = [
    ...answer.missing.map((item) => item.message),
    ...(answer.stopped ? [answer.stopped.message] : []),
  ];
  const section = (key: MessageKey, items: string[], empty: MessageKey) => (
    <>
      <h3 id={`${turnId}-${key}`}>{m(key)}</h3>
      {items.length > 0 ? (
        <ul aria-labelledby={`${turnId}-${key}`}>
          {items.map((item, index) => (
            <li key={index}>{item}</li>
          ))}
        </ul>
      ) : (
        <p className="shell-muted">{m(empty)}</p>
      )}
    </>
  );
  return (
    <article className="conductor-answer" aria-labelledby={`${turnId}-who`}>
      <h3 id={`${turnId}-who`}>{m('conductor.answer')}</h3>
      {answer.status === 'unavailable' && <p role="status">{m('conductor.unavailable')}</p>}
      <p>{answer.answer}</p>
      {section(
        'conductor.tools',
        tools.map((s) => `${nameOf(s)}: ${m(STATUS_KEYS[s.status])}`),
        'conductor.toolsNone',
      )}
      {section('conductor.sources', [...new Set(sources)], 'conductor.sourcesNone')}
      {section('conductor.missing', missing, 'conductor.missingNone')}
      {children}
    </article>
  );
}
