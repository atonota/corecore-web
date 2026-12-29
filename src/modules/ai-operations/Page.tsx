import { Alert, Button, Checkbox } from 'antd';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  displayValue,
  parseApproval,
  parseProposal,
  parseProposalList,
  proposalCanRun,
  proposalExpired,
  type Proposal,
} from '../contracts';
import { useMutation, useRead } from '../data';
import { useMessage, type MessageKey } from '@/app/locale';
import { useDisplayNames } from '@/shell/display-names';
import { useModule } from '../context';
import { DateValue, ModuleFrame, Pager, ResourceView, Section } from '../shared';
import { proposalTitle } from './proposal-title';

/** Focus the review or its source row even inside the scrolling panel. */
function focusControl(control: HTMLElement | null) {
  control?.focus({ preventScroll: true });
  control?.scrollIntoView?.({ block: 'center' });
}

/** Read the selected ID in the current account. A fresh read discards all consent. */
function ProposalReview({
  id,
  changed,
  close,
}: {
  id: string;
  changed: () => void;
  close: () => void;
}) {
  const env = useModule();
  const m = useMessage();
  const get = env?.client?.getProposal;
  const load = useCallback(
    async (signal: AbortSignal) => {
      const proposal = parseProposal(await get?.(id, { signal }));
      if (proposal.proposal_id !== id) throw new Error('invalid_response');
      return proposal;
    },
    [get, id],
  );
  const read = useRead(get ? load : null, id);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [notice, setNotice] = useState<MessageKey>();
  useLayoutEffect(() => {
    if (read.state.status === 'loading' || document.activeElement === closeButton.current)
      focusControl(closeButton.current);
  }, [read.state.status]);
  function reconcile(message: MessageKey) {
    setNotice(message);
    read.refresh();
    changed();
  }
  return (
    <section
      className="module-stack module-review proposal-review"
      aria-label={m('modules.common.inspect')}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          close();
        }
      }}
    >
      <Button ref={closeButton} onClick={close}>
        {m('modules.common.close')}
      </Button>
      <ResourceView state={read.state} retry={read.refresh}>
        {(proposal) => (
          <ProposalDecision
            key={`${proposal.proposal_id}:${proposal.digest}`}
            proposal={proposal}
            notice={notice}
            reconcile={reconcile}
            changed={changed}
          />
        )}
      </ResourceView>
    </section>
  );
}
function approvalMessage({
  executed,
  proposal,
  deny_reason,
}: ReturnType<typeof parseApproval>): MessageKey {
  if (proposal.result === 'unknown') return 'modules.proposal.unknown';
  if (executed && proposal.result === 'succeeded') return 'modules.proposal.success';
  if (executed && proposal.result === 'failed') return 'modules.proposal.runFailed';

  switch (deny_reason) {
    case 'document_changed':
      return 'modules.common.documentChanged';
    case 'expired':
      return 'modules.approval.expired';
    case 'not_pending':
      return 'modules.approval.notPending';
    case 'digest_mismatch':
      return 'modules.approval.changed';
    case 'permission':
      return 'modules.common.forbidden';
    case 'execution_failed':
      return 'modules.approval.failed';
    default:
      return 'modules.proposal.denied';
  }
}

/** Report only the state returned by the latest read, including uncertain execution. */
function reviewStatus(proposal: Proposal): MessageKey {
  switch (proposal.result) {
    case 'unknown':
      return 'modules.proposal.unknown';
    case 'succeeded':
      return 'modules.proposal.success';
    case 'failed':
      return 'modules.proposal.runFailed';
    default:
      return proposalExpired(proposal)
        ? 'modules.proposal.expired'
        : `modules.common.${proposal.status}`;
  }
}

/** One explicit decision per validated preview. Never replay a failed write. */
function ProposalDecision({
  proposal,
  changed,
  notice,
  reconcile,
}: {
  proposal: Proposal;
  changed: () => void;
  notice: MessageKey | undefined;
  reconcile: (message: MessageKey) => void;
}) {
  const env = useModule();
  const m = useMessage();
  const names = useDisplayNames();
  const action = useMutation();
  const [consent, setConsent] = useState(false);
  const [outcome, setOutcome] = useState<MessageKey>();
  const runnable = proposalCanRun(proposal);
  const { target_doctype: type, target_name: target } = proposal;
  useEffect(() => {
    if (action.state.status === 'error') reconcile(`modules.common.${action.state.error}`);
  }, [action.state, reconcile]);
  async function approve() {
    const method = env?.client?.approveProposal;
    if (!method || !consent || !proposalCanRun(proposal)) return;
    const result = await action.run(async (signal) => {
      const response = parseApproval(
        await method(proposal.proposal_id, proposal.digest, { signal }),
      );
      if (response.proposal.proposal_id !== proposal.proposal_id)
        throw new Error('invalid_response');
      return response;
    });
    if (!result) return;
    if (result.deny_reason === 'digest_mismatch') {
      reconcile(approvalMessage(result));
      return;
    }
    setOutcome(approvalMessage(result));
    changed();
  }
  async function reject() {
    const method = env?.client?.rejectProposal;
    if (!method || !proposalCanRun(proposal)) return;
    const result = await action.run(async (signal) => {
      const response = parseProposal(await method(proposal.proposal_id, { signal }));
      if (response.proposal_id !== proposal.proposal_id) throw new Error('invalid_response');
      return response;
    });
    if (result) {
      setOutcome(
        result.status === 'rejected' ? 'modules.common.rejected' : 'modules.proposal.denied',
      );
      changed();
    }
  }
  return (
    <div className="module-stack">
      <h2>{proposalTitle(proposal, names, m)}</h2>
      {!runnable && <p role="status">{m(reviewStatus(proposal))}</p>}
      {notice && runnable && !outcome && (
        <Alert
          role="alert"
          type="warning"
          message={m(notice)}
          description={m('modules.common.reviewChanges')}
        />
      )}
      <dl>
        <dt>{m('modules.common.doctype')}</dt>
        <dd>{type ? names.doctype(type) : m('modules.common.notProvided')}</dd>
        <dt>{m('modules.common.record')}</dt>
        <dd>{target ? names.record(type ?? '', target) : m('modules.common.notProvided')}</dd>
        <dt>{m('modules.proposal.id')}</dt>
        <dd>{proposal.proposal_id}</dd>
        <dt>{m('modules.common.operation')}</dt>
        <dd>{proposal.tool}</dd>
        <dt>{m('modules.common.created')}</dt>
        <dd>
          <DateValue value={proposal.created_at} />
        </dd>
        <dt>{m('modules.common.expires')}</dt>
        <dd>
          <DateValue value={proposal.expires_at} />
        </dd>
      </dl>
      {proposal.destructive && <Alert type="warning" message={m('modules.common.destructive')} />}
      {proposal.billable && <Alert type="warning" message={m('modules.common.billable')} />}
      {proposal.preview.changes.length > 0 && (
        <Section title={m('modules.common.changeDetails')}>
          {proposal.preview.changes.map((change, index) => (
            <div key={`${change.fieldname}:${index}`}>
              <strong>{change.label}</strong>
              <dl className="module-context">
                {(['before', 'after'] as const).map((side) => {
                  const value = side === 'before' ? change.old : change.new;
                  return (
                    <div key={side}>
                      <dt>{m(`modules.common.${side}`)}</dt>
                      <dd>
                        {value === undefined
                          ? m('modules.common.notProvided')
                          : value === null
                            ? m('modules.common.nullValue')
                            : value === ''
                              ? m('modules.common.emptyValue')
                              : displayValue(value)}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </div>
          ))}
        </Section>
      )}
      {proposal.preview.details && (
        <Section title={m('modules.common.details')}>
          <pre className="module-scroll module-value" tabIndex={0}>
            {displayValue(proposal.preview.details)}
          </pre>
        </Section>
      )}
      {runnable && !outcome && (
        <>
          <Checkbox
            checked={consent}
            disabled={action.state.status !== 'idle'}
            onChange={(event) => setConsent(event.target.checked)}
          >
            {m('modules.proposal.consent')}
          </Checkbox>
          <div className="module-actions">
            <Button
              type="primary"
              disabled={!consent || !env?.client?.approveProposal || action.state.status !== 'idle'}
              onClick={() => void approve()}
            >
              {m('modules.common.approve')}
            </Button>
            <Button
              disabled={!env?.client?.rejectProposal || action.state.status !== 'idle'}
              onClick={() => void reject()}
            >
              {m('modules.common.reject')}
            </Button>
          </div>
        </>
      )}
      {action.state.status === 'pending' && <p role="status">{m('modules.common.loading')}</p>}
      {outcome && <p role="status">{m(outcome)}</p>}
    </div>
  );
}
export default function AiOperationsPage() {
  const env = useModule();
  const m = useMessage();
  const names = useDisplayNames();
  const [start, setStart] = useState(0);
  const [selected, setSelected] = useState<string>();
  const returnId = useRef<string>();
  const heading = useRef<HTMLHeadingElement>(null);
  const buttons = useRef(new Map<string, HTMLElement>());
  const list = env?.client?.listProposals;
  const load = useCallback(
    async (signal: AbortSignal) =>
      parseProposalList(await list?.({ start, limit: 20 }, { signal })),
    [list, start],
  );
  const read = useRead(list ? load : null, String(start));
  useLayoutEffect(() => {
    if (selected || !returnId.current || read.state.status === 'loading') return;
    focusControl(buttons.current.get(returnId.current) ?? heading.current);
    returnId.current = undefined;
  }, [selected, read.state.status]);
  return (
    <ModuleFrame title={m('modules.common.ai')}>
      <Section title={m('modules.common.log')}>
        <p>{m('modules.common.logNote')}</p>
      </Section>
      <Section headingRef={heading} title={m('modules.common.proposals')}>
        <Button onClick={read.refresh}>{m('modules.common.refresh')}</Button>
        <ResourceView state={read.state} retry={read.refresh}>
          {(page) => (
            <>
              {page.proposals.length === 0 ? (
                <p>{m('modules.common.empty')}</p>
              ) : (
                <ol className="module-records">
                  {page.proposals.map((proposal) => (
                    <li key={proposal.proposal_id} className="module-record">
                      <div>
                        <p>{proposalTitle(proposal, names, m)}</p>
                        <p>
                          {proposal.result
                            ? m(`modules.common.${proposal.result}`)
                            : proposalExpired(proposal)
                              ? m('modules.proposal.expiredLabel')
                              : m(`modules.common.${proposal.status}`)}
                        </p>
                        <DateValue value={proposal.created_at} />
                      </div>
                      <Button
                        ref={(node) => {
                          if (node) buttons.current.set(proposal.proposal_id, node);
                          else buttons.current.delete(proposal.proposal_id);
                        }}
                        onClick={() => setSelected(proposal.proposal_id)}
                      >
                        {m('modules.common.inspect')}
                      </Button>
                    </li>
                  ))}
                </ol>
              )}
              <Pager
                label={m('modules.common.proposals')}
                start={start}
                hasNext={page.has_next_page && start < 10000}
                change={(value) => {
                  setStart(value);
                  setSelected(undefined);
                }}
              />
            </>
          )}
        </ResourceView>
      </Section>
      {selected && (
        <ProposalReview
          key={selected}
          id={selected}
          changed={read.refresh}
          close={() => {
            returnId.current = selected;
            setSelected(undefined);
          }}
        />
      )}
    </ModuleFrame>
  );
}
