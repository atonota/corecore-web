import { Alert, Button, Checkbox } from 'antd';
import { useCallback, useState } from 'react';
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
  return (
    <section className="module-stack module-review" aria-label={m('modules.common.inspect')}>
      <Button onClick={close}>{m('modules.common.close')}</Button>
      <ResourceView state={read.state} retry={read.refresh}>
        {(proposal) => (
          <ProposalDecision
            key={`${proposal.proposal_id}:${proposal.digest}`}
            proposal={proposal}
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

function ProposalDecision({ proposal, changed }: { proposal: Proposal; changed: () => void }) {
  const env = useModule();
  const m = useMessage();
  const names = useDisplayNames();
  const action = useMutation();
  const [consent, setConsent] = useState(false);
  const [outcome, setOutcome] = useState<MessageKey>();
  const runnable = proposalCanRun(proposal);
  const { target_doctype: type, target_name: target } = proposal;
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
        <div
          className="module-scroll"
          tabIndex={0}
          role="region"
          aria-label={m('modules.common.changeDetails')}
        >
          <table className="module-table">
            <thead>
              <tr>
                <th scope="col">{m('modules.common.field')}</th>
                <th scope="col">{m('modules.common.before')}</th>
                <th scope="col">{m('modules.common.after')}</th>
              </tr>
            </thead>
            <tbody>
              {proposal.preview.changes.map((change, index) => (
                <tr key={`${change.fieldname}:${index}`}>
                  <th scope="row">{change.label}</th>
                  <td className="module-value">
                    {change.old === undefined
                      ? m('modules.common.notProvided')
                      : change.old === null
                        ? m('modules.common.nullValue')
                        : change.old === ''
                          ? m('modules.common.emptyValue')
                          : displayValue(change.old)}
                  </td>
                  <td className="module-value">
                    {change.new === undefined
                      ? m('modules.common.notProvided')
                      : change.new === null
                        ? m('modules.common.nullValue')
                        : change.new === ''
                          ? m('modules.common.emptyValue')
                          : displayValue(change.new)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {proposal.preview.details && (
        <Section title={m('modules.common.details')}>
          <pre className="module-scroll module-value" tabIndex={0}>
            {displayValue(proposal.preview.details)}
          </pre>
        </Section>
      )}
      {proposal.result === 'unknown' ? (
        <Alert type="warning" message={m('modules.proposal.unknown')} />
      ) : (
        !runnable && <Alert type="info" message={m('modules.proposal.expired')} />
      )}
      {runnable && (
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
      {action.state.status === 'error' && (
        <Alert role="alert" type="error" message={m(`modules.common.${action.state.error}`)} />
      )}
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
  const list = env?.client?.listProposals;
  const load = useCallback(
    async (signal: AbortSignal) =>
      parseProposalList(await list?.({ start, limit: 20 }, { signal })),
    [list, start],
  );
  const read = useRead(list ? load : null, String(start));
  return (
    <ModuleFrame title={m('modules.common.ai')}>
      <Section title={m('modules.common.log')}>
        <p>{m('modules.common.logNote')}</p>
      </Section>
      <Section title={m('modules.common.proposals')}>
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
                      <Button onClick={() => setSelected(proposal.proposal_id)}>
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
          close={() => setSelected(undefined)}
        />
      )}
    </ModuleFrame>
  );
}
