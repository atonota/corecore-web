import { ArrowCounterClockwise, Check, FileText } from '@phosphor-icons/react';
import { Button } from 'antd';
import { useId, useState } from 'react';

import { useFormat, useMessage, type MessageKey } from '@/app/locale';
import { rtlIconProps } from '@/design/icon-direction';

const MODE_KEYS = ['ask', 'search', 'draft', 'act'] as const;
type ModeKey = (typeof MODE_KEYS)[number];

/** Sample tool events: tool name and event text. The sample is made up; nothing came from a server. */
const EVENTS: readonly { tool: MessageKey; text: MessageKey }[] = [
  { tool: 'shell.assist.sample.event.read.tool', text: 'shell.assist.sample.event.read.text' },
  {
    tool: 'shell.assist.sample.event.balance.tool',
    text: 'shell.assist.sample.event.balance.text',
  },
  {
    tool: 'shell.assist.sample.event.proposal.tool',
    text: 'shell.assist.sample.event.proposal.text',
  },
];

/** Facts of the sample change proposal. */
const FACTS: readonly { term: MessageKey; value: MessageKey }[] = [
  { term: 'shell.assist.sample.fact.risk.term', value: 'shell.assist.sample.fact.risk.value' },
  { term: 'shell.assist.sample.fact.target.term', value: 'shell.assist.sample.fact.target.value' },
  { term: 'shell.assist.sample.fact.undo.term', value: 'shell.assist.sample.fact.undo.value' },
];

/** Before and after rows. A number has no words, so it is not a catalogue text. */
const DIFF_ROWS: readonly {
  field: MessageKey;
  before: MessageKey | number;
  after: MessageKey | number;
}[] = [
  {
    field: 'shell.assist.sample.diff.endDate.field',
    before: 'shell.assist.sample.diff.endDate.before',
    after: 'shell.assist.sample.diff.endDate.after',
  },
  { field: 'shell.assist.sample.diff.days.field', before: 5, after: 4 },
];

/**
 * Sample flow of the assistant's six steps (AJA-4330). Source: approved draft AJA-880.
 * Nothing comes from the server. There is no progress indicator, no timer and no live state.
 * The action buttons are disabled: no button in this sample performs an action.
 * Only the mode choice is interactive; native radios give arrow key selection.
 */
export function AssistSample() {
  const m = useMessage();
  const format = useFormat();
  const ids = useId();
  const cell = (c: MessageKey | number) => (typeof c === 'number' ? format.number(c) : m(c));
  const [mode, setMode] = useState<ModeKey>('act');

  return (
    <div className="shell-assist-sample">
      <p className="shell-assist-sample-note">
        <span className="shell-assist-sample-badge">{m('shell.assist.sample.badge')}</span>
        <span>{m('shell.assist.sample.note')}</span>
      </p>
      <ol className="shell-assist-steps" aria-label={m('shell.assist.sample.stepsLabel')}>
        <li className="shell-assist-step">
          <h3>{m('aiStudio.step.intent')}</h3>
          <div role="radiogroup" aria-labelledby={`${ids}-mode`} className="shell-assist-modes">
            <span id={`${ids}-mode`} className="shell-assist-modes-label">
              {m('aiStudio.mode.label')}
            </span>
            {MODE_KEYS.map((key) => (
              <label key={key} className="shell-assist-mode">
                <input
                  type="radio"
                  className="shell-vh"
                  name={`${ids}-modes`}
                  value={key}
                  checked={mode === key}
                  onChange={() => setMode(key)}
                />
                {m(`aiStudio.mode.${key}`)}
              </label>
            ))}
          </div>
          <p className="shell-assist-msg">{m('shell.assist.sample.intentText')}</p>
        </li>
        <li className="shell-assist-step">
          <h3>{m('aiStudio.step.plan')}</h3>
          <p className="shell-muted">{m('shell.assist.sample.planNote')}</p>
          <ul className="shell-assist-events">
            {EVENTS.map((e) => (
              <li key={e.tool}>
                <Check aria-hidden="true" />
                <span>
                  <code>{m(e.tool)}</code> {m(e.text)}
                </span>
              </li>
            ))}
          </ul>
        </li>
        <li className="shell-assist-step">
          <h3>{m('aiStudio.step.preview')}</h3>
          <div
            className="shell-assist-review"
            role="group"
            aria-label={m('shell.assist.sample.previewLabel')}
          >
            <p>
              <strong>{m('shell.assist.sample.previewTitle')}</strong>
            </p>
            <dl>
              {FACTS.map((f) => (
                <div key={f.term}>
                  <dt>{m(f.term)}</dt>
                  <dd>{m(f.value)}</dd>
                </div>
              ))}
            </dl>
            <div
              data-scroll-x
              tabIndex={0}
              role="region"
              aria-label={m('shell.assist.sample.diffScroll')}
            >
              <table className="shell-assist-diff">
                <caption className="shell-vh">{m('shell.assist.sample.diffCaption')}</caption>
                <thead>
                  <tr>
                    <th scope="col">{m('shell.assist.sample.diffHead.field')}</th>
                    <th scope="col">{m('shell.assist.sample.diffHead.before')}</th>
                    <th scope="col">{m('shell.assist.sample.diffHead.after')}</th>
                  </tr>
                </thead>
                <tbody>
                  {DIFF_ROWS.map((r) => (
                    <tr key={r.field}>
                      <th scope="row">{m(r.field)}</th>
                      <td>{cell(r.before)}</td>
                      <td>{cell(r.after)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="shell-assist-source">
              <FileText aria-hidden="true" />
              <span>{m('shell.assist.sample.source')}</span>
            </p>
          </div>
        </li>
        <li className="shell-assist-step">
          <h3>{m('aiStudio.step.approval')}</h3>
          <p className="shell-muted">{m('shell.assist.sample.approvalText')}</p>
          <div className="shell-assist-row">
            <Button type="primary" disabled>
              {m('collection.bulk.approve')}
            </Button>
            <Button disabled>{m('shell.share.decline')}</Button>
          </div>
        </li>
        <li className="shell-assist-step">
          <h3>{m('aiStudio.step.apply')}</h3>
          <p className="shell-muted">{m('shell.assist.sample.applyText')}</p>
        </li>
        <li className="shell-assist-step">
          <h3>{m('aiStudio.step.undo')}</h3>
          <p className="shell-muted">{m('shell.assist.sample.undoText')}</p>
          <div className="shell-assist-row">
            <Button
              disabled
              icon={
                <ArrowCounterClockwise
                  aria-hidden="true"
                  {...rtlIconProps('ArrowCounterClockwise')}
                />
              }
            >
              {m('shell.assist.sample.undoButton')}
            </Button>
          </div>
        </li>
      </ol>
    </div>
  );
}
